# Deploying HeroBrine on Render's free tier

No card needed. One free Render web service runs the **FastAPI backend and the Discord bot** in a single container. The database is **Supabase** (already migrated). The frontend stays on Vercel.

```
Vercel frontend ──HTTPS──▶ Render: backend ──▶ Supabase Postgres
Discord ◀──websocket── bot (same container, calls http://127.0.0.1)
cron-job.org ──every 10 min──▶ /health   (keeps it awake)
```

The free tier gives 512 MB RAM and 750 hours a month. One service running all month uses about 744, so it fits.
It sleeps after 15 minutes without incoming HTTP traffic, and while it sleeps the bot is offline too. That's why step 3 adds a pinger.

## 1. Create the service

1. Sign up at render.com with GitHub (no card).
2. **New → Blueprint** → pick the `Achyantsh/HeroBrine-AI` repo. Render reads `render.yaml` from the repo root.
3. It asks for these values. Copy them from your `backend/.env` and `discord_bot/.env`:

| Key | Where it comes from |
|---|---|
| `DATABASE_URL` | `backend/.env` (the Supabase session pooler URL) |
| `GEMINI_API_KEY` | `backend/.env` |
| `SUPABASE_URL` | either `.env` (same project) |
| `SUPABASE_SECRET_KEY` | `discord_bot/.env` |
| `HEROBRINE_INTERNAL_API_KEY` | either `.env` (must be the same value) |
| `DISCORD_BOT_TOKEN` | `discord_bot/.env` |
| `ALLOWED_ORIGINS` | `https://<your-app>.vercel.app,http://localhost:3000` |

4. **Apply**. The first build takes several minutes (PDF and Google libraries).
5. When it's live, open `https://herobrine-api.onrender.com/health` (your URL is at the top of the service page). It should show `{"status":"ok"}`.
   In **Logs** you should also see `HeroBrine logged in as ...` from the bot.

## 2. Point the frontend at it

Vercel → project → **Settings → Environment Variables**:
`NEXT_PUBLIC_API_BASE_URL=https://<your-service>.onrender.com` → **Redeploy**.

## 3. Keep it awake

1. Sign up at cron-job.org (free).
2. **Create cronjob**: URL `https://<your-service>.onrender.com/health`, every **10 minutes**.

## 4. Switch over

Test it: sign in on the Vercel app, capture a commitment, and mention the bot in Discord.
Then stop the bot on your PC and the Railway services, so two bots don't answer the same message.

## Updating

Every push to `master` redeploys automatically. New migrations: run `alembic upgrade head` from your PC (the `DATABASE_URL` in `backend/.env` already points at Supabase).

## Limits to know

- **Memory:** the API and the bot together use about 250 MB of the 512 MB. Voice notes are transcribed by Gemini, so they add almost nothing.
- **Restarts:** Render restarts free services now and then. The bot reconnects on start, so it's offline for about a minute.
- **Supabase Free** pauses a project after a week with no database activity; normal use keeps it awake.
