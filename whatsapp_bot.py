"""Provider-neutral command handling and a read-only Flask status page."""

from collections import OrderedDict
from contextlib import closing
import hmac
import os
import secrets
from dataclasses import replace
import sqlite3
from threading import Lock
from time import time

from dotenv import load_dotenv
from flask import Flask, render_template

from bot_worker import Job
from whatsapp_formatter import notice
from verification_service import MEDIA, MAX_MEDIA

load_dotenv()
COMMANDS = {"START", "HI", "HELP", "QUICK", "DEEP", "SCAM", "HINDI", "ENGLISH"}


def integer(name, default, maximum):
    try:
        return min(maximum, max(1, int(os.getenv(name, default))))
    except ValueError:
        return default


class Inbox:
    """One process owns the deduplication, admission and rate-limit decisions."""

    def __init__(self, cfg, worker):
        self.config = cfg
        self.worker = worker
        self.lock = Lock()
        self.seen = OrderedDict()
        self.users = OrderedDict()
        self.db = cfg.get("BOT_SESSION_DB")
        secret = cfg.get("BOT_SESSION_SECRET")
        if self.db and not secret:
            raise ValueError("Persistent preferences require BOT_SESSION_SECRET.")
        self.secret = secret.encode() if secret else secrets.token_bytes(32)
        if self.db:
            with closing(sqlite3.connect(self.db)) as db, db:
                db.execute(
                    "CREATE TABLE IF NOT EXISTS preferences (id TEXT PRIMARY KEY, mode TEXT, lang TEXT, expires INTEGER)"
                )
                db.execute("DELETE FROM preferences WHERE expires <= ?", (time(),))

    def restore(self, key):
        if self.db:
            with closing(sqlite3.connect(self.db)) as db, db:
                row = db.execute(
                    "SELECT mode,lang FROM preferences WHERE id=? AND expires>?", (key, time())
                ).fetchone()
                if row:
                    return row
        return self.config["BOT_CHECK_MODE"], "en"

    def accept(self, job: Job) -> str | None:
        """Handle an already authenticated message. Return a reply or None for a duplicate."""
        if not job.message_id or not job.sender:
            raise ValueError("Message ID and sender are required")
        key = hmac.digest(self.secret, job.sender.encode(), "sha256").hex()
        now = time()
        with self.lock:
            while self.seen and next(iter(self.seen.values())) <= now:
                self.seen.popitem(last=False)
            if job.message_id in self.seen:
                return None
            if len(self.seen) >= 20000:
                return notice("busy", "en")
            self.seen[job.message_id] = now + 86400
            state = self.users.pop(key, None)
            if state and state[0] > now:
                _, mode, lang, times = state
            else:
                mode, lang = self.restore(key)
                times = []
            times = [t for t in times if now - t < 60]
            self.users[key] = (now + 86400, mode, lang, times)
            if len(self.users) > 5000:
                self.users.popitem(last=False)
            if len(times) >= self.config["BOT_RATE_PER_MINUTE"]:
                return notice("rate", lang)
            times.append(now)
            body = job.body.strip()
            cmd = body.upper() if job.media is None else ""
            if cmd in COMMANDS:
                if cmd in {"SCAM", "QUICK", "DEEP"}:
                    mode = cmd.lower()
                if cmd in {"HINDI", "ENGLISH"}:
                    lang = "hi" if cmd == "HINDI" else "en"
                self.users[key] = (now + 86400, mode, lang, times)
                if self.db and cmd not in {"HI", "HELP", "START"}:
                    with closing(sqlite3.connect(self.db)) as db, db:
                        db.execute("DELETE FROM preferences WHERE expires<=?", (now,))
                        db.execute(
                            "INSERT OR REPLACE INTO preferences VALUES (?,?,?,?)",
                            (key, mode, lang, now + 2592000),
                        )
                return notice(cmd, lang)
            if len(body) > 12000 or (job.media is not None and len(job.media) > MAX_MEDIA):
                return notice("limit", lang)
            if job.media is not None:
                if job.media_type not in MEDIA or (
                    job.media_type.startswith("audio/") and not self.config["BOT_AUDIO"]
                ):
                    return notice("unsupported", lang)
            elif not body:
                return notice("HELP", lang)
            result = self.worker.submit(replace(job, body=body, mode=mode, language=lang))
            return None if result == "duplicate" else notice(result, lang)


def create_app(settings=None):
    app = Flask(__name__)
    cfg = app.config
    cfg["BOT_SESSION_DB"] = os.getenv("BOT_SESSION_DB", "").strip()
    cfg["BOT_SESSION_SECRET"] = os.getenv("BOT_SESSION_SECRET", "")
    cfg.update(
        MAX_CONTENT_LENGTH=65536,
        BOT_QUEUE_SIZE=integer("BOT_QUEUE_SIZE", 8, 50),
        BOT_CHECK_MODE=os.getenv("BOT_CHECK_MODE", "quick").lower(),
        BOT_MAX_CLAIMS=integer("BOT_MAX_CLAIMS", 3, 3),
        BOT_WORKERS=integer("BOT_WORKERS", 1, 3),
        BOT_JOB_SECONDS=integer("BOT_JOB_SECONDS", 240, 900),
        BOT_RATE_PER_MINUTE=integer("BOT_RATE_PER_MINUTE", 6, 60),
        BOT_AUDIO=os.getenv("BOT_AUDIO", "1") == "1",
        BOT_EXTERNAL_PROCESSING=os.getenv("BOT_EXTERNAL_PROCESSING", "0") == "1",
        BOT_ENABLE_NLI=os.getenv("BOT_ENABLE_NLI", "0") == "1",
    )
    cfg.update(settings or {})
    if cfg["BOT_CHECK_MODE"] not in {"scam", "quick", "deep"}:
        cfg["BOT_CHECK_MODE"] = "quick"

    @app.get("/")
    def home():
        return render_template("index.html")

    @app.get("/health")
    def health():
        return {"status": "ok", "webhook_ready": False}

    return app


app = create_app()
if __name__ == "__main__":
    app.run(host="127.0.0.1", port=integer("PORT", 5000, 65535), debug=False)
