# Deploying HeroBrine on a Google Cloud free-tier VM

> No card, or can't make the ₹1,000 prepayment Google Cloud asks for in India? Use [RENDER.md](RENDER.md) instead: free, no card.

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

The free tier includes one **e2-micro** VM per billing account, as long as you keep to the settings below.

1. Set up billing: console.cloud.google.com → **Billing** → create a billing account. In India, **UPI** works as the payment method. Nothing is charged while you stay in the free tier and your credits.
2. Claim your Google AI Pro credits ($10 a month): activate your Google Developer Program profile with the account that has the subscription, then claim the credits in Google AI Studio and link them to this billing account.
3. **Compute Engine → VM instances → Create instance**
   - Region: **us-central1**, **us-west1** or **us-east1** (other regions aren't free)
   - Machine type: **e2-micro**
   - Boot disk: **Ubuntu 24.04 LTS**, **Standard persistent disk**, 30 GB (the default "Balanced" disk isn't free)
   - Firewall: tick **Allow HTTP traffic** and **Allow HTTPS traffic**
4. Note the **External IP**. It stays the same while the VM runs. If you ever stop the VM, it can change. To prevent that, reserve it under **VPC network → IP addresses → Reserve** (the credits cover it).

## 3. Add swap

The e2-micro has 1 GB of RAM, which is tight for the backend and the bot together. Swap gives it headroom when a large PDF comes in.
Open the VM with the **SSH** button in the console, then run:

```bash
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
free -h    # Swap should show 2.0Gi
```

Ports 80 and 443 were opened by the two firewall checkboxes in step 2. Google's Ubuntu image has no extra firewall to change.

## 4. Install Docker and get the code

In the VM's SSH window:

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER && exit   # close the window and click SSH again so the group applies
git clone https://github.com/Achyantsh/HeroBrine-AI.git && cd HeroBrine-AI
```


## 5. Add the secrets

Your env files are git-ignored, so they don't come with the clone. Upload them from your PC with the SSH window's **Upload file** button (top right). It saves to your home folder, so upload `backend\.env` and move it, then do the same for `discord_bot\.env`:

```bash
mv ~/.env ~/HeroBrine-AI/backend/.env          # after uploading backend\.env
mv ~/.env ~/HeroBrine-AI/discord_bot/.env      # after uploading discord_bot\.env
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

The first build takes several minutes on an e2-micro (PDF and Google libraries).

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
- Free tier limits: one e2-micro, 30 GB standard disk, 1 GB of outbound traffic a month (to most places). Usage beyond that is taken from your monthly credits first. Check **Billing → Reports** after the first week.
- If the backend restarts when processing voice notes (`docker compose logs backend` shows it being killed), switch the machine type to **e2-small** (2 GB, about $12 a month, mostly covered by the credits).
