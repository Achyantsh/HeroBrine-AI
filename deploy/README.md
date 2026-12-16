# Deploying HeroBrine on an Oracle Cloud Always Free VM

One VM runs three containers: **Caddy** (free HTTPS), the **FastAPI backend** and the **Discord bot**.
The database is your existing **Supabase** project's Postgres. The frontend stays on Vercel.

```
Vercel frontend ──HTTPS──▶ Caddy ──▶ backend ──▶ Supabase Postgres
Discord ◀──websocket── bot ──http://backend:8000 (private network)──┘
```

## 1. Move the database to Supabase

The backend reads `public.profiles` through `DATABASE_URL`, so the `commitments` table must live in the Supabase database too.

1. Supabase dashboard → **Connect** → copy the **Session pooler** connection string (works over IPv4).
2. In `backend/.env`, set it, with the driver the code expects:
   `DATABASE_URL=postgresql+psycopg://postgres.<project-ref>:<password>@<pooler-host>:5432/postgres`
3. From your PC, create the tables once:

   ```powershell
   cd backend; .\.venv\Scripts\Activate.ps1; alembic upgrade head
   ```

## 2. Create the VM

1. Sign up at cloud.oracle.com (a card is needed to verify; Always Free resources are not charged).
2. **Compute → Instances → Create instance**
   - Image: **Ubuntu 24.04**
   - Shape: **Ampere (VM.Standard.A1.Flex)**, 2 OCPU / 12 GB RAM (the free allowance is 4 OCPU / 24 GB in total)
   - Add your SSH public key, keep "Assign a public IPv4 address" on.
   - If it says "Out of capacity", try another availability domain or try again later.
3. Note the **public IP**.

## 3. Open ports 80 and 443

Both of these are needed; missing the second one is the usual reason HTTPS never comes up.

1. **Oracle firewall:** Instance → Subnet → Default Security List → **Add Ingress Rules**:
   source `0.0.0.0/0`, TCP, destination ports `80,443`.
2. **Ubuntu firewall** (on the VM):

   ```bash
   sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
   sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
   sudo netfilter-persistent save
   ```

## 4. Install Docker and get the code

```bash
ssh ubuntu@<public-ip>
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker ubuntu && exit   # log out and back in so the group applies
git clone https://github.com/<you>/HeroBrine-AI.git && cd HeroBrine-AI
```

(For a private repo, use a GitHub deploy key or `gh auth login`.)

## 5. Add the secrets

Copy your env files from your PC (they are git-ignored, so they don't come with the clone):

```powershell
scp backend\.env ubuntu@<public-ip>:~/HeroBrine-AI/backend/.env
scp discord_bot\.env ubuntu@<public-ip>:~/HeroBrine-AI/discord_bot/.env
```

Then on the VM, check these values:

| File | Key | Value |
|---|---|---|
| `backend/.env` | `DATABASE_URL` | the Supabase URL from step 1 |
| `backend/.env` | `ALLOWED_ORIGINS` | `https://<your-app>.vercel.app,http://localhost:3000` |
| `backend/.env` | `GEMINI_API_KEY`, `SUPABASE_URL`, `HEROBRINE_INTERNAL_API_KEY` | as now |
| `discord_bot/.env` | `HEROBRINE_INTERNAL_API_KEY` | same value as the backend's |
| `discord_bot/.env` | `HEROBRINE_API_BASE_URL` | anything; Compose overrides it with `http://backend:8000` |

Create `deploy/.env` with the API's hostname. Without a domain of your own, sslip.io gives one for free:

```bash
echo "API_DOMAIN=api.$(curl -s ifconfig.me | tr . -).sslip.io" > deploy/.env
cat deploy/.env
```

## 6. Start it

```bash
cd deploy
docker compose up -d --build
docker compose logs -f        # Ctrl+C to stop following
curl https://$(grep API_DOMAIN .env | cut -d= -f2)/health    # {"status":"ok"}
```

The first build takes several minutes (Whisper and PDF libraries). The first voice upload downloads the Whisper model once.

## 7. Point the frontend at it

Vercel → project → **Settings → Environment Variables**:
`NEXT_PUBLIC_API_BASE_URL=https://<API_DOMAIN>` → **Redeploy**.

Then test: sign in on the Vercel app, capture a commitment, and mention the bot in Discord.
Only shut down the Railway services after all of that works.

## Updating

```bash
cd ~/HeroBrine-AI && git pull && cd deploy && docker compose up -d --build
```

New migrations: run `alembic upgrade head` (step 1) before or after, as the migration requires.

## Notes

- Containers restart on crash and after a VM reboot (`restart: unless-stopped`).
- Supabase Free pauses a project after a week with no database activity; normal use keeps it awake.
- Oracle may reclaim Always Free instances it considers idle; real traffic and the bot's connection count as use.
