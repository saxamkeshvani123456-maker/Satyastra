"""Bounded in-process jobs. No message bodies or phone numbers on disk."""

from dataclasses import dataclass, field
from queue import Queue, Full
from threading import Lock, Thread
import logging
import time

log = logging.getLogger(__name__)


@dataclass(frozen=True, repr=False)
class Job:
    message_id: str
    sender: str
    body: str
    mode: str = "quick"
    language: str = "en"
    media: bytes | None = None
    media_type: str = ""
    received: float = field(default_factory=time.monotonic)


class Worker:
    def __init__(self, config, *, deliver, verify=None):
        from verification_service import verify_message

        self.config = config
        self.verify = verify or verify_message
        self.deliver = deliver
        self.jobs = Queue(maxsize=config["BOT_QUEUE_SIZE"])
        self.lock = Lock()
        self.started = False
        self.active = set()

    def submit(self, job):
        with self.lock:
            if job.message_id in self.active:
                return "duplicate"
            if not self.started:
                for _ in range(self.config["BOT_WORKERS"]):
                    Thread(target=self._run, daemon=True, name="verification").start()
                self.started = True
            self.active.add(job.message_id)
            try:
                self.jobs.put_nowait(job)
            except Full:
                self.active.remove(job.message_id)
                return "busy"
            return "accepted"

    def _run(self):
        from whatsapp_formatter import format_messages, notice

        while True:
            job = self.jobs.get()
            try:
                try:
                    deadline = job.received + self.config["BOT_JOB_SECONDS"]
                    if time.monotonic() >= deadline:
                        raise TimeoutError
                    report = self.verify(job, self.config, deadline)
                    parts = format_messages(report, job.language)
                except TimeoutError:
                    parts = [notice("timeout", job.language)]
                except Exception as exc:
                    log.warning("Verification failed (%s)", type(exc).__name__)
                    parts = [notice("failed", job.language)]
                self.deliver(job, parts)
            except Exception as exc:
                log.warning("Result callback failed (%s)", type(exc).__name__)
            finally:
                with self.lock:
                    self.active.discard(job.message_id)
                self.jobs.task_done()
                # Don't pin the previous message while waiting on an idle queue.
                job = report = parts = None
