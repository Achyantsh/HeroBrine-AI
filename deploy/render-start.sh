#!/bin/bash
# Runs the API and the bot in one container. If either one exits, the
# container exits too, so Render restarts both instead of leaving half running.
PORT="${PORT:-8000}"

(cd /srv/backend && WORKER_ENABLED=true exec uvicorn app.main:app --host 0.0.0.0 --port "$PORT" \
  --proxy-headers --forwarded-allow-ips '*') &

(cd /srv/bot && HEROBRINE_API_BASE_URL="http://127.0.0.1:$PORT" exec python bot.py) &

wait -n
exit $?
