"""Publication metadata, article identity and temporal evidence policies."""

from datetime import date, datetime
from hashlib import sha256
import json
import re
from urllib.parse import parse_qsl, urlencode, urlsplit

DATE_TOKEN = r"(?:\d{4}-\d\d-\d\d|\d{1,2}/\d{1,2}/\d{4}|\d{1,2}(?:st|nd|rd|th)?[\s-]+[A-Za-z]{3,9},?[\s-]+\d{4}|[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4})"
VOLATILE = re.compile(
    r"\b(?:contacts?|helpline|hotline|phone number|e-?mail|whatsapp|schemes?|yojana|offers?|"
    r"deadlines?|eligibility|eligible|apply|currently|today|now|expires?|valid until)\b"
    r"|हेल्पलाइन|योजना|अंतिम तिथि",
    re.I,
)
ORIGINAL = "original_input_not_independent"


def iso_date(value):
    match = re.search(DATE_TOKEN, str(value or ""), re.I)
    if match:
        token = re.sub(r"(?<=\d)(st|nd|rd|th)\b", "", match[0], flags=re.I).replace(",", "")
        token = " ".join(token.split())
        for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%d %B %Y", "%d %b %Y", "%B %d %Y", "%b %d %Y"):
            try:
                return (
                    datetime.strptime(token if fmt == "%Y-%m-%d" else token.replace("-", " "), fmt)
                    .date()
                    .isoformat()
                )
            except ValueError:
                continue
    return None


def labeled_date(text):
    match = re.search(
        r"(?:published(?:\s+on)?|posted\s+on|datePublished)[\s:\"'=]*(" + DATE_TOKEN + ")", text, re.I
    )
    return iso_date(match[1]) if match else None


def article_date(soup, *, modified=False):
    """Read publication and revision metadata separately, never substitute one for the other."""
    field = "dateModified" if modified else "datePublished"
    selector = (
        'meta[property="article:modified_time"], meta[name="dateModified"], [itemprop="dateModified"]'
        if modified
        else 'meta[property="article:published_time"], meta[name="pubdate"], meta[name="datePublished"], [itemprop="datePublished"], time[pubdate]'
    )
    for tag in soup.select(selector):
        value = iso_date(tag.get("content") or tag.get("datetime") or tag.get_text(" ", strip=True))
        if value:
            return value
    for script in soup.select('script[type="application/ld+json"]'):
        try:
            data = json.loads(script.get_text())
        except (ValueError, RecursionError):
            continue
        nodes = data if isinstance(data, list) else [data]
        for node in nodes:
            if isinstance(node, dict):
                graph = node.get("@graph")
                for item in [node] + (graph if isinstance(graph, list) else []):
                    if isinstance(item, dict) and iso_date(item.get(field)):
                        return iso_date(item[field])
    if modified:
        return None
    published = labeled_date(soup.get_text(" ", strip=True))
    times = soup.select("article time[datetime], header time[datetime]")
    if not published and len(times) == 1 and "modified" not in str(times[0]).lower():
        published = iso_date(times[0]["datetime"])
    return published


def canonical_url(url):
    parts = urlsplit(url)
    host = (parts.hostname or "").casefold().removeprefix("www.")
    try:
        if parts.port and parts.port not in (80, 443):
            host += f":{parts.port}"
    except ValueError:
        return url
    path = parts.path.rstrip("/") or "/"
    path = re.sub(r"%([0-9a-fA-F]{2})", lambda m: chr(int(m[1], 16))
                  if chr(int(m[1], 16)) in "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~"
                  else m[0].upper(), path)
    path = re.sub(r"/amp$|\.amp(?=\.html$)", "", path) or "/"
    path = re.sub(r"/index\.html?$", "", path) or "/"
    params = []
    for key, val in parse_qsl(parts.query, keep_blank_values=True):
        k = key.lower()
        if (
            k.startswith("utm_")
            or k in {"gclid", "fbclid"}
            or (k in {"amp", "print"} and val in {"", "1", "true"})
        ):
            continue
        if host == "pib.gov.in" and path.lower() in {
            "/pressreleasepage.aspx",
            "/pressreleaseiframepage.aspx",
            "/pressrelesedetailm.aspx",
            "/pressreleasedetail.aspx",
        }:
            path = "/pressreleasepage.aspx"
            if k == "reg" or (k == "lang" and val == "2"):
                continue
            key = k
        params.append((key, val))
    fragment = "#" + parts.fragment if parts.fragment.startswith(("/", "!")) else ""
    return host + path + ("?" + urlencode(sorted(params)) if params else "") + fragment


def original_context(row):
    """Original material and related copies or publisher clusters provide context only."""
    return row.get("source_role") == ORIGINAL or row.get("original_related", False)


