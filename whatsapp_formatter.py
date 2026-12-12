"""Compact, localized replies. Preserve original claim wording and validated references."""

from collections import Counter
from urllib.parse import urlsplit
import re

from verification_service import sanitize
from scam_checker import suspicious_urls
from evidence_context import ORIGINAL

HELP = (
    "Send one forward, article URL, screenshot, PDF or voice note. QUICK checks up to 3 claims, DEEP up to 10, SCAM screens locally. HINDI / ENGLISH change replies. Avoid private information. Redacted text may reach Gemini and Tavily.",
    "एक संदेश, लेख का लिंक, स्क्रीनशॉट, PDF या वॉइस नोट भेजें। QUICK से 3 तक, DEEP से 10 तक दावे जाँचें। SCAM से केवल स्थानीय जाँच करें। भाषा के लिए HINDI / ENGLISH भेजें। निजी जानकारी न भेजें। संपादित पाठ Gemini और Tavily को जा सकता है।",
)
TEXT = {
    "HELP": HELP,
    "QUICK": ("Quick Check selected. Send a message.", "त्वरित जाँच चुनी गई। संदेश भेजें।"),
    "DEEP": ("Deep Check selected. Send a message.", "विस्तृत जाँच चुनी गई। संदेश भेजें।"),
    "SCAM": ("Scam screening only. Send a message.", "केवल धोखाधड़ी की जाँच। संदेश भेजें।"),
    "HINDI": ("Hindi selected.", "अब जवाब हिंदी में मिलेंगे।"),
    "ENGLISH": ("Replies will be in English.", "जवाब अंग्रेज़ी में मिलेंगे।"),
    "accepted": (
        "Received. Satyastra is checking your message. Redacted text may be processed by external providers.",
        "संदेश मिला। जाँच जारी है। संपादित पाठ बाहरी सेवाओं को भेजा जा सकता है।",
    ),
    "rate": ("Too many messages. Wait a minute.", "बहुत से संदेश मिले। एक मिनट रुकें।"),
    "busy": ("Queue full. Please resend later.", "कतार भरी है। बाद में फिर भेजें।"),
    "limit": ("Send one attachment or up to 12,000 characters.", "एक फ़ाइल या अधिकतम 12,000 अक्षर भेजें।"),
    "unsupported": (
        "Unsupported attachment. Try text, PNG, JPG or PDF.",
        "फ़ाइल समर्थित नहीं है। पाठ, PNG, JPG या PDF भेजें।",
    ),
    "media": (
        "Could not read this file. Try a clear image, text PDF or short recording under 10 MB.",
        "फ़ाइल पढ़ी नहीं गई। 10 MB से छोटी साफ़ तस्वीर, टेक्स्ट PDF या छोटी रिकॉर्डिंग भेजें।",
    ),
    "timeout": ("Verification timed out. Try QUICK.", "समय समाप्त हुआ। QUICK आज़माएँ।"),
    "failed": (
        "Verification service unavailable. Please try later.",
        "जाँच सेवा उपलब्ध नहीं है। बाद में फिर कोशिश करें।",
    ),
    "missing_keys": ("Fact-check providers are not configured.", "तथ्य जाँच सेवा कॉन्फ़िगर नहीं है।"),
    "access": ("Provider access denied.", "सेवा ने अनुरोध अस्वीकार किया।"),
    "invalid": ("The provider returned incomplete data.", "सेवा से अधूरी जानकारी मिली।"),
    "blocked": ("The provider declined this input.", "सेवा ने इस सामग्री की जाँच अस्वीकार की।"),
    "link": ("Address screened locally. Page not opened.", "पते की स्थानीय जाँच हुई। पेज नहीं खोला।"),
    "article": ("Article could not be retrieved. Paste its text.", "लेख नहीं खुला। उसका पाठ भेजें।"),
    "local": ("Local scam screening only.", "केवल स्थानीय जाँच की गई।"),
    "disabled": ("Online verification disabled.", "ऑनलाइन जाँच बंद है।"),
    "private": ("Send a checkable claim without private details.", "निजी जानकारी हटाकर कोई दावा भेजें।"),
    "quota": ("Fact-check provider quota reached.", "तथ्य जाँच सेवा की सीमा पूरी हुई।"),
}
HI = {
    "Supported": "समर्थित",
    "Contradicted": "खंडित",
    "Mixed": "मिश्रित",
    "Insufficient Evidence": "अपर्याप्त साक्ष्य",
    "Low": "कम",
    "Moderate": "मध्यम",
    "High": "अधिक",
    "Severe": "गंभीर",
}


def notice(key, language):
    if key in ("HI", "START"):
        return "*Satyastra*\n" + HELP[language == "hi"]
    return TEXT.get(key, TEXT["failed"])[language == "hi"]


