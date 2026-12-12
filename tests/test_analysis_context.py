"""Offline regression coverage through the terminal's normal provider boundaries."""

from contextlib import redirect_stdout
from datetime import date
from io import StringIO
import json
import os
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

from bs4 import BeautifulSoup

import fact_checker as facts
import main
from evidence_context import (
    ORIGINAL,
    article_date,
    canonical_url,
    content_hash,
    distinct_sources,
    temporal_validity,
)
from reporting import format_fact_summary, render_markdown
from report_privacy import storage_report
from scam_checker import analyze_scam, format_report
from url_input import extract_article


def answer(**fields):
    return SimpleNamespace(text=json.dumps(fields))


def supported(quote, **fields):
    citations = [{"id": "E001", "stance": "supports", "quote": quote}]
    if fields.get("superseded_source") == "E002":
        citations.append({"id": "E002", "stance": "context", "quote": fields["superseded_quote"]})
    return answer(
        verdict="Supported",
        confidence="medium",
        explanation="The source states " + quote,
        citations=citations,
        **fields,
    )


def source(url, text, published=None):
    return {"url": url, "content": text, "published_date": published, "title": "Example article"}


class PublicationTests(unittest.TestCase):
    def test_article_creation_and_revision_dates_are_separate(self):
        html = (
            '<script type="application/ld+json">{"datePublished":"2006-06-25T23:08:54Z",'
            '"dateModified":"2026-11-21T17:07:40Z"}</script>'
        )
        soup = BeautifulSoup(html, "html.parser")
        self.assertEqual(article_date(soup), "2006-06-25")
        self.assertEqual(article_date(soup, modified=True), "2026-11-21")
        only_revision = BeautifulSoup(
            '<meta property="article:modified_time" content="2026-11-21">', "html.parser"
        )
        self.assertIsNone(article_date(only_revision))

    def test_metadata_fallbacks(self):
        cases = [
            ('<meta property="article:published_time" content="2020-04-22T06:00:00Z">', "2020-04-22"),
            (
                '<script type="application/ld+json">{"@graph":[{"datePublished":"2020-07-04"}]}</script>',
                "2020-07-04",
            ),
            ('<article><time datetime="2023-03-03"></time></article>', "2023-03-03"),
            (
                '<script type="application/ld+json">{"@graph":false}</script>Published on March 1, 2024',
                "2024-03-01",
            ),
            ("Event date: 3 May 2020", None),
            ("Posted On: 31 FEB 2024", None),
        ]
        for html, expected in cases:
            with self.subTest(html=html):
                self.assertEqual(article_date(BeautifulSoup(html, "html.parser")), expected)

    def test_pib_metadata_survives_extraction(self):
        original = "https://www.pib.gov.in/PressReleasePage.aspx?PRID=123"
        final = original + "&reg=48&lang=2"
        html = (
            '<div class="event-heading-background"><h1>Notice</h1></div>'
            'Posted On: 22 APR 2020 9:10PM <div id="pibReleaseBody"><p>Example.</p></div>'
        )
        metadata = {}
        with patch("url_input._download_html", return_value=(html, final)):
            self.assertEqual(
                extract_article(original, metadata=metadata), ("Notice", "Notice\nExample.", None)
            )
        self.assertEqual(metadata, {"published_date": "2020-04-22", "resolved_url": final})

    def test_temporal_boundaries(self):
        today = date(2026, 12, 12)
        cited = [{"source_id": "S1", "published_date": "2026-09-01"}]
        item = {"claim": "The helpline is currently available."}
        verdict = {"verdict": "Supported"}
        self.assertEqual(temporal_validity(item, None, today, verdict, cited), "Currently supported")
        historical = temporal_validity(item, "2020-04-22", today, verdict, cited)
        self.assertIn("Historically supported", historical)
        self.assertIn("unverified", historical)
        self.assertIn(
            "superseded",
            temporal_validity(item, "2020-04-22", today, {**verdict, "superseded_source": "S1"}, cited),
        )
        for day in ("2020-04-22", "2030-01-01", None):
            old = [{**cited[0], "published_date": day}]
            self.assertIn("unverified", temporal_validity(item, None, today, verdict, old))
        item["claim"] = "Offer valid until 12 December 2026"
        self.assertNotIn("deadline passed", temporal_validity(item, None, today, verdict, cited))
        self.assertIn(
            "deadline passed", temporal_validity(item, None, date(2026, 12, 13), verdict, cited)
        )


