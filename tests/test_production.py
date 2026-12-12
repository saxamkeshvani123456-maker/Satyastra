"""Local production-policy checks. No external API calls or credential reads."""

import os
from pathlib import Path
import socket
import unittest
from unittest.mock import patch

from flask import Flask
import requests

from url_input import PublicAdapter, validate_url
from web_security import WebPolicy, RequestBudget, public_origins


def policy_client(**overrides):
    config = {"PUBLIC_ORIGINS": "https://check.example", "CHECKS_PER_MINUTE": "2",
              "TOTAL_CHECKS_PER_MINUTE": "3", "TRUSTED_PROXY_CIDRS": ""}
    with patch.dict(os.environ, {**config, **overrides}):
        policy = WebPolicy()
    app = Flask(__name__)
    app.before_request(policy.admit)
    app.after_request(policy.protect)
    app.add_url_rule("/api/verify", "verify", lambda: {"ok": True}, methods=["POST"])
    app.add_url_rule("/health", "health", lambda: {"status": "ok"})
    return app.test_client()


def post(client, url="https://check.example", peer="192.0.2.7", **extra):
    headers = {"Origin": url, "X-Satyastra": "1", **extra}
    return client.post("/api/verify", base_url=url, headers=headers, environ_overrides={"REMOTE_ADDR": peer})


class ProductionTests(unittest.TestCase):
    def test_bad_origins(self):
        for value in ["*", "https://*.example", "http://check.example", "https://a:b@check.example",
                      "https://check.example/a", "https://check.example?admin", "https://127.0.0.1"]:
            with self.subTest(value=value), self.assertRaises(ValueError):
                public_origins(value)

    def test_trusted_origin(self):
        client = policy_client()
        response = post(client)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["Cache-Control"], "no-store")
        self.assertIn("frame-ancestors 'none'", response.headers["Content-Security-Policy"])
        self.assertIn("Strict-Transport-Security", response.headers)
        for base in ["https://check.example.evil.test", "http://check.example", "https://check.example:8001"]:
            self.assertEqual(post(client, base).status_code, 403)
        self.assertEqual(post(client, Origin="https://different.example").status_code, 403)
        self.assertEqual(post(client, **{"Sec-Fetch-Site": "cross-site"}).status_code, 403)
        self.assertEqual(client.post("/api/verify", base_url="https://check.example",
                                     headers={"X-Satyastra": "1"}).status_code, 403)
        self.assertEqual(client.get("/health").status_code, 200)

    def test_default_local_only(self):
        client = policy_client(PUBLIC_ORIGINS="")
        self.assertEqual(post(client).status_code, 403)
        self.assertEqual(post(client, "http://localhost:8000").status_code, 200)

    def test_proxy_must_be_explicit(self):
        client = policy_client(TRUSTED_PROXY_CIDRS="192.0.2.7/32")
        headers = {"Origin": "https://check.example", "X-Forwarded-Proto": "https",
                   "X-Forwarded-For": "203.0.113.9"}
        self.assertEqual(post(client, "http://check.example", peer="192.0.2.8", **headers).status_code, 403)
        self.assertEqual(post(client, "http://check.example", **headers).status_code, 200)
        with self.assertRaises(ValueError):
            policy_client(TRUSTED_PROXY_CIDRS="0.0.0.0/0")

    def test_quota_and_retry(self):
        client = policy_client()
        self.assertEqual(post(client).status_code, 200)
        self.assertEqual(post(client).status_code, 200)
        limited = post(client, **{"X-Forwarded-For": "192.0.2.100"})
        self.assertEqual(limited.status_code, 429)
        self.assertGreater(int(limited.headers["Retry-After"]), 0)
        self.assertEqual(post(client, peer="192.0.2.9").status_code, 200)
        self.assertEqual(post(client, peer="192.0.2.10").status_code, 429)

    def test_expiry(self):
        budget = RequestBudget(1, 2)
        with patch("web_security.monotonic", side_effect=[10, 30, 70]):
            self.assertEqual(budget.retry_after("user"), 0)
            self.assertEqual(budget.retry_after("user"), 40)
            self.assertEqual(budget.retry_after("other"), 0)
        self.assertNotIn("user", budget.counts)

    @patch("url_input.socket.getaddrinfo")
    def test_pinned_destination_and_host(self, resolve):
        public = (socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.216.34", 443))
        resolve.return_value = [public]
        req = requests.Request("GET", "https://example.org/news").prepare()
        host, options = PublicAdapter().build_connection_pool_key_attributes(req, True)
        self.assertEqual(host["host"], "93.184.216.34")
        self.assertEqual(req.headers["Host"], "example.org")
        self.assertEqual(options["assert_hostname"], "example.org")
        self.assertEqual(options["server_hostname"], "example.org")
        resolve.return_value = [public, (socket.AF_INET, socket.SOCK_STREAM, 6, "", ("127.0.0.1", 443))]
        self.assertFalse(validate_url(req.url))
        with self.assertRaises(ValueError):
            PublicAdapter().build_connection_pool_key_attributes(req, True)

    def test_web_health(self):
        from web_app import app
        with patch("web_app.DIST", Path(__file__).parent):
            self.assertEqual(app.test_client().get("/health").status_code, 503)
