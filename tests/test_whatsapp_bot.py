"""Offline tests for messaging-independent services and the read-only status page."""

import io
import json
import tempfile
import time
import unittest
from pathlib import Path
from threading import Event
from types import SimpleNamespace
from unittest.mock import Mock, patch

from PIL import Image

from bot_worker import Job, Worker
from verification_service import sanitize, verify_message
from whatsapp_bot import Inbox, create_app
from whatsapp_formatter import format_messages

CONFIG = dict(
    TESTING=True, BOT_AUDIO=True, BOT_SESSION_DB="", BOT_EXTERNAL_PROCESSING=True,
    BOT_QUEUE_SIZE=1, BOT_WORKERS=1, BOT_JOB_SECONDS=120, BOT_ENABLE_NLI=False,
    BOT_RATE_PER_MINUTE=10, BOT_CHECK_MODE="quick", BOT_MAX_CLAIMS=3,
)


def message(text="A town opened a school.", message_id="test-1", sender="user-a", **values):
    return Job(message_id, sender, text, **values)


def run(job):
    return verify_message(job, CONFIG, time.monotonic() + 60)


class MessagingTests(unittest.TestCase):
    def setUp(self):
        self.worker = Mock()
        self.worker.submit.return_value = "accepted"
        self.inbox = Inbox(CONFIG, self.worker)

    def test_status_only(self):
        app = create_app(CONFIG)
        client = app.test_client()
        self.assertFalse(client.get("/health").json["webhook_ready"])
        self.assertIn(b"Messaging offline", client.get("/").data)
        self.assertTrue(all(rule.methods <= {"GET", "HEAD", "OPTIONS"} for rule in app.url_map.iter_rules()))

    def test_duplicate(self):
        self.assertIn("Received", self.inbox.accept(message()))
        self.assertIsNone(self.inbox.accept(message()))
        self.worker.submit.assert_called_once()

    def test_commands_and_isolation(self):
        for index, command in enumerate(("HI", "START", "HELP", "DEEP", "HINDI")):
            self.assertTrue(self.inbox.accept(message(command, str(index))))
        self.worker.submit.assert_not_called()
        self.inbox.accept(message("क्या यह सही है?"))
        self.inbox.accept(message(message_id="test-2", sender="user-b"))
        first, other = [call.args[0] for call in self.worker.submit.call_args_list]
        self.assertEqual((first.mode, first.language), ("deep", "hi"))
        self.assertEqual((other.mode, other.language), ("quick", "en"))
        self.inbox.accept(message("SCAM", "test-3"))
        self.inbox.accept(message("ENGLISH", "test-4"))
        self.inbox.accept(message(message_id="test-5"))
        self.assertEqual(self.worker.submit.call_args.args[0].mode, "scam")

    def test_private_preferences(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "session.db"
            cfg = CONFIG | {"BOT_SESSION_DB":str(path), "BOT_SESSION_SECRET":"local-test-secret"}
            Inbox(cfg, self.worker).accept(message("HINDI"))
            Inbox(cfg, self.worker).accept(message(message_id="test-2"))
            self.assertEqual(self.worker.submit.call_args.args[0].language, "hi")
            self.assertNotIn(b"user-a",path.read_bytes())

    def test_rate_limit(self):
        inbox = Inbox(CONFIG | {"BOT_RATE_PER_MINUTE":1}, self.worker)
        inbox.accept(message())
        self.assertIn("Wait a minute", inbox.accept(message(message_id="next")))
        self.worker.submit.assert_called_once()

    def test_media_routing(self):
        self.assertIn("Unsupported", self.inbox.accept(message(media=b"data",media_type="video/mp4")))
        self.worker.submit.assert_not_called()
        self.inbox.accept(message("caption","next",media=b"data",media_type="audio/ogg"))
        self.assertEqual(self.worker.submit.call_args.args[0].media_type, "audio/ogg")

    def test_background_and_saturation(self):
        entered, release, done = Event(), Event(), Event()
        sent = []

        def check(job, cfg, deadline):
            entered.set()
            release.wait(4)
            return {"claims":[]}

        def deliver(job, parts):
            sent.append(job.message_id)
            if len(sent)==2:
                done.set()

        worker = Worker(CONFIG, verify=check, deliver=deliver)
        try:
            self.assertEqual(worker.submit(message()),"accepted")
            self.assertTrue(entered.wait(1))
            self.assertEqual(worker.submit(message()),"duplicate")
            self.assertEqual(worker.submit(message(message_id="next")),"accepted")
            self.assertEqual(worker.submit(message(message_id="last")),"busy")
            self.assertFalse(sent)
        finally:
            release.set()
        self.assertTrue(done.wait(2))
        self.assertEqual(sent, ["test-1","next"])

    def test_timeout_reply(self):
        sent = Event()
        replies = []

        def deliver(job, parts):
            replies.extend(parts)
            sent.set()

        worker = Worker(CONFIG, verify=Mock(side_effect=TimeoutError), deliver=deliver)
        worker.submit(message())
        self.assertTrue(sent.wait(2))
        self.assertIn("timed out", replies[0])


    @patch("fact_checker._get_clients")
    @patch("sys.stdout", new_callable=io.StringIO)
    def test_engine_to_callback(self, printing, clients):
        gemini, search = Mock(), Mock()
        clients.return_value = gemini, search
        text = "Riverdale opened a library."
        source = "https://news.example/library"
        search.search.return_value = {
            "results": [{"url": source, "title": "Library opens", "content": text}]
        }
        gemini.models.generate_content.side_effect = [
            SimpleNamespace(text=json.dumps({"claims": [{"original_claim": text}]})),
            SimpleNamespace(
                text=json.dumps(
                    {
                        "claim_id": "C1",
                        "verdict": "Supported",
                        "confidence": "low",
                        "explanation": "Riverdale opened a library.",
                        "citations": [{"id": "E001", "stance": "supports", "quote": text}],
                    }
                )
            ),
        ]

        delivered = Event()
        results = []
        def deliver(job, parts):
            results.append((job.sender, " ".join(parts)))
            delivered.set()
        inbox = Inbox(CONFIG, Worker(CONFIG, deliver=deliver))
        inbox.accept(message(text))
        self.assertTrue(delivered.wait(4))
        self.assertEqual(results[0][0], "user-a")
        for expected in ("Scam risk", "Supported", source, "C1"):
            self.assertIn(expected, results[0][1])


class ServiceTests(unittest.TestCase):
    def test_private_codes_and_dates(self):
        text = (
            "Password is: Swordfish. OTP is: 2026. API_KEY=secret123. दिल्ली में ₹2500 नहीं मिले। 2025-01-01"
        )
        cleaned = sanitize(text)
        for token in ("Swordfish", "2026", "secret123"):
            self.assertNotIn(token, cleaned)
        self.assertIn("दिल्ली में ₹2500 नहीं मिले। 2025-01-01", cleaned)

    def test_text_pdf_extraction(self):
        import pymupdf

        with pymupdf.open() as doc:
            page = doc.new_page()
            page.insert_text((60, 60), "Send your OTP")
            data = doc.tobytes()
        report = run(message("", media=data, media_type="application/pdf", mode="scam"))
        self.assertGreater(report["scam_assessment"]["score"], 0)

    @patch("sys.stdout", new_callable=io.StringIO)
    def test_ogg_opus_decoding(self, printing):
        import av
        import numpy as np

        output = io.BytesIO()
        with av.open(output, mode="w", format="ogg") as container:
            stream = container.add_stream("libopus", rate=48000)
            stream.layout = "mono"
            frame = av.AudioFrame.from_ndarray(
                np.zeros((1, 4800), dtype=np.int16), format="s16", layout="mono"
            )
            frame.sample_rate = 48000
            for packet in stream.encode(frame) + stream.encode(None):
                container.mux(packet)
        with patch("audio_input.whisper.load_model") as load:
            load.return_value.transcribe.return_value = {"text": "Send your OTP"}
            report = run(message("", media=output.getvalue(), media_type="audio/ogg", mode="scam"))
            self.assertGreater(load.return_value.transcribe.call_args.args[0].size, 0)
        self.assertGreater(report["scam_assessment"]["score"], 0)

    @patch("fact_checker.fact_check")
    def test_scam_and_redaction(self, facts):
        facts.return_value = {"claims": []}
        text = "Send your OTP: 123456. password: secret. Account number: 123456789012. Pay ₹5000 on 2020-05-03."
        result = run(message(text))
        self.assertGreater(result["scam_assessment"]["score"], 0)
        safe = facts.call_args.args[0]
        self.assertIn("₹5000", safe)
        self.assertIn("2020-05-03", safe)
        for token in ("123456", "secret", "123456789012"):
            self.assertNotIn(token, safe)
        self.assertNotIn("123456", str(format_messages(result)))
        facts.reset_mock()
        run(message(text, mode="scam"))
        facts.assert_not_called()

    @patch("fact_checker.fact_check", side_effect=TimeoutError)
    def test_scam_survives_api_failure(self, facts):
        report = run(message("Send your OTP"))
        output = " ".join(format_messages(report))
        self.assertIn("Scam risk", output)
        self.assertIn("timed out", output)

    @patch("url_input.extract_article")
    @patch("fact_checker.fact_check", return_value={"claims": []})
    def test_url_screening(self, facts, fetch):
        run(message("https://bit.ly/test"))
        run(message("https://example.org", mode="scam"))
        fetch.assert_not_called()
        fetch.return_value = ("Title", "A public article.", None)
        run(message("https://example.org/article"))
        fetch.assert_called_once()
        self.assertEqual(facts.call_args.args[0], "A public article.")

    def test_invalid_media(self):
        for data in (b"", b"fake png"):
            self.assertEqual(run(message("", media=data, media_type="image/png"))["bot_notice"], "media")
        with patch("verification_service.MAX_MEDIA", 2):
            self.assertEqual(run(message("", media=b"abc", media_type="image/png"))["bot_notice"], "media")

    @patch("image_input.extract_image_text", return_value="Share your OTP")
    def test_image_cleanup(self, ocr):
        data = io.BytesIO()
        Image.new("RGB", (5, 5)).save(data, "PNG")
        result = run(message("", mode="scam", media=data.getvalue(), media_type="image/png"))
        self.assertGreater(result["scam_assessment"]["score"], 0)
        self.assertFalse(Path(ocr.call_args.args[0]).exists())

    def test_partial_hindi_and_valid_sources(self):
        good = "https://news.example/article?id=123"
        row = {
            "claim_id": "C1",
            "claim": "Delhi में ₹5000 नहीं मिले।",
            "verdict": "Contradicted",
            "explanation": "The agency denied it.",
            "citations": ["E001"],
            "citation_checks": [
                {
                    "id": "E001",
                    "quote": "The agency explicitly denied the advertised payment to the public in Delhi.",
                }
            ],
            "sources": [
                {"source_id": "E001", "url": good},
                {"source_id": "F1", "url": "https://other.org"},
            ],
        }
        report = {
            "assessment_issues": {"C2": "timeout"},
            "claims": [row] * 10
            + [
                dict(
                    row,
                    claim_id="C2",
                    assessment_error="timeout",
                    verdict="Insufficient Evidence",
                    sources=[],
                )
            ],
        }
        parts = format_messages(report, "hi")
        text = "\n".join(parts)
        self.assertIn("खंडित", text)
        self.assertIn("Delhi में ₹5000 नहीं", text)
        self.assertIn("समय समाप्त", text)
        self.assertEqual(text.count(good), 1)
        self.assertNotIn("other.org", text)
        self.assertTrue(all(len(p.encode("utf-16-le")) <= 2900 for p in parts))
        self.assertGreater(len(parts), 1)
