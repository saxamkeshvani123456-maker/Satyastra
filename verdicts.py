"""Validate claim-scoped evidence and attribution before accepting a model verdict."""

from datetime import date
import re
from claim_context import terms
from evidence_context import historical_context, original_context

VERDICTS = ("Supported", "Contradicted", "Mixed", "Insufficient Evidence")
REFERENCE_ID = re.compile(r"\b(?:(?i:[ESF]\d+)|ORIGINAL)\b")
QUOTES = re.compile(r'["“]([^"”]+)["”]')
NEGATION = re.compile(
    r"\b(?:no|not|never|false|fake|fraudulent|denied|denies|untrue|myth|hoax|discontinued|nahi)\b|नहीं|झूठा|फर्जी",
    re.I,
)


def uncertain(reason: str) -> dict:
    return {
        "verdict": "Insufficient Evidence",
        "confidence": "low",
        "explanation": reason,
        "citations": [],
        "limitations": [],
        "basis": "uncertain",
        "citation_checks": [],
    }


def normalize(text: str) -> str:
    return " ".join(text.split())


def action_words(text: str) -> set[str]:
    """Exclude generic pronouns and subjects when checking the child's own predicate."""
    return terms(text) - {
        "users",
        "people",
        "benefit",
        "scheme",
        "offer",
        "claim",
        "same",
        "above",
        "this",
        "they",
        "announcement",
        "special",
        "information",
        "department",
    }


