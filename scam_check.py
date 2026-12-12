"""Local screening for common scam requests in extracted text."""
from scam_checker import analyze_scam, format_report


def screen_scam(text: str) -> dict:
    """Keep the existing bot interface and screen locally."""
    result = analyze_scam(text)
    result.update(label=result["risk_level"], reasons=[s["id"] for s in result["indicators"]],
                  guidance=result["actions"][0])
    return result


def format_scam_check(result):
    if "score" in result:
        return format_report(result)
    lines = [f"Scam check: {result['label']}"]
    lines.extend(f"- {reason}" for reason in result["reasons"])
    return "\n".join([*lines, result["guidance"]])
