# Render free tier: one container runs the API and the Discord bot together.
# Build from the repo root (render.yaml sets dockerContext: .).
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /srv

COPY backend/requirements.txt backend-requirements.txt
COPY discord_bot/requirements.txt bot-requirements.txt
RUN pip install --default-timeout=300 --retries 10 \
    -r backend-requirements.txt -r bot-requirements.txt

RUN useradd --create-home app
COPY --chown=app:app backend/alembic.ini backend/alembic.ini
COPY --chown=app:app backend/app backend/app
COPY --chown=app:app discord_bot bot
COPY --chown=app:app deploy/render-start.sh start.sh
# a Windows checkout gives the script CRLF endings, which bash can't run
RUN sed -i 's/\r$//' start.sh
USER app

CMD ["bash", "start.sh"]
