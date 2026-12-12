"""Prepare report copies for durable storage. Message evidence stays in memory."""

from copy import deepcopy
import os
import re
from urllib.parse import urlsplit, parse_qsl


def storage_report(report: dict) -> dict:
    """Use a summary by default. Detailed fact exports require explicit public-input mode."""
    result = deepcopy(report)
    assessment = result.get("scam_assessment")
    if assessment and "score" in assessment:
        assessment.pop("referenced_mentions", None)
        for item in assessment["indicators"]:
            item.pop("phrase", None)
        for item in assessment["suspicious_urls"]:
            item.pop("url", None)
    result.pop("extracted_text", None)
    if os.getenv("PUBLIC_FACT_EXPORT") == "1":
        from scam_checker import redact

        def clean(value):
            if isinstance(value, dict):
                return {
                    k: v if k in {"published_date", "temporal_validity"} else clean(v)
                    for k, v in value.items()
                    if k not in {"alternate_urls", "alternate_hashes", "_body"}
                }
            if isinstance(value, list):
                return [clean(v) for v in value]
            if isinstance(value, str):
                if re.fullmatch(r"https?://[^?#@\s]+\?[^#@\s]+", value):
                    try:
                        parts = urlsplit(value)
                    except ValueError:
                        return "[link]"
                    params = parse_qsl(parts.query, keep_blank_values=True)
                    if (
                        (parts.hostname or "").endswith(".gov.in")
                        and params
                        and all(
                            k.lower() in {"prid", "reg", "lang"} and re.fullmatch(r"\d{1,9}", v)
                            for k, v in params
                        )
                    ):
                        return value
                    return "[link]"
                if re.fullmatch(r"\d{4}-\d\d-\d\d", value):
                    return value
                if re.fullmatch(r"https?://[^?#@\s]+", value):
                    return value if not re.search(r"\d{6,}", value) else "[link]"
                # Preserve contextual publication years while masking codes and contact details.
                if not re.search(r"otp|pin|password|cvv|पासवर्ड|ओटीपी", value, re.I):
                    return redact(value, keep_years=True)
                return redact(value)
            return value

        for field in ("claims", "input_metadata", "provenance"):
            if field in result:
                result[field] = clean(result[field])
        if result.get("input_metadata", {}).get("input_type") != "url":
            result.get("input_metadata", {}).pop("source", None)
            result.get("provenance", {}).pop("original_source", None)
    else:
        result["input_metadata"] = {
            "input_type": result.get("input_metadata", {}).get("input_type", "unknown")
        }
        result.pop("provenance", None)
        for claim in result.get("claims", []):
            keep = {
                "claim_id",
                "confidence",
                "verdict",
                "priority",
                "claim_priority",
                "claim_type",
                "time_scope",
                "temporal_validity",
                "basis",
                "depends_on",
                "cache_hits",
                "distinct_evidence_count",
                "external_evidence_count",
                "assessment_error",
            }
            for field in set(claim) - keep:
                claim.pop(field)
            claim.update(
                claim="[private claim]",
                context="",
                explanation="Details shown during analysis.",
                limitations=[],
                sources=[],
                search_results=[],
                citations=[],
            )
    return result
