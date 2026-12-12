"""Render and save analysis reports."""

import json
import re
from collections import Counter
from textwrap import shorten
from pathlib import Path
from datetime import datetime
from scam_check import format_scam_check
from scam_checker import format_report
from report_privacy import storage_report
from evidence_context import ORIGINAL

INPUT_TOOLS = {
    "text": "VACHAN",
    "image": "DRISHTI",
    "pdf": "GRANTH",
    "url": "SUTRA",
    "audio": "SHRUTI",
}


def printable(value: str) -> str:
    """Keep terminal formatting under the application's control."""
    return re.sub(r"[\x00-\x08\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]", "", value)


def analysis_details(report):
    if "verification_date" not in report:
        return ""
    lines = [
        f"Published: {report.get('published_date') or 'Unknown'} | Verified: {report['verification_date']}",
        f"Total processing time: {report['processing_seconds']:.3f} s | API requests: {report['api_requests']}",
    ]
    if report.get("modified_date"):
        lines.insert(1, f"Last updated: {report['modified_date']}")
    if report.get("error"):
        lines.append(report["error"])
    if report.get("assessment_issues"):
        lines.append("Partial check. Completed assessments have been retained.")
        issues = report["assessment_issues"]
        for reason in dict.fromkeys(issues.values()):
            affected = ", ".join(key for key, value in issues.items() if value == reason)
            lines.append(f"{affected} | {reason}")
    if "distinct_evidence_count" in report:
        lines.append(
            f"{report['depth'].title()} Check: {len(report['claims'])} of {report['claims_extracted']} claims | "
            f"Distinct evidence articles: {report['distinct_evidence_count']}"
        )
    if "timings" in report:
        lines += [
            " | ".join(f"{k.title()}: {v:.3f} s" for k, v in report["timings"].items()),
            f"Retrieved: {report['retrieved_articles']} | Unique: {report['distinct_evidence_count']} | "
            f"Relevant: {report['relevant_evidence_count']} | Independent clusters: {report['independent_evidence_count']}",
            f"Original-derived: {report['original_evidence_count']} | Primary candidates: {report['primary_evidence_count']} | "
            f"Cache hits: {report['cache_hits']} | NLI: {report['nli_status']}",
        ]
        counts = Counter(item["verdict"] for item in report["claims"])
        if counts:
            lines.append(" | ".join(f"{verdict}: {count}" for verdict, count in counts.items()))
    return printable("\n".join(lines))


def claim_details(item):
    lines = []
    context = item.get("contextualized_claim")
    if context and context != item["claim"]:
        lines.append("In context: " + context)
    if item.get("priority"):
        lines.append(f"{item['priority'].title()} claim | Basis: {item.get('basis', 'unspecified')}")
    if item.get("depends_on"):
        lines.append("Related claims: " + ", ".join(item["depends_on"]))
    if item.get("temporal_validity"):
        lines.append(item["temporal_validity"])
    if item.get("time_phrase"):
        lines.append("Original time reference: " + item["time_phrase"])
    return lines