def validate(data: dict, item: dict, evidence: list[dict], parents: dict) -> dict:
    """Require exact supporting passages, valid directions and locally checkable grounding."""
    if not isinstance(data, dict) or data.get("verdict") not in VERDICTS:
        raise ValueError("Invalid verdict")
    verdict = data["verdict"]
    explanation = data.get("explanation")
    if not isinstance(explanation, str) or not explanation.strip() or len(explanation) > 1500:
        raise ValueError("Missing explanation")
    available = {r["source_id"]: r for r in evidence if r.get("relevant")}
    checks = data.get("citations", [])
    if not isinstance(checks, list) or len(checks) > 8:
        raise ValueError("Invalid citations")
    ids, excerpts, directions, nli_conflicts = [], [], set(), []
    verified_checks = []
    basis = data.get("basis", "direct")
    if basis not in ("direct", "inference", "uncertain"):
        raise ValueError("Invalid reasoning basis")
    for check in checks:
        if not isinstance(check, dict):
            raise ValueError("Each citation needs an ID, stance and verbatim quote")
        key = check.get("id")
        quote = check.get("quote")
        stance = check.get("stance")
        if (
            not isinstance(key, str)
            or key not in available
            or stance not in ("supports", "contradicts", "context")
        ):
            raise ValueError("Use only the listed evidence IDs and allowed stances")
        row = available[key]
        if not isinstance(quote, str) or not 8 <= len(quote.strip()) <= 800:
            raise ValueError("Supply a short exact passage")
        passage = normalize(row["snippet"])
        if normalize(quote) not in passage:
            raise ValueError("Citation quote absent from passage")
        if stance != "context" and item["time_scope"] == "historical":
            claim_years = set(re.findall(r"\b(?:19|20)\d{2}\b", item["contextualized_claim"]))
            quoted_years = set(re.findall(r"\b(?:19|20)\d{2}\b", quote))
            if claim_years and quoted_years and not claim_years & quoted_years:
                raise ValueError("Quote evidence about the historical period in question")
        if not terms(quote) & terms(item["contextualized_claim"]) and row.get("nli") not in (
            "entailment",
            "contradiction",
        ):
            raise ValueError("Quote needs the subject or action of this claim")
        if (
            stance == "supports"
            and NEGATION.search(quote)
            and not NEGATION.search(item["original_claim"])
        ):
            if re.search(
                r"\b(?:is|was|are|were)\s+(?:a\s+)?(?:false|fake|a hoax|hoax|fraudulent|untrue)|\b(?:did|does|will) not\b",
                quote,
                re.I,
            ):
                raise ValueError("Check the direction of the quoted denial")
        if (
            stance == "contradicts"
            and normalize(item["original_claim"]).casefold() == normalize(quote).casefold()
        ):
            raise ValueError("Quoted repetition is not a contradiction")
        context_only = original_context(row) or row["authority_tier"] == "social_media"
        if not context_only and row.get("nli") == {"supports": "contradiction", "contradicts": "entailment"}.get(stance, "none"):
            nli_conflicts.append(key)
        if key not in ids:
            ids.append(key)
        excerpts.append(normalize(quote))
        directions.add(stance)
        verified_checks.append({"id": key, "stance": "context" if context_only else stance, "quote": quote})

    for field in ("superseded_source", "current_source"):
        if data.get(field) and data[field] not in ids:
            raise ValueError("Date updates must reference a checked citation")

    if verdict != "Insufficient Evidence":
        if not ids or basis == "uncertain":
            raise ValueError("Missing direct evidence or justified inference")
        required = {
            "Supported": {"supports"},
            "Contradicted": {"contradicts"},
            "Mixed": {"supports", "contradicts"},
        }
        if not required[verdict] <= directions:
            raise ValueError("Verdict and citation stances disagree")
        if not required[verdict] <= {c["stance"] for c in verified_checks}:
            reason = "Independent evidence did not establish the proposed verdict. The original material and related copies are context only."
            return {**uncertain(reason), "citations": ids, "citation_checks": verified_checks}
        if basis == "inference":
            shared_candidates = {c["id"] for c in verified_checks if c["stance"] != "context"}
            parent = (
                parents.get(data.get("parent_id")) if isinstance(data.get("parent_id"), str) else None
            )
            if (
                not parent
                or parent["claim_id"] not in item["depends_on"]
                or parent["verdict"] not in ("Supported", "Contradicted")
                or not set(parent["citations"]) & shared_candidates
                or not isinstance(data.get("inference"), str)
                or len(data["inference"].strip()) < 20
                or not action_words(item["original_claim"]) & terms(data["inference"])
            ):
                raise ValueError("Dependency inference needs an assessed parent and shared evidence")
            if (
                parent["verdict"] == "Contradicted"
                and verdict == "Contradicted"
                and item["claim_type"] not in {"registration", "eligibility", "consequence"}
                and not any(action_words(item["original_claim"]) & terms(c["quote"]) for c in checks)
            ):
                raise ValueError("A false parent alone cannot refute an independent assertion")
            explanation += " " + data["inference"][:450]
        elif item["depends_on"] and not any(
            action_words(item["original_claim"]) & terms(c["quote"])
            for c in verified_checks
            if c["stance"] != "context"
        ):
            raise ValueError("Quote the dependent action itself or justify a dependency inference")
    limitations = data.get("limitations", [])
    if not isinstance(limitations, list) or any(not isinstance(v, str) for v in limitations):
        raise ValueError("Invalid limitations")
    prose = " ".join([explanation, *limitations])
    if any(key not in ids for key in REFERENCE_ID.findall(prose)) or re.search(r"https?://", prose):
        raise ValueError("Remove inline URLs and unlisted identifiers")
    for phrase in QUOTES.findall(prose):
        if normalize(phrase) not in normalize(item["contextualized_claim"]) and not any(
            normalize(phrase) in p for p in excerpts
        ):
            raise ValueError("Unattributed quotation")
    if ids and not terms(explanation) & terms(" ".join(excerpts)):
        raise ValueError("Explanation unrelated to the cited passages")
    if re.search(r"[\x00-\x08\x0b-\x1f\x7f]", prose):
        raise ValueError("Unexpected control characters")
    checks = verified_checks
    if {"supports", "contradicts"} <= {c["stance"] for c in checks} and verdict in ("Supported", "Contradicted"):
        return uncertain("Cited passages conflict. Their disagreement needs review.")
    def change_source(field):
        key = data.get(field + "_source")
        quote = data.get(field + "_quote")
        if key in ids and isinstance(quote, str) and len(quote.strip()) >= 15:
            row = available[key]
            if (
                row.get("published_date")
                and not original_context(row)
                and normalize(quote) in normalize(row["snippet"])
                and terms(quote) & terms(item["contextualized_claim"])
            ):
                return key
        return None

    superseded = change_source("superseded")
    publication = item.get("temporal_context", {}).get("publication")
    today = date.today()
    # A dated change can contradict the present tense while confirming the timeline.
    # Only exempt a verified later update, never a competing account of the same event.
    later_update = None
    if superseded and publication and verdict == "Supported" and historical_context(item, publication, today):
        update_date = available[superseded]["published_date"]
        if (
            publication < update_date <= today.isoformat()
            and any(c["id"] == superseded and c["stance"] == "context" for c in checks)
            and any(
                c["stance"] == "supports"
                and not original_context(available[c["id"]])
                and available[c["id"]].get("published_date")
                and available[c["id"]]["published_date"] < update_date
                for c in checks
            )
        ):
            later_update = superseded

    opposing = {"Supported": "contradiction", "Contradicted": "entailment"}.get(verdict)
    if opposing and any(
        r["source_id"] != later_update
        and r.get("nli") == opposing
        and r.get("authority_score", 0) >= 4
        and not original_context(r)
        for r in available.values()
    ):
        return uncertain(
            "Strong retrieved evidence conflicts with the proposed verdict. Review the passages."
        )
    if nli_conflicts:
        return uncertain(
            "The local inference model and the cited reasoning disagree. Review the source wording."
        )
    confidence = "low"
    decisive = {c["id"] for c in checks if c["stance"] != "context"}
    clusters = {available[k]["cluster_id"] for k in decisive}
    primary = any(
        available[k]["authority_tier"] == "official_or_government"
        and available[k]["evidence_type"] != "search_snippet"
        for k in decisive
    )
    if (len(clusters) >= 2 or primary) and verdict != "Insufficient Evidence" and basis == "direct":
        if data.get("confidence") in ("medium", "high"):
            confidence = "medium"

    return {
        "verdict": verdict,
        "confidence": confidence,
        "explanation": explanation,
        "limitations": [s[:350] for s in limitations[:6]],
        "basis": basis,
        "citations": ids,
        "citation_checks": checks,
        "current_source": change_source("current"),
        "superseded_source": superseded,
    }