class IdentityTests(unittest.TestCase):
    def test_reordered_and_alternate_articles(self):
        first = "https://www.example.com/article/amp/?utm_source=r&id=1&lang=hi#notes"
        self.assertEqual(canonical_url(first), canonical_url("https://example.com/article?lang=hi&id=1"))
        self.assertNotEqual(canonical_url(first), canonical_url(first.replace("id=1", "id=2")))
        self.assertNotEqual(canonical_url(first), canonical_url(first.replace("lang=hi", "lang=en")))
        pib = "https://pib.gov.in/PressReleasePage.aspx?PRID=123"
        self.assertEqual(
            canonical_url(pib), canonical_url(pib.replace("Page", "IframePage") + "&reg=48&lang=2")
        )
        self.assertNotEqual(canonical_url(pib), canonical_url(pib + "4"))

    def test_original_wins_across_redirect_and_syndication(self):
        rows = [
            {"url": "https://example.org/a", "content_hash": content_hash("Copied story")},
            {"url": "https://mirror.org/b", "content_hash": content_hash("COPIED  story")},
            {
                "url": "https://example.org/original",
                "alternate_urls": ["https://example.org/a"],
                "source_role": ORIGINAL,
            },
        ]
        grouped = distinct_sources(rows)
        self.assertEqual(len(grouped), 1)
        self.assertEqual(grouped[0]["source_role"], ORIGINAL)
        self.assertEqual(len(distinct_sources(grouped + rows[:2])), 1)
        self.assertNotEqual(content_hash("1.2 days"), content_hash("1 2 days"))


