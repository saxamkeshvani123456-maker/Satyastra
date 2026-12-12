# Satyastra with Docker

The image builds React with Node 24, then serves the frontend and the Python API together from Gunicorn. The default Compose configuration publishes port 8000 on loopback only. No domain, public tunnel or hosted account is required.

## First run

1. Install Docker with Compose v2 and use Linux containers. Stop an existing local server on port 8000 before starting Compose.
2. On a fresh clone, copy `.env.production.example` to `.env.production` once. Keep any existing production file. Set `GEMINI_API_KEY` and `TAVILY_API_KEY` there for online checks. Keep both keys out of Git, build arguments and frontend code.
3. From the repository root run the following commands.

```sh
docker compose config --quiet
docker compose up --build -d --wait
curl -fsS http://127.0.0.1:8000/health
```

Open [the local app](http://127.0.0.1:8000). Try VACHAN in Scam-check mode with the scholarship example. Health checks cover Gunicorn and the built UI. Test an online claim separately to confirm provider access. The [GitHub Actions workflow](.github/workflows/container.yml) runs the container and offline tests without API keys or publishing an image.

After a configuration change run `docker compose up -d --force-recreate`. Use `docker compose logs --tail 60` for diagnostics and `docker compose down` to stop. The named volume persists between runs. Avoid sharing unredacted environment dumps or Compose configuration output.

## Server sizing and models

Compose limits the app to 2 CPUs and 6 GiB of memory, with one Gunicorn process, five HTTP threads and one active analysis. These are starting limits. Measure memory, latency and disk use on the target host before opening access. Leave capacity for the OS, container layers, temporary media and model downloads.

| Setting | Default | Purpose |
| --- | --- | --- |
| `WHISPER_MODEL` | `base` | Multilingual speech recognition. Use `tiny` for less memory or `small` for a larger model. |
| `ENABLE_NLI` | `1` | Local multilingual passage comparison. Set to `0` on a smaller server. |
| `NLI_MODEL` | `MoritzLaurer/mDeBERTa-v3-base-mnli-xnli` | Hugging Face model or a trusted local snapshot path. |
| `MAX_CONCURRENT_CHECKS` | `1` | Limits simultaneous analyses in a single process. |
| `CHECK_TIMEOUT_SECONDS` | `210` | Soft deadline for fact-check stages. In-flight downloads or inference can finish later. |
| `CHECKS_PER_MINUTE` | `6` | Sliding request limit per client IP. |
| `TOTAL_CHECKS_PER_MINUTE` | `30` | Sliding request limit across clients in one process. |

The first audio and NLI requests can download model weights. Compose uses a persistent `/models` volume. To warm the disk cache before a demo, run the command below while the service is idle. It downloads the configured models and needs network access. It does not call Gemini or Tavily.

```sh
docker compose run --rm -T satyastra python -c "import os; from audio_input import _speech_model; from evidence_registry import _load_nli; _speech_model(os.environ['WHISPER_MODEL']); _load_nli(os.environ['NLI_MODEL'])"
```

Online checks send submitted text and queries to external providers. The API removes temporary files after extraction. Browser reports can include original content. Supabase writes and detailed public exports are disabled by default.

## When you have a public domain

1. Configure HTTPS on a trusted reverse proxy. Keep the Gunicorn port private. Allow only the intended public hostname at the proxy, preserve its Host header and overwrite incoming X-Forwarded-For and X-Forwarded-Proto with the actual client IP and protocol. This configuration assumes a single trusted hop.
2. Set `PUBLIC_ORIGINS` to the exact HTTPS origin, such as `https://check.example.org`. Use commas for multiple origins. Wildcards and paths are rejected. A blank list allows localhost only. The browser and API must share an origin.
3. Set `TRUSTED_PROXY_CIDRS` to the actual trusted proxy peer address seen by the container, preferably a single /32 or /128. Untrusted forwarded headers are ignored. Never trust an entire public network. Do not expose the backend port directly.
4. Use the hosting service's secret store for the API keys. Leave `STORE_ANALYSIS_SUPABASE=0` unless storage is intended. If enabled, set both Supabase variables on the server. Keep `PUBLIC_FACT_EXPORT=0` for private inputs.
5. Configure a request size limit of 26 MiB and a response timeout that accommodates the longest allowed checks. Restrict outbound access to internal networks and metadata services. Verify the public root, health endpoint, a real Quick Check and each upload type from the browser.

Requests above the configured budget return HTTP 429 with Retry-After. In-memory budgets reset on restart and apply per process. Keep one worker and one replica or add a shared limiter at the gateway. Origin checks do not authenticate users. Use access controls and provider spending limits before allowing untrusted traffic. For further reading see the [Flask security guide](https://flask.palletsprojects.com/en/stable/web-security/) and [OWASP guidance on outbound URL handling](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html).