def content_hash(body):
    # Keep numeric punctuation and non-Latin combining marks meaningful.
    clean = " ".join(body.casefold().split())
    return sha256(clean.encode()).hexdigest() if clean else None


def distinct_sources(rows):
    """Group overlapping URL/content identities, retaining the original when present."""
    groups = []
    for row in rows:
        keys = {("url", canonical_url(url)) for url in [row["url"], *row.get("alternate_urls", [])]}
        keys.update(("content", h) for h in row.get("alternate_hashes", []))
        if row.get("content_hash"):
            keys.add(("content", row["content_hash"]))
        members = [row]
        separate = []
        for existing, items in groups:
            if keys & existing:
                keys |= existing
                members = items + members
            else:
                separate.append((existing, items))
        groups = separate + [(keys, members)]
    selected = []
    for keys, items in groups:
        representative = max(
            items, key=lambda row: (row.get("source_role") == ORIGINAL, row.get("rank_score", 0))
        )
        urls = {item["url"] for item in items}
        for item in items:
            urls.update(item.get("alternate_urls", []))
        hashes = {key for kind, key in keys if kind == "content"}
        hashes.discard(representative.get("content_hash"))
        selected.append(
            {
                **representative,
                "alternate_urls": sorted(urls - {representative["url"]}),
                "alternate_hashes": sorted(hashes),
            }
        )
    return sorted(selected, key=lambda row: row.get("rank_score", 0), reverse=True)


def recent(value, today):
    return bool(value and 0 <= (today - date.fromisoformat(value)).days <= 365)


def is_time_sensitive(item):
    return item.get("time_scope") == "current" or bool(VOLATILE.search(item["claim"]))


def historical_context(item, publication, today):
    if item.get("time_scope") == "historical":
        return True
    phrase = item.get("time_phrase", "")
    explicit = iso_date(phrase)
    if explicit and explicit < today.isoformat() and not is_time_sensitive(item):
        return True
    if not publication or publication >= today.isoformat():
        return False
    relative = re.search(
        r"\b(today|yesterday|tomorrow|this week|now)\b|आज|कल", phrase or item["claim"], re.I
    )
    return bool(relative or (not recent(publication, today) and is_time_sensitive(item)))


def temporal_validity(item, publication, today, assessment, cited):
    """Separate the verdict in its original context from present-day applicability."""
    claim = item["claim"]
    changed = any(
        s.get("source_id") == assessment.get("superseded_source")
        and assessment.get("superseded_source")
        and (publication or "") <= (s.get("published_date") or "") <= today.isoformat()
        for s in cited
    )
    if changed:
        if assessment["verdict"] == "Supported" and publication:
            return "Historically supported, now superseded"
        return "Superseded details"
    deadline = re.search(
        r"\b(?:expir(?:es?|ed|y)(?:\s+on)?|valid (?:until|through|till)|deadline(?:\s+is)?|apply by|available until|ends on|last date(?: to apply)?)\s*:?\s*("
        + DATE_TOKEN
        + ")",
        claim,
        re.I,
    )
    expires = item.get("temporal_context", {}).get("expires") or (
        iso_date(deadline[1]) if deadline else None
    )
    if expires and expires < today.isoformat():
        prefix = (
            "Historically supported" if assessment["verdict"] == "Supported" else "Historical assessment"
        )
        return f"{prefix}. Stated deadline passed ({expires})."
    supported = assessment["verdict"] == "Supported"
    if not publication and re.search(
        r"\b(?:today|yesterday|tomorrow|this week)\b|आज|कल", item.get("time_phrase", ""), re.I
    ):
        return "Date ambiguous. Original publication date unknown."
    if historical_context(item, publication, today):
        if supported and any(
            s.get("source_id") == assessment.get("current_source")
            and s.get("source_id")
            and recent(s.get("published_date"), today)
            for s in cited
        ):
            return "Historically and currently supported"
        if item.get("time_scope") == "historical" and not is_time_sensitive(item):
            return "Historical claim verified" if supported else "Historical assessment"
        return (
            "Historically supported, current validity unverified"
            if supported
            else "Historical assessment, current validity unverified"
        )
    if is_time_sensitive(item):
        direct = {r["id"] for r in assessment.get("citation_checks", []) if r["stance"] == "supports"}
        if supported and any(
            recent(s.get("published_date"), today)
            and not original_context(s)
            and (not direct or s.get("source_id") in direct)
            for s in cited
        ):
            return "Currently supported"
        return "Current validity unverified. Check for superseded details."
    return (
        "Not time-sensitive" if item.get("time_scope") == "stable" else "Date ambiguous or unspecified"
    )