@patch.dict(os.environ, {"ENABLE_NLI": "0"})
class PipelineTests(unittest.TestCase):
    def setUp(self):
        self.gemini = Mock()
        self.tavily = Mock()
        self.tavily.search.return_value = {"results": [source("https://example.org/a", "Example story")]}
        clients = patch.object(facts, "_get_clients", return_value=(self.gemini, self.tavily))
        clients.start()
        self.addCleanup(clients.stop)
        output = redirect_stdout(StringIO())
        output.__enter__()
        self.addCleanup(output.__exit__, None, None, None)

    def test_quick_and_deep_routing(self):
        priorities = ["background", "supporting", "primary", "primary", "supporting"]
        claims = [{"claim": f"Statement {i}", "priority": p} for i, p in enumerate(priorities)]
        self.tavily.search.return_value = {
            "results": [source("https://example.org/a", ". ".join(c["claim"] for c in claims))]
        }
        for depth, expected in [("quick", [2, 3, 1]), ("deep", [0, 1, 2, 3, 4])]:
            self.gemini.models.generate_content.side_effect = [answer(claims=claims)] + [
                supported(claims[i]["claim"]) for i in expected
            ]
            report = main.run_analysis(
                "1", "\n".join(c["claim"] for c in claims), {"input_type": "text", "depth": depth}
            )
            self.assertEqual(
                [item["claim"] for item in report["claims"]], [f"Statement {i}" for i in expected]
            )
            self.assertEqual(report["api_requests"], 1 + 2 * len(expected))
            self.assertEqual(report["distinct_evidence_count"], 1)
            summary = format_fact_summary(report)
            self.assertIn(f"{depth.title()} Check: {len(expected)} of 5 claims", summary)
            self.assertIn("API requests:", summary)
            self.assertIn("Verified:", summary)
            self.assertIn("time:", summary)

    def test_relative_time_and_independence(self):
        claim = {"claim": "The scheme is open today", "time_phrase": "today", "time_scope": "current"}
        self.gemini.models.generate_content.side_effect = [
            answer(claims=[claim]),
            supported(claim["claim"]),
        ]
        text = claim["claim"]
        self.tavily.search.return_value = {"results": [source("https://copy.example/a", text)]}
        report = facts.fact_check(
            text,
            {"input_type": "url", "source": "https://example.com/a", "published_date": "2020-01-02"},
        )
        result = report["claims"][0]
        self.assertIn("2020-01-02", self.gemini.models.generate_content.call_args.kwargs["contents"])
        self.assertEqual(result["external_evidence_count"], 0)
        self.assertIn("Historical", result["temporal_validity"])
        self.assertEqual(result["verdict"], "Insufficient Evidence")
        self.assertEqual(report["independent_evidence_count"], 0)
        self.assertIn("Original time reference: today", format_fact_summary(report))
        self.assertIn("Published: 2020-01-02", render_markdown(storage_report(report)))

    def test_duplicates_cannot_raise_confidence(self):
        self.tavily.search.return_value = {
            "results": [
                source("https://a.org/1", "An assertion is confirmed."),
                source("https://b.org/2", "An assertion is confirmed."),
            ]
        }
        self.gemini.models.generate_content.side_effect = [
            answer(claims=[{"claim": "An assertion"}]),
            supported("An assertion is confirmed."),
        ]
        claim = facts.fact_check("An assertion")["claims"][0]
        self.assertEqual(claim["confidence"], "low")
        self.assertEqual(claim["distinct_evidence_count"], 1)
        self.assertEqual(len(claim["sources"]), 1)

    def test_recent_authority_rank_and_dates(self):
        self.tavily.search.return_value = {
            "results": [
                source("https://a.gov.in/old", "Posted On: 1 June 2020. Previous scheme announcement."),
                source("https://b.gov.in/new", "Updated scheme information", "2026-10-12"),
                source("https://c.example/new", "Blog post about a scheme", "2026-12-01"),
            ]
        }
        evidence = facts.search_evidence(self.tavily, "scheme", current_on=date(2026, 12, 12))
        self.assertEqual(evidence[0]["url"], "https://b.gov.in/new")
        self.assertEqual(evidence[1]["published_date"], "2020-06-01")

    def test_deep_rechecks_historical_scheme_with_new_information(self):
        self._check_scheme_update()

    def _check_scheme_update(self, update_date=None, conflict=False):
        claim = {"claim": "The scheme is open today", "time_phrase": "today", "time_scope": "current"}
        change = "Applications for this scheme have been discontinued."
        self.tavily.search.side_effect = [
            {"results": [source("https://agency.gov.in/old", "The scheme opened today.", "2020-01-01")]},
            {
                "results": [
                    source(
                        "https://agency.gov.in/closed", change, update_date or date.today().isoformat()
                    )
                ]
            },
        ]
        self.gemini.models.generate_content.side_effect = [
            answer(claims=[claim]),
            supported("The scheme opened today."),
            supported("The scheme opened today.", superseded_source="E002", superseded_quote=change),
        ]
        report = facts.fact_check(claim["claim"], {"published_date": "2020-01-01"})
        self.assertEqual(report["api_requests"], 5)
        self.assertIn("2020-01-01", self.tavily.search.call_args_list[0].kwargs["query"])
        self.assertIn(str(date.today().year), self.tavily.search.call_args_list[1].kwargs["query"])
        if conflict:
            self.assertEqual(report["claims"][0]["verdict"], "Insufficient Evidence")
            self.assertIn("conflict", report["claims"][0]["explanation"])
        else:
            self.assertEqual(report["claims"][0]["verdict"], "Supported")
            self.assertIn("now superseded", report["claims"][0]["temporal_validity"])
        self.assertEqual(report["distinct_evidence_count"], 2)

    def test_nli_later_closure_preserves_historical_verdict(self):
        model = Mock()
        model.side_effect = lambda pairs, **kwargs: [
            {"label": "contradiction" if "discontinued" in p["text"] else "entailment", "score": 0.99}
            for p in pairs
        ]
        with (
            patch.dict(os.environ, {"ENABLE_NLI": "1"}),
            patch("evidence_registry._load_nli", return_value=model),
        ):
            self._check_scheme_update()
            self._check_scheme_update("2020-01-01", conflict=True)
        self.assertEqual(model.call_count, 4)

    def test_current_claim_with_only_stale_evidence(self):
        claim = {"claim": "The scheme is available now", "time_scope": "current"}
        self.tavily.search.return_value = {
            "results": [source("https://agency.gov.in/old", "Old scheme", "2020-01-01")]
        }
        self.gemini.models.generate_content.side_effect = [
            answer(claims=[claim]),
            supported("Old scheme"),
        ]
        report = facts.fact_check(claim["claim"], {"depth": "quick"})
        self.assertEqual(report["api_requests"], 3)
        self.assertEqual(report["claims"][0]["verdict"], "Insufficient Evidence")

    def test_follow_up_failure_keeps_original_citations(self):
        self.tavily.search.side_effect = [
            {
                "results": [
                    source("https://agency.gov.in/notice", "Original scheme is open.", "2020-03-01")
                ]
            },
            {
                "results": [
                    source(
                        "https://agency.gov.in/update", "New scheme details", date.today().isoformat()
                    )
                ]
            },
        ]
        self.gemini.models.generate_content.side_effect = [
            answer(claims=[{"claim": "The scheme is open."}]),
            supported("Original scheme is open."),
            SimpleNamespace(text=""),
        ]
        report = facts.fact_check("The scheme is open.", {"published_date": "2020-03-01"})
        item = report["claims"][0]
        self.assertEqual(item["sources"][0]["url"], "https://agency.gov.in/notice")
        self.assertIn("Follow-up assessment unavailable.", item["limitations"])

    def test_cli_combined_summary_and_private_storage(self):
        with (
            patch("builtins.input", side_effect=["3", "1", "Never share OTP.", "END", "q", "0"]),
            patch("main.save_report", return_value=("report.json", "report.md")) as save,
            patch.dict(os.environ, {"STORE_ANALYSIS_SUPABASE": "0", "SCAM_AI": "0"}),
            redirect_stdout(StringIO()) as terminal,
        ):
            self.gemini.models.generate_content.return_value = answer(claims=[])
            main.main()
        self.assertIn("Quick Check: 0 of 0 claims", terminal.getvalue())
        self.assertIn("Referenced scam categories: OTP and banking", terminal.getvalue())
        self.assertIn("Total processing time:", terminal.getvalue())
        self.assertIn("API requests: 1", terminal.getvalue())
        self.assertNotIn("Never share OTP", json.dumps(storage_report(save.call_args.args[0])))

    def test_supersession_requires_matching_quote(self):
        passage = "This helpline has been discontinued."
        self.tavily.search.return_value = {
            "results": [source("https://agency.gov.in/a", passage, "2025-01-01")]
        }
        for quote, expected in [(passage, "E001"), ("This is unrelated information.", None)]:
            self.gemini.models.generate_content.side_effect = [
                answer(claims=[{"claim": "The helpline is active."}]),
                answer(
                    verdict="Contradicted",
                    explanation="The helpline was discontinued.",
                    citations=[{"id": "E001", "quote": passage, "stance": "contradicts"}],
                    superseded_source="E001",
                    superseded_quote=quote,
                ),
            ]
            item = facts.fact_check("The helpline is active.", {"published_date": "2020-01-01"})[
                "claims"
            ][0]
            self.assertEqual(item["superseded_source"], expected)

    @patch("fact_checker.time.sleep")
    def test_retry_and_duplicate_follow_up(self, sleep):
        self.gemini.models.generate_content.side_effect = [
            RuntimeError("503"),
            answer(claims=[{"claim": "Example"}]),
            answer(verdict="Insufficient Evidence", citations=[], explanation="Unknown"),
        ]
        report = facts.fact_check("Example")
        self.assertEqual(report["api_requests"], 5)
        self.assertEqual(report["distinct_evidence_count"], 1)
        sleep.assert_called_once()

    @patch.dict(os.environ, {"GEMINI_API_KEY": "mock", "SCAM_AI": "1"})
    @patch("google.genai.Client")
    def test_combined_includes_scam_call(self, client):
        client.return_value.__enter__.return_value.models.generate_content.return_value = answer(
            context="unclear", ids=[]
        )
        self.gemini.models.generate_content.return_value = answer(claims=[])
        report = main.run_analysis("3", "Send your OTP", {"input_type": "text"})
        self.assertEqual(report["api_requests"], 2)
        self.assertEqual(report["scam_assessment"]["api_requests"], 1)


