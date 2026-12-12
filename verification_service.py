"""Programmatic verification for normalized text or attachment bytes. No prompts or saved reports."""

from pathlib import Path
import re
import tempfile
import time

from scam_checker import analyze_scam, link_claim_context, suspicious_urls, URL
from text_normalizer import normalize_extracted_text

MEDIA = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "application/pdf": ".pdf",
    "audio/webm": ".webm",
    "audio/ogg": ".ogg",
    "audio/opus": ".ogg",
    "audio/mpeg": ".mp3",
    "audio/mp4": ".m4a",
    "audio/wav": ".wav",
    "audio/x-wav": ".wav",
    "audio/aac": ".aac",
    "audio/amr": ".amr",
}
MAX_MEDIA = 10 * 1024 * 1024


def sanitize(text: str) -> str:
    """Mask secrets locally, retaining ordinary dates, denominations and negation."""
    text = URL.sub("[link]", text)
    text = re.sub(r"[\w.+-]+@[\w.-]+", "[private]", text)
    text = re.sub(
        r"(?i)(?:\b(?:password|passcode|passwd)\b|पासवर्ड)\s*(?:(?:is\b|है)\s*)?[:=]?\s*\S+",
        "[private]",
        text,
    )
    text = re.sub(
        r"(?i)(?:\b(?:otp|pin|cvv|account(?: number| no\.?)?|a/c|card(?: number)?)\b|ओटीपी|पिन|खाता)"
        r"[\s:#=-]*(?:(?:is|है)[\s:#=-]*)?\d(?:[\s-]*\d){2,}",
        "[private]",
        text,
    )
    text = re.sub(r"(?i)\b[A-Z]{4}0[A-Z0-9]{6}\b|\b[A-Z]{5}\d{4}[A-Z]\b", "[private]", text)
    text = re.sub(
        r"(?i)\b(?:bearer\s+|(?:api[_ -]?key|auth[_ -]?token)\s*[:=]\s*)\S+", "[private]", text
    )
    text = re.sub(r"(?<!\w)\+?\d(?:[ ().-]*\d){8,}(?!\w)", "[private]", text)

    def short_number(match):
        prefix = text[max(0, match.start() - 24) : match.start()]
        if re.search(r"(?:₹|[$€£]|\b(?:rs\.?|inr|rupees))\s*$", prefix, re.I):
            return match[0]
        if re.fullmatch(r"(?:19|20)\d\d", match[0]):
            return match[0]
        return "[private]"

    return re.sub(r"(?<!\w)\d{4,8}(?!\w)", short_number, text)


def extract_media(job, config, deadline):
    """Validate caller-supplied bytes locally. Network retrieval belongs to an adapter."""
    if time.monotonic() >= deadline:
        raise TimeoutError
    return extract_attachment(job.media, job.media_type, audio_enabled=config["BOT_AUDIO"])


def extract_attachment(data, media_type, *, audio_enabled=True, limit=MAX_MEDIA, language="3"):
    """Use a generated file name and check actual content before extraction."""
    if not isinstance(data, bytes) or not 0 < len(data) <= limit:
        raise ValueError("Empty or oversized attachment")
    if media_type not in MEDIA:
        raise ValueError("Unsupported attachment")
    with tempfile.TemporaryDirectory(prefix="verify-") as folder:
        path = Path(folder) / ("input" + MEDIA[media_type])
        path.write_bytes(data)
        with path.open("rb") as stream:
            head = stream.read(16)
        if media_type.startswith("image/"):
            from PIL import Image
            from image_input import extract_image_text

            with Image.open(path) as img:
                if img.width * img.height > 16000000 or Image.MIME.get(img.format) != media_type:
                    raise ValueError("Invalid image")
                img.verify()
            return "image", extract_image_text(str(path), timeout=25)
        if path.suffix == ".pdf":
            import pymupdf
            from pdf_input import extract_pdf_text

            if not head.startswith(b"%PDF-"):
                raise ValueError("Invalid PDF")
            with pymupdf.open(path) as pdf:
                if not pdf.is_pdf or pdf.needs_pass or not 1 <= len(pdf) <= 30:
                    raise ValueError("Unsupported PDF")
            return "pdf", extract_pdf_text(str(path))
        signatures = {
            ".webm": (bytes.fromhex("1a45dfa3"),),
            ".ogg": (b"OggS",),
            ".mp3": (b"ID3", b"\xff"),
            ".wav": (b"RIFF",),
            ".aac": (b"\xff",),
            ".amr": (b"#!AMR",),
        }
        if not audio_enabled or not (
            head[4:8] == b"ftyp" if path.suffix == ".m4a" else head.startswith(signatures[path.suffix])
        ):
            raise ValueError("Invalid audio")
        import av

        with av.open(str(path), options={"protocol_whitelist": "file"}) as container:
            if not container.streams.audio or any(not video.disposition.attached_pic & video.disposition for video in container.streams.video):
                raise ValueError("Unsupported tracks")
            if container.duration and container.duration > 180 * av.time_base:
                raise ValueError("Audio too long")
        from audio_input import transcribe_audio

        return "audio", transcribe_audio(
            str(path), language_choice=language, save_transcript=False, max_seconds=180
        )


def verify_message(job, config, deadline):
    """Run local checks first. Only a standalone screened article address can be fetched."""
    text = job.body
    meta = {
        "input_type": "text",
        "depth": job.mode,
        "enable_nli": config["BOT_ENABLE_NLI"],
        "deadline": deadline,
        "sanitize": sanitize,
    }
    meta["quick_limit"] = config.get("BOT_MAX_CLAIMS", 3)
    issue = None
    local_only = job.mode == "scam" or not config["BOT_EXTERNAL_PROCESSING"]
    if job.media is not None:
        try:
            kind, extracted = extract_media(job, config, deadline)
            if not extracted:
                raise ValueError("Empty extraction")
            meta["input_type"] = kind
            text = (job.body + "\n" + extracted).strip()
        except TimeoutError:
            issue = "timeout"
        except Exception:
            issue = "media"
    elif re.fullmatch(r"https?://\S+", text, re.I):
        if (
            local_only
            or suspicious_urls(text)
            or re.search(r"(?i)[?&](?:token|key|password|code|auth|signature)=", text)
        ):
            issue = "link"
        else:
            from url_input import extract_article

            title, body, error = extract_article(text, metadata=meta)
            if error or not body:
                issue = "article"
            else:
                meta.update(input_type="url", source=text, title=sanitize(title or ""))
                text = body
    text = normalize_extracted_text(text[:50000])
    screening = analyze_scam(text, use_ai=False, source_url=meta.get("source"))
    report = {"claims": [], "scam_assessment": screening}
    if issue or local_only:
        report["bot_notice"] = issue or ("local" if job.mode == "scam" else "disabled")
    elif time.monotonic() >= deadline:
        report["bot_notice"] = "timeout"
    else:
        try:
            from fact_checker import fact_check

            safe = sanitize(text)
            if not re.sub(r"\[(?:private|link)\]", "", safe).strip():
                report["bot_notice"] = "private"
            else:
                report.update(fact_check(safe, meta))
        except TimeoutError:
            report["bot_notice"] = "timeout"
        except Exception as exc:
            report["bot_notice"] = getattr(exc, "kind", "failed")
    link_claim_context(screening, report["claims"])
    report["processing_seconds"] = round(time.monotonic() - job.received, 1)
    return report
