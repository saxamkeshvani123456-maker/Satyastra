"""Same-origin deployment policy and per-process request budgets for one Gunicorn worker."""

from collections import Counter, deque
from ipaddress import ip_address, ip_network
from math import ceil
import os
import re
from threading import Lock
from time import monotonic
from urllib.parse import urlsplit

from flask import request

LOCAL = {"localhost", "127.0.0.1", "::1"}


def setting(key, default, maximum):
    value = int(os.getenv(key, str(default)))
    if not 1 <= value <= maximum:
        raise ValueError(f"{key} must be between 1 and {maximum}")
    return value


def public_origins(value):
    origins = set()
    for entry in value.split(","):
        entry = entry.strip().lower()
        if not entry:
            continue
        url = urlsplit(entry)
        host = url.hostname or ""
        labels = host.split(".")
        if (url.scheme != "https" or url.username is not None or len(labels) < 2
                or len(host) > 253 or host in LOCAL or not labels[-1].isalpha()
                or not all(re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", label) for label in labels)
                or not (url.port is None or 1 <= url.port <= 65535)
                or entry not in {f"https://{url.netloc}", f"https://{url.netloc}/"}
                or url.netloc.endswith(":")):
            raise ValueError("PUBLIC_ORIGINS must contain exact HTTPS origins without paths.")
        origins.add("https://" + host + (f":{url.port}" if url.port not in (None, 443) else ""))
    return origins


class RequestBudget:
    """A sliding minute, bounded by the total number of requests admitted."""

    def __init__(self, per_client, total):
        self.per_client = per_client
        self.total = total
        self.events = deque()
        self.counts = Counter()
        self.lock = Lock()

    def retry_after(self, key):
        with self.lock:
            now = monotonic()
            while self.events and self.events[0][0] <= now - 60:
                _, old = self.events.popleft()
                self.counts[old] -= 1
                if not self.counts[old]:
                    del self.counts[old]
            if self.counts[key] >= self.per_client:
                first = next(t for t, client in self.events if client == key)
            elif len(self.events) >= self.total:
                first = self.events[0][0]
            else:
                self.events.append((now, key))
                self.counts[key] += 1
                return 0
            return max(1, ceil(60 - (now - first)))


class WebPolicy:
    def __init__(self):
        self.origins = public_origins(os.getenv("PUBLIC_ORIGINS", ""))
        self.proxies = [ip_network(s.strip()) for s in os.getenv("TRUSTED_PROXY_CIDRS", "").split(",") if s.strip()]
        if any(network.prefixlen == 0 for network in self.proxies):
            raise ValueError("Do not trust all proxies.")
        self.budget = RequestBudget(setting("CHECKS_PER_MINUTE", 60, 600),
                                    setting("TOTAL_CHECKS_PER_MINUTE", 120, 6000))

    def client(self):
        peer = ip_address(request.remote_addr or "127.0.0.1")
        secure = request.is_secure
        if any(peer in network for network in self.proxies):
            # Exactly one trusted reverse proxy must overwrite both headers.
            secure = request.headers.get("X-Forwarded-Proto", "").lower() == "https"
            forwarded = request.headers.get("X-Forwarded-For", "").split(",")[-1].strip()
            if forwarded:
                try:
                    peer = ip_address(forwarded)
                except ValueError:
                    pass
        return str(peer), secure

    def admit(self):
        if request.path == "/health":
            return None
        client, secure = self.client()
        authority = request.host.lower()
        try:
            parsed = urlsplit("//" + authority)
            if parsed.port == 0:
                raise ValueError("Invalid port")
        except ValueError:
            return {"error": "Invalid host."}, 400
        origin = ("https://" if secure else "http://") + authority
        if self.origins:
            allowed = origin in self.origins
        else:
            allowed = parsed.hostname in LOCAL and parsed.username is None and not parsed.path
        if not allowed:
            return {"error": "Untrusted host or protocol."}, 403
        if request.path == "/api/verify" and request.method == "POST":
            supplied = request.headers.get("Origin")
            if (request.headers.get("X-Satyastra") != "1"
                    or request.headers.get("Sec-Fetch-Site", "same-origin") != "same-origin"
                    or (supplied is not None and supplied != origin)
                    or (self.origins and not supplied)):
                return {"error": "Open the app on its configured origin."}, 403
            retry = self.budget.retry_after(client)
            if retry:
                return {"error": f"Too many checks. Retry in {retry} seconds."}, 429, {"Retry-After": str(retry)}
        return None

    def protect(self, response):
        headers = response.headers
        if request.path.startswith("/api/"):
            headers["Cache-Control"] = "no-store"
        headers["Referrer-Policy"] = "no-referrer"
        headers["X-Content-Type-Options"] = "nosniff"
        headers["X-Frame-Options"] = "DENY"
        headers["Permissions-Policy"] = "camera=(), geolocation=(), microphone=(self)"
        headers["Content-Security-Policy"] = (
            "default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; "
            "form-action 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; "
            "img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self' data: blob:; "
            "worker-src 'self' blob:; connect-src 'self' blob:"
        )
        if self.origins and self.client()[1]:
            headers["Strict-Transport-Security"] = "max-age=31536000"
        return response
