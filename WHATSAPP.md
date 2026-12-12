# Messaging integration status

The project has no active WhatsApp connection. The Meta WhatsApp Cloud API has not been implemented. No provider credentials are needed.

Run `python main.py` for the interactive terminal application. Run `python whatsapp_bot.py` only if you want to inspect the local status page. The [Docker image](DEPLOYMENT.md) serves the Satyastra verification app separately.

| Path | Response |
| --- | --- |
| `GET /` | Project information and messaging status |
| `GET /health` | HTTP 200 with `status` set to `ok` and `webhook_ready` set to `false` |

## Reusable components

- [Inbox](whatsapp_bot.py) accepts a normalized, already authenticated job in Python. It handles commands, per-sender language and mode, duplicate detection and rate limits. No HTTP route accepts jobs.
- [Job and Worker](bot_worker.py) use an opaque message ID, sender identifier, text and optional attachment bytes with a MIME type. A caller must supply a result callback. The queue is bounded and in memory. No default sender exists.
- [Verification service](verification_service.py) validates local attachments, extracts text, screens for scams and optionally checks claims. File data is removed after extraction. The service accepts up to 10 MiB per attachment.
- [Formatter](whatsapp_formatter.py) prepares English or Hindi summaries with verified citations. It does not send them.

## Configuration

The optional worker settings are in [.env.example](.env.example). The terminal application has separate settings. External fact-checking in the worker is disabled by default. It can send redacted text to Gemini and queries to Tavily when enabled. Redaction is best effort.

Preferences are in memory by default. If a caller enables SQLite preferences with `BOT_SESSION_DB`, set a dedicated random `BOT_SESSION_SECRET` to derive pseudonymous keys. Changing that key makes previous preferences inaccessible. No chat transcripts are saved by the worker.

## Offline tests

```bash
python -m unittest discover -s tests -p test_whatsapp_bot.py -v
```

The suite uses local attachment samples, mock evidence providers and in-process callbacks. It does not require a public endpoint or a messaging account.
