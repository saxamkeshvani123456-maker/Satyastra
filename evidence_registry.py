"""One run-scoped source identity and ranking policy shared by all claims."""

from functools import lru_cache
import logging
import os
from pathlib import Path
import re
import time
import warnings
from urllib.parse import urlsplit

from claim_context import terms
from evidence_context import ORIGINAL, canonical_url, original_context, recent, historical_context, is_time_sensitive

WEIGHTS = {
    "overlap": 0.38,
    "semantic": 0.12,
    "entity": 0.13,
    "directness": 0.11,
    "temporal": 0.08,
    "authority": 0.11,
    "independence": 0.04,
    "completeness": 0.03,
}
FACT_CHECK = re.compile(r"fact[ -]?check|debunk|misinformation|rumou?r|फैक्ट चेक", re.I)


def shingles(text: str) -> set[tuple]:
    words = text.casefold().split()[:5000]
    return set(zip(words, words[1:], words[2:], words[3:], words[4:]))


def host(url: str) -> str:
    return (urlsplit(url).hostname or "").removeprefix("www.")


def classify(row: dict) -> str:
    if row.get("source_role") == ORIGINAL:
        return "original input"
    if row["authority_tier"] == "official_or_government":
        return "official publication"
    if FACT_CHECK.search(row["title"] + " " + row["snippet"][:300]):
        return "fact-check"
    if row["authority_tier"] == "scientific_publisher":
        return "research publication"
    if row["authority_tier"] == "established_reference_or_news":
        return "reporting"
    if re.search(r"according to|reported by|citing", row["snippet"], re.I):
        return "secondary reporting"
    return "unverified source"


class Registry:
    """Assign IDs in query order. Keep aliases and possible syndication groups local."""

    def __init__(self):
        self.rows = {}
        self.aliases = {}
        self.fingerprints = {}
        self.shingles = {}
        self.origins = {}
        self.total = 0
        self.relevant = set()

    def add(self, row: dict) -> str:
        if row.get("source_role") != ORIGINAL:
            self.total += 1
        urls = {canonical_url(u) for u in [row["url"], *row.get("alternate_urls", [])]}
        digest = row.get("content_hash")
        key = next((self.aliases[u] for u in sorted(urls) if u in self.aliases), None)
        key = key or self.fingerprints.get(digest)
        body = row.get("_body") or row["snippet"]
        grams = shingles(body)
        group = None
        original_related = False
        # Shared verbatim passages and cited release URLs suggest a common origin.
        origins = set(urls)
        for link in re.findall(r'https?://[^\s<>)"]+', body):
            if re.search(r"\.gov(?:\.in)?/[^?\s]+", link, re.I):
                try:
                    origins.add(canonical_url(link.rstrip(".,;")))
                except ValueError:
                    continue
        for other, other_grams in self.shingles.items():
            shared = len(grams & other_grams)
            if shared >= 25 and shared / len(grams | other_grams) >= 0.88:
                key = key or other
            related = (
                shared >= 15
                or origins & self.origins[other]
                or host(row["url"]) == host(self.rows[other]["url"])
            )
            if related:
                group = group or self.rows[other]["cluster_id"]
            if related and original_context(self.rows[other]):
                original_related = True
        if not key:
            key = f"E{len(self.rows) + 1:03d}"
            self.shingles[key] = grams
            self.origins[key] = origins
            self.rows[key] = {
                **row,
                "source_id": key,
                "cluster_id": group or key,
                "source_kind": classify(row),
                "possible_syndication": bool(group),
                "original_related": original_related,
            }
        else:
            current = self.rows[key]
            current["copies"] = current.get("copies", 0) + 1
            if (
                current.get("source_role") != ORIGINAL
                and not current.get("published_date")
                and canonical_url(current["url"]) in urls
            ):
                current["published_date"] = row.get("published_date")
        for url in urls:
            self.aliases[url] = key
        if digest:
            self.fingerprints[digest] = key
        return key

    def stats(self) -> dict:
        rows = list(self.rows.values())
        originals = {r["cluster_id"] for r in rows if original_context(r)}
        independent = {self.rows[k]["cluster_id"] for k in self.relevant} - originals
        return {
            "retrieved_articles": self.total,
            "distinct_evidence_count": len(rows),
            "independent_evidence_count": len(independent),
            "relevant_evidence_count": len(self.relevant),
            "original_evidence_count": sum(original_context(r) for r in rows),
            "primary_evidence_count": sum(
                r["source_kind"] in {"official publication", "research publication"}
                for r in rows
                if r["source_id"] in self.relevant
            ),
        }