def short(value, limit):
    clean = " ".join(sanitize(value).split())
    return clean if len(clean) <= limit else clean[: limit - 1].rsplit(" ", 1)[0] + "…"


def evidence_url(source):
    url = source.get("url", "")
    try:
        parsed = urlsplit(url)
        if (
            parsed.scheme in {"http", "https"}
            and parsed.hostname
            and parsed.username is None
            and parsed.port in {None, 80, 443}
            and len(url) <= 500
            and not suspicious_urls(url)
            and not re.search(r"(?i)[\s<>\\]|[?&](?:key|code|token|password|signature|auth)=", url)
        ):
            return url
    except ValueError:
        pass
    return None


def format_messages(report, language="en"):
    hi = language == "hi"

    def tr(value):
        return HI.get(value, value) if hi else value

    claims = report.get("claims", [])
    scam = report.get("scam_assessment", {})
    counts = Counter(tr(row["verdict"]) for row in claims)
    summary = ["*Satyastra*"]
    if counts:
        summary.append(
            ("*तथ्य जाँच* " if hi else "*Facts* ") + " · ".join(f"{k} {v}" for k, v in counts.items())
        )
    if report.get("bot_notice"):
        key = report["bot_notice"]
        summary.append(notice("quota" if key == "limit" else key, language))
    elif not claims:
        summary.append("कोई जाँच योग्य दावा नहीं मिला।" if hi else "No checkable claim found.")
    if report.get("assessment_issues"):
        summary.append("कुछ दावों की जाँच अधूरी रही।" if hi else "Some assessments were interrupted.")
    if scam:
        summary.append(
            ("*धोखाधड़ी का जोखिम* " if hi else "*Scam risk* ")
            + tr(scam["risk_level"])
            + f" ({scam['score']}/100)"
        )
        for signal in scam.get("indicators", [])[:3]:
            if signal.get("phrase"):
                summary.append("• " + short(signal["phrase"], 65))
        summary.append(
            "सुरक्षा की गारंटी नहीं है। भुगतान से पहले आधिकारिक माध्यम से पुष्टि करें। OTP साझा न करें।"
            if hi
            else "Safety is unverified. Verify through an official channel before paying. Keep OTPs private."
        )
        if scam.get("suspicious_urls"):
            summary.append("संदिग्ध लिंक न खोलें।" if hi else "Avoid opening the flagged link.")
    blocks = ["\n".join(summary)]
    urls = {}
    for row in claims:
        key = row.get("claim_id", "")
        quoted = short(row.get("original_claim") or row["claim"], 260)
        lines = [f"*{key} · {tr(row['verdict'])}*", quoted]
        refs = []
        for src in row.get("sources", []):
            ref = src.get("source_id")
            if not ref or ref not in row.get("citations", []) or src.get("source_role") == ORIGINAL:
                continue
            url = evidence_url(src)
            if url:
                urls.setdefault(ref, url)
                refs.append("[" + ref + "]")
            if len(refs) == 2:
                break
        if row.get("assessment_error"):
            error = row["assessment_error"]
            lines.append(notice("quota" if error == "limit" else error, language))
        elif hi:
            lines.append(
                {
                    "Supported": "साक्ष्य दावे का समर्थन करते हैं।",
                    "Contradicted": "साक्ष्य दावे के विपरीत हैं।",
                    "Mixed": "स्रोतों में मतभेद है।",
                    "Insufficient Evidence": "पुष्टि के लिए पर्याप्त स्वतंत्र प्रमाण नहीं मिला।",
                }[row["verdict"]]
            )
            if row.get("citation_checks"):
                lines.append("मूल अंश — " + short(row["citation_checks"][0]["quote"], 155))
        else:
            lines.append(short(row.get("explanation", ""), 190))
        if refs:
            lines.append(" ".join(refs))
        if row.get("limitations"):
            lines.append(
                "सीमा — मूल टिप्पणी: " + short(row["limitations"][0], 100)
                if hi
                else short(row["limitations"][0], 110)
            )
        blocks.append("\n".join(lines))
    blocks.extend(f"[{ref}] {url}" for ref, url in urls.items())
    blocks.append(
        (
            "प्रारंभिक जाँच। मूल स्रोत पढ़ें। समय "
            if hi
            else "Preliminary screening. Check the original sources. Time "
        )
        + f"{report.get('processing_seconds', 0):.1f} s"
    )
    chunks = []
    part = ""
    for block in blocks:
        joined = (part + "\n\n" + block).strip()
        if part and len(joined.encode("utf-16-le")) // 2 > 1450:
            chunks.append(part)
            part = block
        else:
            part = joined
    return chunks + [part]
