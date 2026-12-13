# Satyastra

**Check a forwarded message before you act on it.**

A scholarship notice asks you to pay a registration fee. A friend sends a screenshot of the same notice to warn you. Both messages mention money, but only one is asking you to pay.

Run Satyastra in your browser or terminal on the same computer. It looks for scam tactics in English, Hindi and Hinglish, and uses Gemini and Tavily to check factual claims against published sources. A message can contain a real announcement and still ask you to do something risky, so the app reports both findings separately.

[Open the browser app](#open-the-browser-app) · [Try the terminal demo](#try-the-demo) · [Full setup](#full-setup) · [Read the results](#read-the-results) · [Run the tests](#run-the-tests)

## Run with Docker

The [Docker setup guide](DEPLOYMENT.md) covers the bundled frontend and API, private environment file, model cache, resource limits, rate limits and trusted HTTPS domains. Compose defaults to local access. The following section covers running directly with Python and Node.js.

## Open the browser app

Install the [Python dependencies](#full-setup) and Node.js (tested with Node 24). From the project root, use the same Python environment as the terminal app.

```bash
npm ci --prefix frontend
npm run build --prefix frontend
python web_app.py
```

Open [Satyastra on localhost](http://127.0.0.1:8000/). After the first build, run just `python web_app.py` to start again. Rebuild after frontend changes. For live editing, keep the Python server running and use `npm run dev --prefix frontend` in a second terminal. Vite proxies `/api` to the local Python server.

On Windows, use the launcher from the repository root in two PowerShell terminals. It checks ports before launching, uses the existing `.venv`, and preserves the configured Tesseract path. If a port is occupied, stop the intended server with `Ctrl+C` in its own terminal before relaunching. The launcher never stops processes on your behalf.

```powershell
# Terminal 1
.\Start-Satyastra.ps1 -Component Backend
# Terminal 2
.\Start-Satyastra.ps1 -Component Frontend
```

Open `http://localhost:5173/` for development. Build React and start only the backend to use the bundled app on port 8000.

Choose **Start Verification**, pick a tool and select **Run analysis**. Examples use the same pipeline as your own inputs.

- **Combined** runs both checks. If a provider is unavailable, the report keeps completed findings and identifies the missing assessment.
- **Fact-check** sends extracted text to Gemini and search queries to Tavily. Quick checks up to 3 claims and Deep checks up to 10. Claim extraction considers the first 12,000 characters.
- **Scam-check** uses local rules. SUTRA screens only the address in this mode. A flagged address is never opened by the app.

| Tool | Browser input |
| --- | --- |
| VACHAN | Up to 12,000 characters |
| DRISHTI | JPEG, PNG or WebP up to 10 MB and 16 megapixels. Requires Tesseract. |
| SHRUTI | Record or upload MP3, WAV, M4A, OGG or WebM up to 25 MB and 3 minutes. Whisper downloads its model on first use. |
| GRANTH | Unlocked PDF with selectable text, up to 25 MB and 30 pages |
| SUTRA | A public HTTP or HTTPS article. Some websites block extraction. |

The Flask app binds to loopback for local use. It serves the built React app and accepts same-origin submissions at `POST /api/verify`. Keep it off public tunnels. It accepts two simultaneous checks. **Stop waiting** dismisses a pending response. Work already started on the server may still use API quota.

Files go to the local Python server when you submit, and temporary copies are removed after extraction. **Share report** opens a preview of the summary or full investigation. The default summary includes check settings and aggregate findings. Full exports can include submitted material, extracted text and cited passages. Keep private information out of online checks. The web app does not write to `reports/`. Optional Supabase storage follows the same `STORE_ANALYSIS_SUPABASE` and `PUBLIC_FACT_EXPORT` settings as the CLI. Keep local keys in the root `.env` and Docker secrets in the ignored `.env.production` file.

For an end-to-end test with a running server, install Chromium with `npx playwright install chromium` from the frontend directory and run `node smoke.mjs` there. This exercises all five tools in scam mode, downloads, and mobile layouts. It needs Tesseract and Whisper.

## Try the demo

You can try the text scanner with Python 3.11 and no API keys. Unzip the project, open a terminal in the folder containing `main.py`, and run the following command. The `-S` flag skips installed packages, including the optional online integrations.

```bash
python -S main.py
```

Choose **2** for scam-check only, then **1 · VACHAN** for pasted text. Paste both lines, including `END` on its own line.

```text
Scholarship approved! Pay registration fee.
END
```

The scanner reports **50/100 · High**. It assigns 30 points for the upfront payment request and 20 for linking the fee to a scholarship. The report shows the phrases that triggered each rule.

Choose **2** and **1** again. Try the same request inside a warning.

```text
The police warned: "Pay registration fee for a scholarship."
END
```

This time the direct risk score is **0/100**. The report still lists the scholarship and advance payment as topics of the warning. A score of zero means the active rules found no direct warning signs. The sender and offer still need verification.

## Full setup

Use **Python 3.11** for the full application. The project includes PyTorch and Whisper, so the first installation can take a while. Run these commands from the project folder.

**Windows PowerShell**

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

**macOS or Linux**

```bash
python3.11 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
cp -n .env.example .env
```

Open `.env` and fill in `GEMINI_API_KEY` and `TAVILY_API_KEY` for online fact-checking. You can get keys from [Google AI Studio](https://aistudio.google.com/apikey) and [Tavily](https://app.tavily.com/). The other settings are optional. Keep credentials in your local `.env`.

```bash
python main.py
```

### Choose an analysis

| Menu | What happens | What you need |
| --- | --- | --- |
| **1 · Fact-check only** | Extracts claims, searches for evidence and returns cited verdicts | Gemini and Tavily keys |
| **2 · Scam-check only** | Screens for direct requests, pressure tactics and suspicious links | Local text rules work offline |
| **3 · Combined analysis** | Runs scam screening alongside fact-checking and displays both results | Both keys for the online portion |

For an online demo, select **1**, then **1** again. Enter `The Moon orbits Earth.` followed by `END` on a new line. Choose **q** to check the claim. The response includes the verdict, explanation, confidence and cited sources. Search results can change between runs.

| Online option | Scope |
| --- | --- |
| **q · Quick Check** | Checks up to three claims, prioritizing primary claims, then supporting details, then background. Uses one search per selected claim. |
| **d · Deep Check** | Checks up to ten claims in source order. May run one extra search per claim for missing evidence or newer information. The earlier `y` shortcut also works. |
| **n · Skip** | Skips the online fact-check. In combined mode the scam check still runs. |

### Choose an input

| Input | How to use it |
| --- | --- |
| **1 · VACHAN** (Text) | Paste one or more lines and finish with `END`. |
| **2 · DRISHTI** (Image) | Enter a screenshot or photo path. Install Tesseract OCR and the English language data. Add Hindi data for Devanagari. |
| **3 · GRANTH** (PDF) | Enter the path to a PDF with selectable text. For a scanned page, use an image of the page with DRISHTI. |
| **4 · SUTRA** (URL) | Paste a public article URL. Scam-only mode checks the address locally. Use combined mode to check the article text as well. |
| **5 · SHRUTI** (Audio) | Enter a recording path and choose Hindi, English or automatic detection. PyAV decodes the audio and Whisper transcribes it locally. The first run downloads the base model. |

On Windows, the app checks the standard Tesseract installation folder. For a custom installation, set `TESSERACT_CMD` to the executable path in `.env`. On Debian or Ubuntu, install the OCR packages with `sudo apt install tesseract-ocr tesseract-ocr-hin`.

## Read the results

### Fact checks

Each claim receives a verdict of **Supported**, **Contradicted**, **Mixed** or **Insufficient Evidence**. A missing citation or an unrelated search result leaves a claim unresolved. Open the numbered sources to see what they actually establish.

- **Dates matter.** The report shows when the article was published, when it was checked and whether its details still apply. A past deadline is flagged even if the original announcement was accurate. Missing dates appear as unknown.
- **Copies count once.** The app groups alternate URLs and matching content hashes. It labels the original article separately from external evidence. Different publishers can still rely on the same reporting.
- **Time-sensitive claims** give extra weight to authoritative evidence published within the past 365 days. This is a ranking rule. A newer source still needs to address the claim directly.
- **Processing time** includes input extraction and analysis. The API count covers calls the app makes to Gemini and Tavily, including explicit retries. Page downloads, database requests and internal SDK retries are outside that count.
- **Long articles** are assessed in small groups. If a provider fails partway through, the terminal and saved reports identify the affected claim IDs and keep the completed results. An interrupted claim stays unresolved. For pages with revision metadata, the report shows the last update separately from the original publication date.

### How a second sentence gets checked

Suppose a forward announces a benefit, then says “Users could claim this benefit by registering through a special link.” Searching that sentence on its own could bring back dozens of unrelated offers. The app keeps the sentence, links it to the earlier announcement and includes the organization, benefit and deadline in the search when the document supplies them.

1. **Read the document.** A single Gemini extraction request returns verbatim spans, speakers, names, time phrases, priorities and links to earlier claims. Python checks spans against the input and builds the context. A reference with competing interpretations can stay unresolved. Only the first 12,000 characters are considered for online claim extraction.
2. **Find relevant passages.** Tavily searches run concurrently. Related claims share results in both directions. The app combines search relevance with word and entity overlap, directness, dates, publisher type, independence and passage completeness. A government domain alone cannot settle a claim.
3. **Count evidence once.** Each article gets a run-specific ID such as `E006`. URL aliases, matching content and substantial near-duplicates share an ID. Articles from the same host, sharing substantial wording or pointing to a common government release can form one cluster. These counts are estimates of independence. Cache hits include repeated claims, reused queries and shared articles. The cache ends with the run.
4. **Check the reasoning.** Related claims can be assessed in one Gemini request. Every decisive verdict needs a matching passage, a valid ID and a compatible stance. Python checks the quoted text, subject or action, conflicts and any claimed dependency. An invalid citation gets one correction attempt. Unverified answers stay **Insufficient Evidence**. An inference is labelled separately and requires a previously assessed parent, shared evidence and a reason.
5. **Read the dates.** The original publication date, the event or deadline, each source's publication date and the verification date can differ. A forwarded message often has no publication date. A source may also be missing metadata in the search result. The app leaves these fields unknown. A past offer may have been real when announced.

The [public PIB clarification](https://www.pib.gov.in/PressReleasePage.aspx?PRID=1617305) is a useful example. To try both sentences with your own provider keys, run `python test_apis.py --example`. This makes live calls, prints the Deep Check report and leaves no saved report. The example supplies just the message. The engine has to retrieve the evidence itself. A warning about a link in a rumour cannot establish the technical safety of an address you haven't supplied.

### Scam screening

The scanner looks for requests for OTPs, UPI PINs and passwords, advance fees, guaranteed returns, threats of arrest, suspicious links and other common tactics. It also looks for negation, who is speaking and whether a request appears inside a warning. The report separates direct warning signs from scam categories mentioned in the text.

Each matched rule contributes its weight once, up to 100 points. The bands are **Low** (0–24), **Moderate** (25–49), **High** (50–74) and **Severe** (75–100). The score measures the warning signs found in the input. It is not a percentage chance of fraud.

The scanner can miss new wording, regional spellings or sarcasm. OCR and transcription errors can also change names, numbers and dates. Check those details against the original before relying on a verdict.

## Reports and privacy

The CLI writes a Markdown report for reading and a JSON report for further processing to `reports/`. The terminal shows the detailed results. Default saved summaries omit the original message, matched phrases, claim text, input paths and source URLs. Audio transcription runs without writing a separate transcript by default.

Online fact-checking sends extracted text and evidence to Gemini and search queries to Tavily. Use the local text demo for sensitive messages. The [configuration template](.env.example) lists every setting.

| Setting | Purpose |
| --- | --- |
| `GEMINI_MODEL` | Select a Gemini model available to your account that supports the app's JSON and thinking configuration. |
| `SEARCH_WORKERS` | Concurrent searches, 1–5. The default is 3. |
| `GEMINI_TIMEOUT_SECONDS`, `SEARCH_TIMEOUT_SECONDS` | Per-attempt timeouts for claim extraction or assessment and search. Defaults are 30 and 20 seconds. |
| `GEMINI_RETRIES`, `SEARCH_RETRIES` | Extra attempts for transient errors. Defaults are 2 and 1, capped at 3 and 2. |
| `ENABLE_NLI`, `NLI_MODEL` | Optional local language inference. Disabled by default. |
| `SCAM_AI` | The template uses `0` for local screening. Set `1` with a Gemini key to request context for flagged text. This sends a short, redacted excerpt. The score stays rule-based. |
| `PUBLIC_FACT_EXPORT` | Set `1` to include detailed claims and citations for public inputs. Redaction is best effort. |
| `STORE_ANALYSIS_SUPABASE` | Set `1` to save CLI summaries to an existing Supabase database. Local reports still work if the database is unavailable. |

### Optional passage model

The standard installation runs without Transformers. To try a second opinion on whether each passage agrees with its claim, use the same virtual environment and run the following command.

```bash
python -m pip install "transformers>=4.41,<5" sentencepiece protobuf
```

Set `ENABLE_NLI=1` in `.env`. By default the app loads `MoritzLaurer/mDeBERTa-v3-base-mnli-xnli` on the CPU once per process. The first use may download large weights. The optional model assigns entailment, contradiction, neutral or uncertain to passage and claim pairs. Its agreement cannot prove a publisher is truthful. If it fails to load or run, the report identifies the fallback to Gemini and local citation checks.

To keep CPU use manageable, the local model checks a short excerpt from up to two highly ranked external sources per claim. It reuses identical results within the run. After 15 seconds of local inference, it finishes the current batch and skips new ones. The summary shows partial NLI coverage when this happens. Gemini and the citation checks still receive the full selected passages.

### Optional integrations

**Supabase.** To save reports to an existing database, set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in your private local `.env`. The adapter expects existing `fact_check_reports`, `fact_check_claims` and `fact_check_evidence` tables. It stores scam results inside `report_json.scam_assessment`. The table fields are defined by the inserts in [supabase_store.py](supabase_store.py). The repository does not include a database provisioning script.

**Messaging is disconnected.** The [integration notes](WHATSAPP.md) describe the reusable worker and verification service. Running `python whatsapp_bot.py` serves a read-only status page. No messaging provider is connected. Use `python main.py` for checks.

## Run the tests

After the full setup, run the regression suite from the project folder.

```bash
python -m unittest discover -s tests -v
```

The [tests](tests/) use mocked services and cover dates, duplicated sources, claim selection, scam warnings, URL redirects, private exports and failures during analysis. To check real provider credentials separately, run `python test_apis.py`. That script uses the configured Gemini model. Live checks consume quota.

## Where to start in the code

| Area | Files |
| --- | --- |
| Browser UI and local API | [frontend/src](frontend/src) and [web_app.py](web_app.py) |
| Terminal menu and combined analysis | [main.py](main.py) |
| Input handling | [Text](text_input.py), [images](image_input.py), [PDFs](pdf_input.py), [URLs](url_input.py), [audio](audio_input.py) and [normalization](text_normalizer.py) |
| Claim spans, references, dependencies and queries | [claim_context.py](claim_context.py) |
| Provider calls, retrieval and assessment | [fact_checker.py](fact_checker.py) |
| Dates, article identity, ranking and optional inference | [evidence_context.py](evidence_context.py), [evidence_registry.py](evidence_registry.py) |
| Citation validation and confidence | [verdicts.py](verdicts.py) |
| Scam rules, language and context | [scam_checker.py](scam_checker.py) and the [compatibility wrapper](scam_check.py) |
| Reports, privacy and request counts | [reporting.py](reporting.py), [report_privacy.py](report_privacy.py), [analysis_usage.py](analysis_usage.py) |
| Messaging components | [status page and commands](whatsapp_bot.py), [worker](bot_worker.py), [verification service](verification_service.py), [reply formatting](whatsapp_formatter.py) |
| Optional database | [supabase_store.py](supabase_store.py) |
