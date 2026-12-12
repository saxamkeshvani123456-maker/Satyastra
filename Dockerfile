FROM node:24-bookworm-slim AS frontend
WORKDIR /ui
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM python:3.11-slim-bookworm
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PORT=8000 \
    HOME=/home/app XDG_CACHE_HOME=/models HF_HOME=/models/huggingface \
    OMP_NUM_THREADS=2 MKL_NUM_THREADS=2 OPENBLAS_NUM_THREADS=1 \
    TOKENIZERS_PARALLELISM=false HF_HUB_DISABLE_TELEMETRY=1 \
    WHISPER_MODEL=base ENABLE_NLI=1 MAX_CONCURRENT_CHECKS=1 \
    CHECKS_PER_MINUTE=6 TOTAL_CHECKS_PER_MINUTE=30 CHECK_TIMEOUT_SECONDS=210 \
    SCAM_AI=0 STORE_ANALYSIS_SUPABASE=0 PUBLIC_FACT_EXPORT=0
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates tesseract-ocr tesseract-ocr-eng tesseract-ocr-hin libgomp1 \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --create-home --uid 10001 app && install -d -o app -g app /models
COPY requirements.txt requirements-production.txt ./
RUN pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu "torch>=2.6,<3" \
    && pip install --no-cache-dir -r requirements-production.txt && pip check
COPY *.py ./
COPY --from=frontend /ui/dist ./frontend/dist
USER app
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
    CMD python -c "import os,urllib.request;urllib.request.urlopen('http://127.0.0.1:'+os.environ['PORT']+'/health',timeout=3)"
CMD ["gunicorn", "--config", "gunicorn.conf.py", "web_app:app"]