class DocumentContextTests(unittest.TestCase):
    def test_advisory_preserves_quoted_speaker_and_privacy(self):
        text = 'The police warned: "Send your OTP. Pay registration fee for a scholarship."'
        result = analyze_scam(text, source_url="https://agency.gov.in/news")
        self.assertEqual(result["score"], 0)
        self.assertIn("Official", result["document_context"])
        self.assertIn("Scholarship", result["referenced_categories"])
        self.assertIn("OTP and banking", result["referenced_categories"])
        self.assertTrue(result["referenced_mentions"][0]["quoted"])
        self.assertIn("police warned", result["referenced_mentions"][0]["context"])
        self.assertNotIn("police warned", str(storage_report({"scam_assessment": result})))
        self.assertIn("Safety is unverified", format_report(result))

    def test_warning_does_not_hide_later_request(self):
        result = analyze_scam("Never share your OTP, send your password instead.")
        self.assertEqual(result["score"], 55)
        self.assertEqual(result["indicators"][0]["phrase"], "send your password")
        self.assertTrue(result["referenced_mentions"][0]["negated"])

    def test_education_and_promotion(self):
        for text in [
            "Digital arrest is a scam.",
            "Fraudsters ask people to share OTPs.",
            'The message said "Click https://bit.ly/test" and the bank warned against it.',
        ]:
            with self.subTest(text=text):
                result = analyze_scam(text)
                self.assertEqual(result["score"], 0)
                self.assertTrue(result["referenced_categories"])
        self.assertEqual(analyze_scam("You are under digital arrest.")["score"], 55)
        self.assertEqual(analyze_scam("Fact check: Send your OTP.")["score"], 55)