def render_markdown(report):
    title = "Scam screening report" if report.get("status") == "scam_checked" else "Analysis report"
    lines = [
        f"# Satyastra | {title}",
        "",
        f"- **Created:** {report.get('created_at', 'Unknown')}",
        f"- **Status:** {report.get('status', 'unknown').replace('_', ' ').capitalize()}",
        "",
    ]
    provenance = report.get("provenance", {})
    input_type = provenance.get("input_type") or report.get("input_metadata", {}).get("input_type")
    if input_type in INPUT_TOOLS:
        lines.insert(-1, f"- **Input tool:** {INPUT_TOOLS[input_type]} (`{input_type}`)")
    if report.get("model"):
        lines.append(f"Model: {report['model']}")
    if report.get("verification_date"):
        lines += ["", analysis_details(report), ""]
    if report.get("note"):
        lines += ["", report["note"], ""]
    if report.get("scam_assessment"):
        scam = report["scam_assessment"]
        lines += [format_report(scam, markdown=True) if "score" in scam else format_scam_check(scam), ""]
    if provenance:
        lines += ["## Input provenance", ""]

        if input_type and input_type not in INPUT_TOOLS:
            lines.append(f"- **Input type:** `{input_type}`")

        original_title = provenance.get("original_title")
        if original_title:
            lines.append(f"- **Original title:** {original_title}")

        original_source = provenance.get("original_source")
        if original_source:
            lines.append(f"- **Original source:** `{original_source}`")

        source_role = provenance.get("source_role")
        if source_role:
            lines.append(f"- **Source role:** {source_role}")

        char_count = provenance.get("extracted_text_characters")
        if char_count is not None:
            lines.append(f"- **Extracted text characters:** {char_count}")

        note = provenance.get("note")
        if note:
            lines.append(f"- **Note:** {note}")

        lines.append("")

    if not report.get("claims") and report.get("status") not in {
        "scam_checked",
        "fact_check_unavailable",
    }:
        lines += ["No checkable factual claims were identified in the supplied text.", ""]
    for i, item in enumerate(report.get("claims", []), 1):
        key = item.get("claim_id", i)
        if item.get("claim") == "[private claim]":
            if i == 1:
                lines += [
                    "## Fact-check summary",
                    "",
                    "Claim text and source details were omitted from this private export.",
                    "",
                ]
            lines.append(
                f"- {key} | {item['verdict']} | {item['confidence'].capitalize()} confidence | {item.get('temporal_validity', '')}"
            )
            continue
        lines += [
            f"## Claim {key}",
            "",
            f"**Claim:** {item['claim']}",
            "",
            *claim_details(item),
            "",
            f"**Verdict:** {item['verdict']}  ",
            f"**Confidence:** {item['confidence']}",
            "",
            item["explanation"],
            "",
        ]
        if item.get("limitations"):
            lines += ["**Limitations**", ""] + [f"- {x}" for x in item["limitations"]] + [""]
        if item.get("sources"):
            lines += ["**Cited sources**", ""]
        for source in item.get("sources", []):
            lines.append(
                f"- {source.get('source_id', '')} [{source['title']}]({source['url']}) | Published: {source.get('published_date') or 'Unknown'}"
            )
            for check in item.get("citation_checks", []):
                if check["id"] == source.get("source_id"):
                    lines.append(f"  - {check['stance'].title()} — {check['quote']}")
            if source.get("snippet") and not item.get("citation_checks"):
                lines.append(f"  - Search snippet: {source['snippet'].replace(chr(10), ' ')}")
        cited = {source["url"] for source in item.get("sources", [])}
        other = [s for s in item.get("search_results", []) if s["url"] not in cited]
        if other:
            lines += ["", "**Additional search results**", ""]
            lines += [f"- {s.get('source_id', '')} [{s['title']}]({s['url']})" for s in other]
        lines.append("")
    # Do not let source text embed remote images or raw HTML in exported reports.
    return printable("\n".join(lines)).replace("<", "&lt;").replace("![", r"\![")


def format_fact_summary(report: dict) -> str:
    """Show the assessed claims and cited sources as plain terminal text."""
    lines = ["Fact check"]
    if report.get("status") == "fact_check_unavailable":
        lines.append("The fact-check service was unavailable.")
    elif not report.get("claims"):
        lines.append("No checkable factual claims found.")
    if report.get("note"):
        lines.append(report["note"])
    articles = {}
    legacy = {}
    for index, item in enumerate(report.get("claims", []), 1):
        key = item.get("claim_id", index)
        lines += ["", f"{key}. {item['claim']}"]
        lines.extend("   " + detail for detail in claim_details(item))
        lines.append(f"   {item['verdict']} | {item['confidence'].capitalize()} confidence")
        refs = []
        for source in item.get("sources", []):
            ref = source.get("source_id", "")
            if not ref.startswith("E"):
                ref = legacy.setdefault(source["url"], str(len(legacy) + 1))
            articles[ref] = source
            refs.append(f"[{ref}]")
        lines.append(("   " + item["explanation"] + " " + " ".join(refs)).rstrip())
        lines.extend("   Limitation: " + limit for limit in item.get("limitations", []))
    if articles:
        lines += ["", "Cited sources"]
        for ref, source in articles.items():
            title = shorten(source["title"], width=85, placeholder="...")
            role = (
                "Original input"
                if source.get("source_role") == ORIGINAL
                else source.get("source_kind", "External source")
            )
            lines += [
                f"[{ref}] {title}",
                f"    {role} | Published: {source.get('published_date') or 'Unknown'}",
                f"    {source['url']}",
            ]
    lines += ["", analysis_details(report)]
    return printable("\n".join(lines))


def save_report(report, output_dir="reports"):
    report = storage_report(report)
    out = Path(output_dir)
    out.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d_%H%M%S_%f")
    jp, mp = out / f"fact_check_{stamp}.json", out / f"fact_check_{stamp}.md"
    jp.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    mp.write_text(render_markdown(report), encoding="utf-8")
    return jp, mp
