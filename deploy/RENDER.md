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
| `FRONTEND_URL` | `https://<your-app>.vercel.app` (no slash at the end) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | step 5 (optional) |
| `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET` | step 6 (optional) |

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

## 5. Google Calendar (optional, no billing needed)

1. console.cloud.google.com → create a project → **APIs & Services → Library** → enable **Google Calendar API**.
2. **OAuth consent screen** → External → fill in the app name and emails → add the scope `.../auth/calendar.events`.
3. **Publish app** to "In production". While it is in "Testing", Google ends every connection after 7 days. Unverified apps show a warning screen; choose *Advanced → continue*.
4. **Credentials → Create credentials → OAuth client ID → Web application**. Authorized redirect URI: `https://<your-app>.vercel.app/integrations/callback`
5. Put the client ID and secret in Render.

## 6. Slack (optional)

1. api.slack.com/apps → **Create New App → From scratch** → pick your workspace. Keep it internal: apps distributed outside the Marketplace get very low read limits.
2. **OAuth & Permissions → Redirect URLs**: `https://<your-app>.vercel.app/integrations/callback`
3. **User Token Scopes** (not bot scopes): `channels:read`, `channels:history`, `groups:read`, `groups:history`, `im:read`, `im:history`, `users:read`
4. Put the client ID and secret from **Basic Information** in Render.

Messages from the conversations a user picks, and meeting transcripts they add, are sent to Gemini.

## Notifications

`deploy/render-start.sh` turns on the worker: reminders, daily summaries, calendar sync and Slack scans run while the service is awake, so step 3 matters. Discord messages reach users who linked Discord and share a server with the bot.

## Updating

Every push to `master` redeploys automatically. New migrations: run `alembic upgrade head` from your PC (the `DATABASE_URL` in `backend/.env` already points at Supabase).

## Limits to know

- **Memory:** the API and the bot together use about 250 MB of the 512 MB. Voice notes are transcribed by Gemini, so they add almost nothing.
- **Restarts:** Render restarts free services now and then. The bot reconnects on start, so it's offline for about a minute.
- **Supabase Free** pauses a project after a week with no database activity; normal use keeps it awake.
