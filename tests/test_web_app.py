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

    @patch("fact_checker._get_clients")
    def test_granth_uses_relevant_search_excerpt_over_unrelated_page_text(self, clients):
        claim = "Jupiter is the largest planet in our solar system."
        gemini, search = Mock(), Mock()
        clients.return_value = gemini, search
        search.search.side_effect = [
            {"results": []},
            {"results": [{"title": "Planet facts fixture", "url": "https://example.org/jupiter",
                          "content": claim, "raw_content": "Explore related missions and site navigation. " * 20}]},
        ]
        gemini.models.generate_content.side_effect = [SimpleNamespace(text=json.dumps(data)) for data in (
            {"claims": [{"original_claim": claim, "entities": ["Jupiter"], "time_scope": "stable"}]},
            {"verdict": "Supported", "explanation": claim,
             "citations": [{"id": "E001", "stance": "supports", "quote": claim}]},
        )]
        with patch("web_app.extract_attachment", return_value=("pdf", claim)):
            result = self.post("granth", "fact", depth="deep", file=(BytesIO(b"pdf"), "planets.pdf"))
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json["claims"][0]["verdict"], "Supported")
        self.assertEqual(result.json["claims"][0]["evidence"][0]["excerpt"], claim)
        self.assertEqual(search.search.call_args.kwargs["query"], "Jupiter largest planet our solar system")
        self.assertEqual(search.search.call_count, 2)

    @patch("url_input.extract_article", return_value=("Earth facts", "Earth has one moon.", None))
    @patch("fact_checker._get_clients")
    def test_retrieved_article_with_no_claims_retries_only_once(self, clients, extract):
        gemini, search = Mock(), Mock()
        clients.return_value = gemini, search
        gemini.models.generate_content.return_value = SimpleNamespace(text='{"claims": []}')
        result = self.post("sutra", "fact", value="https://example.org/earth")
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json["article"]["content"], "Earth has one moon.")
        self.assertEqual(result.json["claims"], [])
        self.assertEqual(result.json["extracted"], 0)
        self.assertFalse(result.json["partial"])
        self.assertEqual(result.json["requests"], 2)
        self.assertEqual(gemini.models.generate_content.call_count, 2)
        self.assertIn("Recheck", gemini.models.generate_content.call_args.kwargs["contents"])
        search.search.assert_not_called()
        extract.assert_called_once()

    @patch("fact_checker._get_clients")
    def test_sutra_marks_equivalent_original_links_as_context(self, clients):
        claim = "Earth has one moon."
        url = "https://science.example.org/earth/facts/"
        gemini, search = Mock(), Mock()
        clients.return_value = gemini, search
        search.search.return_value = {"results": [{"title": "Earth facts", "content": claim,
            "url": "https://science.example.org/earth/f%61cts/index.html?utm_source=search"}]}
        gemini.models.generate_content.side_effect = [
            SimpleNamespace(text=json.dumps({"claims":[{"claim":claim}]})),
            SimpleNamespace(text=json.dumps({"verdict":"Supported", "explanation":claim,
                "citations":[{"id":"E001","stance":"supports","quote":claim}]})),
        ]
        with patch("url_input.extract_article", return_value=("Earth facts", claim + " The surface contains water.", None)):
            result = self.post("sutra", "fact", value=url).json
        row = result["claims"][0]
        self.assertEqual(row["verdict"], "Insufficient Evidence")
        self.assertEqual(result["distinct"], 1)
        self.assertEqual(row["evidence"][0]["relationship"], "Context")
        self.assertIn("Independent evidence", row["explanation"])

    @patch("fact_checker._get_clients")
    def test_search_outage_preserves_successful_claim_and_sanitizes_partial_report(self, clients):
        moon, venus = "The Moon orbits Earth.", "Venus orbits the Sun."
        gemini, search = Mock(), Mock()
        clients.return_value = gemini, search
        denied = RuntimeError("private diagnostic")
        denied.status_code = 401
        def retrieve(**request):
            if "Venus" in request["query"]:
                raise denied
            return {"results": [{"url": "https://example.org/moon", "content": moon}]}
        search.search.side_effect = retrieve
        gemini.models.generate_content.side_effect = [
            SimpleNamespace(text=json.dumps({"claims":[{"claim":moon},{"claim":venus}]})),
            SimpleNamespace(text=json.dumps({"verdict":"Supported", "explanation":moon,
                "citations":[{"id":"E001","stance":"supports","quote":moon}]})),
        ]
        result = self.post(mode="fact", value=f"{moon} {venus}")
        self.assertTrue(result.json["partial"])
        self.assertEqual([row["verdict"] for row in result.json["claims"]], ["Supported", "Insufficient Evidence"])
        self.assertIn("Tavily rejected access", result.json["claims"][1]["explanation"])
        self.assertNotIn("private diagnostic", result.text)

    @patch("web_app.extract_attachment", return_value=("audio", "Humans first landed on the Moon in 1960."))
    @patch("fact_checker._get_clients")
    def test_audio_claim_keeps_the_year_in_the_transcription(self, clients, extract):
        gemini, search = Mock(), Mock()
        clients.return_value = gemini, search
        gemini.models.generate_content.return_value = SimpleNamespace(
            text='{"claims": [{"original_claim": "Humans first landed on the Moon"}]}'
        )
        search.search.return_value = {"results": []}
        result = self.post("shruti", "fact", file=(BytesIO(b"audio"), "clip.wav"))
        self.assertEqual(result.status_code, 200)
        self.assertIn("1960", result.json["transcript"])
        self.assertEqual(result.json["claims"][0]["text"], "Humans first landed on the Moon in 1960")
        self.assertEqual(result.json["claims"][0]["verdict"], "Insufficient Evidence")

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

    @patch("scam_checker._context")
    @patch("fact_checker._get_clients")
    def test_shruti_keeps_ambiguous_whisper_transcript_without_scoring_the_question(self, clients, scam_ai):
        transcript = ("never share your OTP or bank password with anyone. "
                      "But where else keeps promising guaranteed investment returns?")
        with patch("web_app.extract_attachment", return_value=("audio", transcript)):
            result = self.post("shruti", file=(BytesIO(b"audio"), "warning.wav"))
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json["transcript"], transcript)
        self.assertEqual(result.json["scam"]["score"], 0)
        self.assertIn("Investment", result.json["scam"]["referenced_categories"])
        self.assertEqual(result.json["requests"], 0)
        clients.assert_not_called()
        scam_ai.assert_not_called()

    def test_invalid_media(self):
        for tool, name in [("granth", "empty.pdf"), ("shruti", "x.wav"), ("drishti", "x.jpg")]:
            result = self.post(tool, file=(BytesIO(b"unreadable"), name))
            self.assertEqual(result.status_code, 400)
            self.assertIn("error", result.json)

    @patch("av.AudioResampler")
    @patch("av.open")
    def test_audio_duration_limit_counts_resampler_flush(self, opened, resample):
        from audio_input import _decode_audio
        import numpy as np
        container = opened.return_value.__enter__.return_value
        container.streams.audio = [object()]
        frame = object()
        container.decode.return_value = iter([frame])
        normal = SimpleNamespace(samples=16000, to_ndarray=lambda: np.zeros(16000))
        tail = SimpleNamespace(samples=1, to_ndarray=lambda: np.zeros(1))
        resample.return_value.resample.side_effect = [[normal], [tail]]
        with self.assertRaisesRegex(ValueError, "Audio duration exceeded"):
            _decode_audio(Path("fixture.wav"), max_seconds=1)
        self.assertEqual([call.args[0] for call in resample.return_value.resample.call_args_list], [frame, None])
