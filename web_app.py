"""Browser interface for the Satyastra analysis pipeline."""

import mimetypes
import os
from pathlib import Path
from threading import BoundedSemaphore
from time import monotonic
from urllib.parse import urlsplit

from dotenv import load_dotenv
from flask import Flask, request
from werkzeug.exceptions import BadRequest, RequestEntityTooLarge

from main import BASE_DIR, run_analysis
from reporting import INPUT_TOOLS
from scam_checker import suspicious_urls
from verification_service import extract_attachment
from web_security import WebPolicy, setting

load_dotenv(BASE_DIR / ".env")
DIST = BASE_DIR / "frontend" / "dist"
mimetypes.add_type("text/javascript", ".mjs")
mimetypes.add_type("text/javascript", ".js")
app = Flask(__name__, static_folder=str(DIST), static_url_path="")
MB = 1024 * 1024
app.config.update(MAX_CONTENT_LENGTH=26 * MB, MAX_FORM_PARTS=10)
policy = WebPolicy()
app.before_request(policy.admit)
app.after_request(policy.protect)
slots = BoundedSemaphore(setting("MAX_CONCURRENT_CHECKS", 2, 4))
MODES = {"fact": "1", "scam": "2", "combined": "3"}
TOOLS = {name.lower(): kind for kind, name in INPUT_TOOLS.items()}
AUDIO = {".mp3": "audio/mpeg", ".wav": "audio/wav", ".ogg": "audio/ogg",
         ".m4a": "audio/mp4", ".webm": "audio/webm"}
MEDIA_ERRORS = {
    "image": "No readable image text. Check Tesseract and use a clear JPEG, PNG or WebP up to 16 megapixels.",
    "pdf": "Use an unlocked PDF with selectable text and at most 30 pages. Try DRISHTI for scanned pages.",
    "audio": "No speech extracted. Check Whisper and use a playable recording of up to 3 minutes.",
}


@app.get("/")
def index():
    if not (DIST / "index.html").is_file():
        return "Build Satyastra first with npm run build --prefix frontend", 503
    return app.send_static_file("index.html")


@app.get("/health")
def health():
    if not (DIST / "index.html").is_file():
        return {"status": "frontend missing"}, 503
    return {"status": "ok"}


@app.errorhandler(RequestEntityTooLarge)
def oversized(_):
    return {"error": "Upload a smaller file. Images are limited to 10 MB, PDFs and audio to 25 MB."}, 413


@app.errorhandler(BadRequest)
def bad_input(error):
    return {"error": error.description}, 400


def read_upload(kind):
    upload = request.files.get("file")
    if not upload or len(request.files.getlist("file")) != 1:
        raise BadRequest("Select a file first.")
    language = request.form.get("language", "auto")
    languages = {"en": "2", "hi": "1", "auto": "3"}
    if language not in languages:
        raise BadRequest("Choose English, Hindi or Auto.")
    limit = (10 if kind == "image" else 25) * MB
    data = upload.read(limit + 1)
    if len(data) > limit:
        raise RequestEntityTooLarge
    name = Path(upload.filename.replace("\\", "/")).name[:255]
    if kind == "audio":
        mime = AUDIO.get(Path(name).suffix.lower())
    elif kind == "pdf":
        mime = "application/pdf"
    else:
        mime = upload.mimetype if upload.mimetype in {"image/jpeg", "image/png", "image/webp"} else None
    try:
        actual, text = extract_attachment(data, mime, limit=limit, language=languages[language])
    except (ValueError, OSError, RuntimeError, SyntaxError, ImportError, EOFError):
        raise BadRequest(MEDIA_ERRORS[kind]) from None
    if actual != kind or not text or not text.strip():
        raise BadRequest(MEDIA_ERRORS[kind])
    return name, text.strip()


def claim_view(item):
    checks = {c["id"]: c for c in item.get("citation_checks", [])}
    evidence = []
    for source in item.get("sources", []):
        check = checks.get(source.get("source_id"), {})
        evidence.append({
            "title": source.get("title") or source["url"], "url": source["url"],
            "published": source.get("published_date"),
            "excerpt": check.get("quote") or source.get("snippet", ""),
            "relationship": {"supports": "Supporting", "contradicts": "Contradicting"}.get(
                check.get("stance"), "Context"),
            "relevance": ("Related to original input" if source.get("original_related") else
                          (source.get("source_role") or "").replace("_", " ")),
        })
    return {
        "text": item["claim"], "verdict": item["verdict"], "confidence": item["confidence"].title(),
        "explanation": item["explanation"], "evidence": evidence,
        "limitations": item.get("limitations", []), "priority": item.get("priority"),
        "validity": item.get("temporal_validity"), "context": item.get("contextualized_claim"),
    }