def rank(item: dict, source: dict, today, weights=None) -> dict:
    """Use semantic retrieval score and passage overlap before publisher reputation."""
    query = terms(item["contextualized_claim"])
    body = terms(source["snippet"])
    overlap = len(query & body) / max(1, len(query))
    entities = terms(" ".join(item.get("entities", [])))
    local = terms(item["original_claim"])
    temporal = item.get("temporal_context", {})
    published = source.get("published_date")
    years = set(re.findall(r"\b(?:19|20)\d{2}\b", item["contextualized_claim"]))
    temporal_score = 0.5
    if historical_context(item, temporal.get("publication"), today) and years:
        temporal_score = float(bool(years & body or (published and published[:4] in years)))
    elif is_time_sensitive(item):
        temporal_score = float(recent(published, today))
    features = {
        "overlap": overlap,
        "semantic": max(0, min(1, source.get("score") or 0)),
        "entity": len(entities & body) / len(entities) if entities else overlap,
        "directness": len(local & body) / max(1, len(local)),
        "temporal": temporal_score,
        "authority": source["authority_score"] / 5,
        "independence": float(
            not original_context(source) and not source.get("possible_syndication")
        ),
        "completeness": min(1, len(source["snippet"]) / 600),
    }
    weights = WEIGHTS | (weights or {})
    score = sum(weights[k] * v for k, v in features.items()) / max(0.001, sum(weights.values()))
    relevant = bool(query & body) and (overlap >= 0.1 or len(query & body) >= 2)
    if entities and len(entities) > 1 and not entities & body and overlap < 0.45:
        relevant = False
    return {**source, "rank_score": round(score if relevant else score * 0.1, 4), "relevant": relevant}


@lru_cache(maxsize=1)
def _load_nli(model_name: str):
    """Use a complete cached snapshot without a network check on each CLI launch."""
    from huggingface_hub import try_to_load_from_cache

    if not Path(model_name).is_dir():
        cached = try_to_load_from_cache(model_name, "model.safetensors")
        if isinstance(cached, str):
            folder = Path(cached).parent
            if all(
                (folder / name).is_file()
                for name in ("config.json", "tokenizer.json", "tokenizer_config.json")
            ):
                model_name = str(folder)

    # The CLI already identifies the CPU. Keep other warnings and errors visible.
    logger = logging.getLogger("transformers.pipelines.base")

    def skip_device_banner(record):
        return record.getMessage() != "Device set to use cpu"

    logger.addFilter(skip_device_banner)
    try:
        with warnings.catch_warnings():
            warnings.filterwarnings(
                "ignore",
                message=r"\x60torch\.jit\.script\x60 is deprecated\.",
                category=FutureWarning,
                module=r"torch\.jit\._script",
            )
            from transformers import pipeline
            import torch

            # Avoid excessive CPU contention on large Windows machines.
            if torch.get_num_threads() > 4:
                torch.set_num_threads(4)

            return pipeline("text-classification", model=model_name, device=-1, trust_remote_code=False)
    finally:
        logger.removeFilter(skip_device_banner)


def _nli_window(text: str, claim: str, limit: int = 500) -> str:
    """Select a contiguous passage around the strongest matching sentence."""
    if len(text) <= limit:
        return text
    query = terms(claim)
    spans = list(re.finditer(r"[^.!?।]+[.!?।]*", text))
    if not spans:
        return text[:limit]
    best = max(spans, key=lambda match: len(terms(match[0]) & query))
    start = max(0, min(best.start() - 80, len(text) - limit))
    return text[start : start + limit]


class Inference:
    """Optional local passage classifier. Never treat textual agreement as truth."""

    def __init__(self, enabled=None):
        self.model = None
        self.status = "Disabled"
        self.elapsed = 0.0
        self.cache = {}
        if enabled is None:
            enabled = os.getenv("ENABLE_NLI") == "1"
        if enabled:
            try:
                self.model = _load_nli(os.getenv("NLI_MODEL", "MoritzLaurer/mDeBERTa-v3-base-mnli-xnli"))
                self.status = "Enabled"
            except Exception:
                self.status = "Model unavailable. Using grounded Gemini assessment."

    def annotate(self, claim: str, rows: list[dict]) -> None:
        if self.model is None or not rows:
            return
        selected = []
        for row in rows:
            if row.get("source_role") == ORIGINAL:
                continue
            selected.append(row)
            if len(selected) == 2:
                break
        pending = []
        for row in selected:
            key = (claim, row["snippet"])
            if key in self.cache:
                row["nli"] = self.cache[key]
            else:
                pending.append(row)
        if not pending:
            return
        # Stop scheduling work after the soft CPU budget. Never interrupt a running batch.
        if self.elapsed >= 15:
            self.status = "Partial. Local time budget reached. Remaining passages use Gemini."
            return
        start = time.perf_counter()
        try:
            pairs = [{"text": _nli_window(r["snippet"], claim), "text_pair": claim} for r in pending]
            predictions = self.model(pairs, truncation=True, max_length=224, batch_size=2)
            for row, prediction in zip(pending, predictions, strict=True):
                label = prediction["label"].lower()
                if prediction["score"] < 0.7 or label not in {"entailment", "contradiction", "neutral"}:
                    label = "uncertain"
                row["nli"] = label
                self.cache[(claim, row["snippet"])] = label
        except Exception:
            self.model = None
            self.status = "Inference unavailable. Using grounded Gemini assessment."
        finally:
            self.elapsed += time.perf_counter() - start
