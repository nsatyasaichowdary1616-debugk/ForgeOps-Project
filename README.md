# FORGEOPS — Enterprise Agentic AI Operations Platform

**Tagline:** *Intelligence That Moves Operations Forward.*

## Architecture
- **Backend (`backend/`):** FastAPI, Pydantic, SQLAlchemy 2.0, PostgreSQL 16 + `pgvector` (SQLite compatible in local dev/testing), JWT + RBAC (`admin`, `approver`, `operator`, `viewer`), LangGraph stateful orchestration with durable checkpoints and HITL `interrupt()` gates, RAG pipeline (PDF/TXT/MD + OpenAI/local fallback embeddings), and 6 allowlisted operational tools.
- **Frontend (`frontend/`):** React 18, TypeScript, Vite, Tailwind CSS, Lucide Icons, Recharts, React Router.

## Quick Start (Local Development)

### 1. Environment Configuration
```powershell
cd forgeops
Copy-Item .env.example .env
```
For local SQLite development without Docker, set `DATABASE_URL=sqlite:///./forgeops_dev.db` in `.env` and replace `JWT_SECRET_KEY`.

### 2. Run Backend
```powershell
cd forgeops/backend
uvicorn app.main:app --reload --port 8000
```

### 3. Run Frontend
```powershell
cd forgeops/frontend
npm install
npm run dev
```
Open `http://127.0.0.1:5173`. Sign in with `BOOTSTRAP_ADMIN_EMAIL` / `BOOTSTRAP_ADMIN_PASSWORD` from `.env`, then optionally seed demo data in **Settings**.

## Verification
- Backend: `cd forgeops/backend && pytest -v`
- Frontend: `cd forgeops/frontend && npm test && npm run build`

## Production Deployment (Docker & AWS EC2)
See [DEPLOYMENT_EC2.md](./docs/DEPLOYMENT_EC2.md) and [docker-compose.yml](./docker-compose.yml).