def analyse():
    started = monotonic()
    kind = TOOLS.get(request.form.get("tool"))
    mode = request.form.get("mode")
    depth = request.form.get("depth", "quick")
    if not kind or mode not in MODES or depth not in {"quick", "deep"}:
        raise BadRequest("Choose a valid tool, analysis mode and depth.")
    metadata = {"input_type": kind, "depth": depth,
                "deadline": started + setting("CHECK_TIMEOUT_SECONDS", 210, 600)}
    extra = {}
    notes = []
    effective = mode
    if kind in MEDIA_ERRORS:
        original, text = read_upload(kind)
        extra["transcript" if kind == "audio" else "extractedText"] = text
    else:
        original = text = request.form.get("value", "").strip()
        if not text or len(text) > (12000 if kind == "text" else 4096):
            raise BadRequest("Provide text up to 12,000 characters or a URL up to 4,096 characters.")
    if kind == "url":
        from url_input import extract_article

        try:
            url = urlsplit(original)
            valid = (url.scheme in {"http", "https"} and url.hostname and url.username is None
                     and url.port in {None, 80, 443} and not any(c.isspace() or c == "\\" for c in original))
        except ValueError:
            valid = False
        if not valid:
            raise BadRequest("Use a public HTTP or HTTPS article address without login details.")
        metadata["source"] = original
        extra["url"] = original
        if mode == "scam":
            notes.append("Only the address was screened. The page was not opened.")
        elif suspicious_urls(original):
            notes.append("This address triggered a link warning. The page was not opened.")
            effective = "scam"
        else:
            title, article, error = extract_article(original, metadata=metadata)
            if error or not article:
                notes.append("Could not read this page. Paste the article into VACHAN or try a public article URL.")
                effective = "scam"
            else:
                metadata["title"] = title
                text = article
                extra["article"] = {"headline": title, "content": article, "published": metadata.get("published_date")}
        if effective != mode and mode == "fact":
            raise BadRequest(notes[-1])
    if len(text) > 250000:
        raise BadRequest("This source is too long. Paste a shorter passage in VACHAN.")
    metadata["extraction_seconds"] = monotonic() - started
    result = run_analysis(MODES[effective], text, metadata, interactive=False, scam_ai=effective == "combined")
    metadata.pop("deadline", None)
    unavailable = result["status"] == "fact_check_unavailable"
    if unavailable:
        diagnostic = result.get("error") or "Fact-check unavailable. Check the server configuration and retry."
        if mode == "fact":
            return {"error": diagnostic}, 503
        notes.append(diagnostic)
    if result.get("note"):
        notes.append(result["note"])
    notes.extend(dict.fromkeys(result.get("assessment_issues", {}).values()))
    if os.getenv("STORE_ANALYSIS_SUPABASE") == "1":
        try:
            from supabase_store import save_report_to_supabase
            save_report_to_supabase(result, "", metadata)
        except Exception:
            notes.append("Database save unavailable. You can still download this report.")
    return {
        "original": original, "analysis": mode, "depth": depth if mode != "scam" else None,
        "partial": unavailable or effective != mode or result["status"] == "fact_check_partial",
        "claims": [claim_view(item) for item in result["claims"]],
        "scam": result.get("scam_assessment"), "limitations": notes,
        "verified": result["verification_date"], "published": result.get("published_date"),
        "modified": result.get("modified_date"), "distinct": result.get("distinct_evidence_count"),
        "seconds": result["processing_seconds"], "requests": result["api_requests"],
        "extracted": result.get("claims_extracted"), "nli": result.get("nli_status"), **extra,
    }


@app.post("/api/verify")
def verify():
    if not slots.acquire(blocking=False):
        return {"error": "The server is busy. Retry shortly."}, 429, {"Retry-After": "10"}
    try:
        return analyse()
    except (BadRequest, RequestEntityTooLarge):
        raise
    except Exception as error:
        app.logger.error("Verification failed (%s)", type(error).__name__)
        return {"error": "Could not complete this check. Try another input or retry shortly."}, 500
    finally:
        slots.release()


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=8000, debug=False)
