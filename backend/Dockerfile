# syntax=docker/dockerfile:1
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HF_HOME=/home/app/.cache/huggingface

WORKDIR /srv

COPY requirements.txt .
# large wheels (Whisper, PyMuPDF): generous timeout, and a build cache so a retry resumes
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install --default-timeout=300 --retries 10 -r requirements.txt

RUN useradd --create-home app
COPY --chown=app:app alembic.ini .
COPY --chown=app:app app ./app
USER app

EXPOSE 8000
# one worker: each worker would load its own copy of the Whisper model
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers", "--forwarded-allow-ips", "*"]
