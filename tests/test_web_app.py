"""Exercise browser submissions and real analysis with external services stubbed."""

from io import BytesIO
import json
import os
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

import fact_checker
from web_app import app

ASSETS = Path(__file__).resolve().parents[1] / "frontend" / "src" / "assets" / "artwork"


@patch.dict(os.environ, {"STORE_ANALYSIS_SUPABASE": "0", "ENABLE_NLI": "0", "SCAM_AI": "0"})
class BrowserTests(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()

    def post(self, tool="vachan", mode="scam", **data):
        return self.client.post("/api/verify", headers={"X-Satyastra": "1"},
                                data={"tool": tool, "mode": mode, **data})

    def test_no_cross_origin_forms(self):
        self.assertEqual(self.client.post("/api/verify").status_code, 403)
        response = self.client.post("/api/verify", headers={"X-Satyastra": "1", "Sec-Fetch-Site": "cross-site"})
        self.assertEqual(response.status_code, 403)

    def test_bad_requests(self):
        for data in [{"tool": "other"}, {"value": " "}, {"value": "a" * 12001},
                     {"mode": "other"}, {"depth": "other"}, {"tool": "sutra", "value": "file:///x"},
                     {"tool": "sutra", "value": "https://user:pass@example.com"}]:
            self.assertEqual(self.post(**data).status_code, 400)

    @patch.dict(os.environ, {"SCAM_AI": "1"})
    @patch("scam_checker._context")
    @patch("main.check_facts")
    def test_local_scam_and_referenced_warning(self, facts, ai):
        result = self.post(value="Scholarship approved! Pay registration fee.")
        self.assertEqual(result.headers["Cache-Control"], "no-store")
        self.assertEqual(result.json["scam"]["score"], 50)
        self.assertEqual(result.json["requests"], 0)
        warning = self.post(value='The police warned: "Pay registration fee for a scholarship."')
        self.assertEqual(warning.json["scam"]["score"], 0)
        self.assertIn("Scholarship", warning.json["scam"]["referenced_categories"])
        facts.assert_not_called()
        ai.assert_not_called()

    @patch("builtins.input", side_effect=AssertionError("prompt"))
    @patch("fact_checker._get_clients", side_effect=fact_checker.GeminiUnavailable("secret", kind="busy"))
    def test_outage_preserves_scam(self, clients, prompt):
        result = self.post(mode="combined", value="Send your OTP")
        self.assertTrue(result.json["partial"])
        self.assertEqual(result.json["scam"]["score"], 55)
        self.assertIn("temporarily unavailable", result.json["limitations"][0])
        self.assertNotIn("secret", result.text)
        self.assertEqual(self.post(mode="fact", value="Statement").status_code, 503)
        prompt.assert_not_called()

    @patch("fact_checker._get_clients")
    def test_live_pipeline_contract(self, clients):
        claim = "The Moon orbits Earth."
        gemini, search = Mock(), Mock()
        clients.return_value = gemini, search
        search.search.return_value = {"results": [{"title": "Astronomy", "url": "https://example.org/moon",
                                                   "content": claim, "published_date": "2025-01-01"}]}
        assessment = {"verdict": "Supported", "confidence": "medium", "explanation": "The source confirms the Moon orbits Earth.",
                      "citations": [{"id": "E001", "stance": "supports", "quote": claim}]}
        gemini.models.generate_content.side_effect = [
            SimpleNamespace(text=json.dumps(data)) for data in ({"claims": [{"claim": claim}]}, assessment)]
        result = self.post(mode="fact", depth="deep", value=claim).json
        self.assertEqual(result["depth"], "deep")
        self.assertIsNone(result["scam"])
        self.assertEqual(result["distinct"], 1)
        self.assertEqual(result["claims"][0]["evidence"][0]["excerpt"], claim)
        self.assertEqual(result["claims"][0]["confidence"], "Low")
        self.assertEqual(result["requests"], 3)

    @patch("url_input.extract_article")
    @patch("main.check_facts")
    def test_address_only_and_flagged_links(self, facts, extract):
        for mode in ("scam", "combined"):
            result = self.post("sutra", mode, value="https://bit.ly/sample")
            self.assertTrue(result.json["scam"]["suspicious_urls"])
            self.assertNotIn("article", result.json)
        self.assertEqual(self.post("sutra", "fact", value="https://bit.ly/sample").status_code, 400)
        extract.assert_not_called()
        facts.assert_not_called()

    @patch("fact_checker._get_clients", side_effect=fact_checker.FactCheckError(kind="missing_keys"))
    @patch("url_input.extract_article")
    def test_article_context(self, extract, clients):
        def article(url, metadata):
            metadata["published_date"] = "2021-02-03"
            return "Announcement", "Scholarship approved! Pay registration fee.", None
        extract.side_effect = article
        result = self.post("sutra", "combined", value="https://example.org/news").json
        self.assertEqual(result["published"], "2021-02-03")
        self.assertEqual(result["article"]["headline"], "Announcement")
        self.assertEqual(result["scam"]["score"], 50)

    def test_real_pdf(self):
        data = (ASSETS / "granth-example.pdf").read_bytes()
        result = self.post("granth", file=(BytesIO(data), "../../test.pdf"))
        self.assertIn("Apollo", result.json["extractedText"])
        self.assertEqual(result.json["original"], "test.pdf")

    @patch("web_app.extract_attachment", return_value=("audio", "Send your OTP"))
    def test_recording_and_language(self, extract):
        result = self.post("shruti", language="hi", file=(BytesIO(b"audio"), "clip.webm"))
        self.assertEqual(result.json["transcript"], "Send your OTP")
        self.assertEqual(extract.call_args.kwargs["language"], "1")
        self.assertEqual(extract.call_args.args[1], "audio/webm")

    def test_invalid_media(self):
        for tool, name in [("granth", "empty.pdf"), ("shruti", "x.wav"), ("drishti", "x.jpg")]:
            result = self.post(tool, file=(BytesIO(b"unreadable"), name))
            self.assertEqual(result.status_code, 400)
            self.assertIn("error", result.json)
