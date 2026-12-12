"""Opt-in provider checks. Importing this module never sends a request."""

import argparse
import os

from dotenv import load_dotenv
from google import genai
from tavily import TavilyClient


def connectivity():
    gemini_key = os.getenv("GEMINI_API_KEY")
    tavily_key = os.getenv("TAVILY_API_KEY")

    # Test Gemini
    try:
        if not gemini_key:
            raise ValueError("GEMINI_API_KEY is missing")

        client = genai.Client(api_key=gemini_key)
        response = client.models.generate_content(
            model=os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite"),
            contents="Reply with exactly: Gemini connection successful.",
        )
        print("Gemini: Received response" if response.text else "Gemini: Empty response")

    except Exception as e:
        print("Gemini connection failed:", type(e).__name__)

    # Test Tavily
    try:
        if not tavily_key:
            raise ValueError("TAVILY_API_KEY is missing")

        client = TavilyClient(api_key=tavily_key)
        result = client.search(
            query="What is the official website of the World Health Organization?", max_results=1
        )

        if result.get("results"):
            print("Tavily: Connection successful")
        else:
            print("Tavily connected, but no search results returned.")

    except Exception as e:
        print("Tavily connection failed:", type(e).__name__)


def public_example():
    """Exercise the real pipeline and print its own timings without writing reports."""
    from fact_checker import fact_check, FactCheckError
    from reporting import format_fact_summary

    message = (
        "The Department of Telecom announced that all Indian mobile users would receive free internet until May 3, 2020. "
        "Users could claim this benefit by registering through a special link."
    )
    try:
        report = fact_check(message, {"input_type": "text", "depth": "deep"})
    except FactCheckError as exc:
        raise SystemExit(
            f"Live check unavailable ({type(exc).__name__}). Check keys and service availability."
        ) from None
    print(format_fact_summary(report))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--example", action="store_true", help="Run the public two-claim example using real API calls"
    )
    options = parser.parse_args()
    load_dotenv()
    if options.example:
        public_example()
    else:
        connectivity()
