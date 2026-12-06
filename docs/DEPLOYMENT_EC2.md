# ForgeOps — AWS EC2 Production Deployment Guide

## 1. Provision EC2 Instance
- **AMI:** Ubuntu 24.04 LTS (`t3.medium` or larger)
- **Security Group:** Allow inbound `22` (SSH from your IP), `80` (HTTP), and `443` (HTTPS). Keep `5432` and `6379` closed to public internet.

## 2. Install Docker & Docker Compose on EC2
```bash
sudo apt-get update && sudo apt-get install -y docker.io docker-compose-v2 git
sudo usermod -aG docker $USER
```

## 3. Configure Environment Secrets
```bash
sudo mkdir -p /opt/forgeops && sudo chown $USER:$USER /opt/forgeops
git clone <your-repo-url> /opt/forgeops
cd /opt/forgeops
cp .env.example .env
```
Edit `.env` with production values:
- Generate strong `JWT_SECRET_KEY` (`python3 -c "import secrets; print(secrets.token_urlsafe(48))"`).
- Set strong `POSTGRES_PASSWORD`.
- Set `APP_ENV=production`, `DEBUG=false`, and your `CORS_ORIGINS=https://your-domain.com`.
- Set `OPENAI_API_KEY` for live LLM & `text-embedding-3-small` embeddings.

## 4. Launch Stack
```bash
docker compose up -d --build
docker compose ps
```
Verify:
- Backend health: `curl http://localhost:8000/api/v1/health/ready`
- Frontend UI: `http://<EC2_PUBLIC_IP>:3000` (place behind Nginx/Caddy/ALB with TLS in production).
