from pathlib import Path
from datetime import datetime
from text_input import take_text_input
from concurrent.futures import ThreadPoolExecutor
import os
from time import monotonic
from analysis_usage import api_calls
from evidence_context import iso_date, labeled_date
from reporting import INPUT_TOOLS, analysis_details, format_fact_summary, save_report
from text_normalizer import normalize_extracted_text
from scam_checker import analyze_scam, format_report, suspicious_urls, link_claim_context

BASE_DIR = Path(__file__).resolve().parent
REPORT_DIR = BASE_DIR / "reports"

def acquire_input(mode="3"):
    print("\n========== Satyastra ==========")
    print(f"1. {INPUT_TOOLS['text']}  | Paste text")
    print(f"2. {INPUT_TOOLS['image']} | Extract text from an image (OCR)")
    print(f"3. {INPUT_TOOLS['pdf']}  | Extract text from a PDF")
    print(f"4. {INPUT_TOOLS['url']}   | Extract an article from a URL")
    print(f"5. {INPUT_TOOLS['audio']}  | Transcribe audio or a song")
    print("0. Exit")
    choice = input("\nChoose an input tool: ").strip()
    meta = {"input_type": None, "source": None, "title": None}
    text = None
    extraction_started = None
    if choice == "1":
        meta["input_type"] = "text"; text = take_text_input()
    elif choice == "2":
        from image_input import extract_image_text
        path = input("Enter image path: ").strip().strip('"')
        meta.update(input_type="image", source=path)
        extraction_started = monotonic()
        text = extract_image_text(path)
    elif choice == "3":
        from pdf_input import extract_pdf_text
        path = input("Enter PDF file path: ").strip().strip('"')
        meta.update(input_type="pdf", source=path)
        extraction_started = monotonic()
        text = extract_pdf_text(path)
    elif choice == "4":
        meta["input_type"] = "url"; url = input("Enter article or webpage URL: ").strip(); meta["source"] = url
        if mode == "2":
            return url, meta
        from url_input import extract_article, normalize_article_url
        url = normalize_article_url(url)
        meta["source"] = url
        if suspicious_urls(url):
            return url, meta
        extraction_started = monotonic()
        title, text, error = extract_article(url, metadata=meta)
        meta["title"] = title
        if error:
            print(f"Could not extract the webpage. {error}"); return None, None

    elif choice == "5":
        from audio_input import transcribe_audio
        meta["input_type"] = "audio"; path = input("Enter audio file path: ").strip().strip('"'); meta["source"] = path
        language = input("Audio language (1=Hindi, 2=English, 3=Auto): ").strip()
        extraction_started = monotonic()
        text = transcribe_audio(path, language, save_transcript=False)
    elif choice == "0": return "EXIT", None
    else:
        print("Invalid choice."); return None, None
    if not text or not text.strip():
        print("No text was extracted. Try another input."); return None, None
    if extraction_started is not None:
        meta["extraction_seconds"] = monotonic() - extraction_started
    return text.strip(), meta


def check_facts(text: str, metadata: dict, *, interactive=True) -> dict:
    """Retry a temporary provider outage without reacquiring the input."""
    from fact_checker import fact_check, GeminiUnavailable
    while True:
        try:
            return fact_check(normalize_extracted_text(text), metadata)
        except GeminiUnavailable:
            if not interactive or input("Gemini is busy. Retry the same fact-check? (y/n): ").lower() != "y":
                raise


def run_analysis(mode: str, text: str, metadata: dict, *, interactive=True, scam_ai=True) -> dict:
    """Keep a usable scam result even if the independent fact check fails."""
    started = monotonic()
    initial_calls = api_calls.get()
    report = {"project":"Satyastra", "created_at":datetime.now().astimezone().isoformat(),
              "claims":[], "status":"scam_checked"}
    with ThreadPoolExecutor(max_workers=1) as pool:
        scam = None
        if mode in {"2","3"}:
            material = text
            if metadata.get("source") and metadata["input_type"] == "url" and metadata["source"] != text:
                material = metadata["source"] + "\n" + text
            scam = pool.submit(analyze_scam, material, use_ai=scam_ai and os.getenv("SCAM_AI","1") != "0",
                               source_url=metadata.get("source") if metadata["input_type"] == "url" else None)
        if mode in {"1","3"}:
            try:
                report = check_facts(text, metadata, interactive=interactive)
            except Exception as exc:
                report["status"] = "fact_check_unavailable"
                if getattr(exc, "diagnostic", None):
                    report["error"] = "Claim extraction failed. " + exc.diagnostic
                else:
                    print(f"Fact-check unavailable ({type(exc).__name__}).")
        if scam:
            report["scam_assessment"] = scam.result()
            link_claim_context(report["scam_assessment"],report["claims"])
    report["input_metadata"] = metadata
    report.update(published_date=iso_date(metadata.get("published_date")) or labeled_date(text),
                  modified_date=iso_date(metadata.get("modified_date")),
                  verification_date=datetime.now().date().isoformat(),
                  processing_seconds=round(metadata.get("extraction_seconds", 0) + monotonic()-started,3),
                  api_requests=api_calls.get()-initial_calls + report.get("scam_assessment",{}).get("api_requests",0))
    report["provenance"] = {"input_type":metadata["input_type"], "original_source":metadata.get("source"),
                            "original_title":metadata.get("title"), "extracted_text_characters":len(text)}
    return report


def main() -> None:
    try:
        from dotenv import load_dotenv
        load_dotenv(BASE_DIR / ".env")
    except ImportError:
        pass
    print("Satyastra")
    while True:
        mode = input("\n1. Fact-check only\n2. Scam-check only\n3. Combined analysis\n0. Exit\nChoose mode: ").strip()
        if mode == "0": return
        if mode not in {"1","2","3"}: continue
        try:
            text, metadata = acquire_input(mode)
        except ImportError as exc:
            print(f"Input dependency unavailable: {exc.name}. Install requirements.txt.")
            continue
        if text == "EXIT" and metadata is None: return
        if not text: continue
        depth = ""
        if mode != "2":
            depth = input("Online fact-check: Quick (q, up to 3 claims), Deep (y/d, up to 10), or skip (n)? ").strip().lower()
            metadata["depth"] = "quick" if depth in {"q","quick"} else "deep"
        if mode != "2" and depth not in {"q","quick","d","deep","y","yes"}:
            if mode == "3":
                mode = "2"
            else:
                path, _ = save_report({"project":"Satyastra","status":"extracted_not_fact_checked",
                                       "input_metadata":metadata,"claims":[]}, REPORT_DIR)
                print("Extraction summary saved:", path)
                continue
        report = run_analysis(mode, text, metadata)
        if report.get("scam_assessment"):
            print("\n" + format_report(report["scam_assessment"]))
        if mode != "2":
            print("\n" + format_fact_summary(report))
        else:
            print(analysis_details(report))
        jp, mp = save_report(report, REPORT_DIR)
        print(f"\nSaved reports\n  Readable report: {mp}\n  JSON data:       {jp}")
        if os.getenv("STORE_ANALYSIS_SUPABASE") == "1":
            try:
                from supabase_store import save_report_to_supabase
                save_report_to_supabase(report, "", metadata)
            except Exception as exc:
                print(f"Database save unavailable ({type(exc).__name__}). Local reports saved.")


if __name__ == "__main__":
    main()
