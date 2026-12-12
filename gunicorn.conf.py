"""One process shares the model cache, request budgets and inference slots."""
import os

port = int(os.environ.get("PORT", "8000"))
if not 1 <= port <= 65535:
    raise ValueError("Invalid PORT")
bind = f"0.0.0.0:{port}"
workers = 1
worker_class = "gthread"
threads = 5
timeout = 300
graceful_timeout = 240
keepalive = 5
# Only web_security.py may interpret forwarded headers from an approved peer.
forwarded_allow_ips = ""
secure_scheme_headers = {}
limit_request_line = 4096
limit_request_fields = 60
limit_request_field_size = 8190
