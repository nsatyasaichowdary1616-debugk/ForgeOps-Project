# ForgeOps — Cloud Deployment Guide (Vercel + Railway / Render)

Use this guide to publish ForgeOps under a real public application URL (for example `https://forgeops.vercel.app`).

---

## Step 1: Deploy Backend + PostgreSQL (Choose Railway or Render)

### Option A — Railway (Fastest & No Free-Tier Sleep)
1. Sign in at https://railway.app with your GitHub account.
2. Click **New Project -> Deploy from GitHub repo** and select `ForgeOps-Project`.
3. Add a **PostgreSQL** database service (`pgvector` template or Postgres service; run `CREATE EXTENSION IF NOT EXISTS vector;` if needed).
4. Set the **Backend** service Root Directory to `/backend` (uses `backend/Dockerfile` automatically) and configure Variables:
   - `APP_ENV=production`
   - `DEBUG=false`
   - `DATABASE_URL=${{Postgres.DATABASE_URL}}` *(if Railway gives `postgres://...`, replace prefix with `postgresql+psycopg2://...`)*
   - `JWT_SECRET_KEY=<generate a random 32+ character string>`
   - `CORS_ORIGINS=https://forgeops.vercel.app` *(update with your actual Vercel URL once created)*
   - `BOOTSTRAP_ADMIN_EMAIL=admin@forgeops.io`
   - `BOOTSTRAP_ADMIN_PASSWORD=<choose a strong password>`
   - `OPENAI_API_KEY=<your OpenAI API key, optional>`
5. Generate a public domain in Railway Settings -> Networking (for example `https://forgeops-api.up.railway.app`) and verify `https://<your-backend-domain>/api/v1/health/ready`.

### Option B — Render (Blueprint Ready via `render.yaml`)
1. Sign in at https://render.com and click **New -> Blueprint**.
2. Connect `ForgeOps-Project` (Render reads `render.yaml` automatically).
3. Enter `BOOTSTRAP_ADMIN_PASSWORD` (and optional `OPENAI_API_KEY`) when prompted.
4. Once `forgeops-api` is live, copy its `https://forgeops-api.onrender.com` URL.

---

## Step 2: Deploy Frontend on Vercel (`https://forgeops.vercel.app`)
1. Sign in at https://vercel.com with GitHub -> **Add New -> Project** -> import `ForgeOps-Project`.
2. Set Project Name to **`forgeops`** (gives `https://forgeops.vercel.app` if available, or your chosen app name).
3. Configure Build Settings:
   - **Root Directory:** `frontend`
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
4. Add Environment Variable:
   - `VITE_API_BASE_URL = https://<your-backend-domain>/api/v1`
5. Click **Deploy**. (`frontend/vercel.json` handles SPA routing for all 10 modules automatically.)
6. Finally, confirm your backend `CORS_ORIGINS` matches your exact Vercel URL (`https://<your-app-name>.vercel.app`) and redeploy backend if you changed the Vercel subdomain.
