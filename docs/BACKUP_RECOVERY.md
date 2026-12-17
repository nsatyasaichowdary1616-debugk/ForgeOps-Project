# ForgeOps — Database Backup, Verification & Recovery Guide

Never run destructive restore operations against live production without explicit maintenance-window approval and a verified pre-restore snapshot.

---

## 1. Automated Cross-Platform Backup Script

ForgeOps provides automated backup and checksum verification scripts under `backend/scripts/`:

- **Backup & verify:** `backend/scripts/backup_db.py`
  - Normalizes `postgresql+psycopg2://` / `postgres://` URLs cleanly for `pg_dump`.
  - Uses `pg_dump --format=custom --compress=9 --no-owner --no-acl` for PostgreSQL or hot `sqlite3.Connection.backup()` for SQLite.
  - Writes `.sha256` checksum and `.meta.json` audit sidecars (with credentials redacted).
  - Enforces automatic backup retention (`--retention 7` by default).

### Example Usage
```bash
# Back up configured DATABASE_URL into ./backups (retaining last 7)
python backend/scripts/backup_db.py --output-dir ./backups --retention 7

# Back up a specific PostgreSQL database (Railway / EC2 / Docker)
python backend/scripts/backup_db.py --database-url "$DATABASE_URL" --output-dir ./backups
```

---

## 2. Docker Compose PostgreSQL Backup & Restore

### Backup running Docker `postgres` container
```bash
mkdir -p backups
docker compose exec -T postgres pg_dump \
  -U "${POSTGRES_USER:-forgeops}" \
  -d "${POSTGRES_DB:-forgeops}" \
  --format=custom --compress=9 --no-owner --no-acl \
  > "backups/forgeops_pg_$(date -u +%Y%m%dT%H%M%SZ).dump"
```

### Restore into Docker `postgres` (after ensuring `pgvector` extension exists)
```bash
docker compose exec -T postgres psql -U "${POSTGRES_USER:-forgeops}" -d "${POSTGRES_DB:-forgeops}" \
  -c "CREATE EXTENSION IF NOT EXISTS vector;"

docker compose exec -T postgres pg_restore \
  -U "${POSTGRES_USER:-forgeops}" \
  -d "${POSTGRES_DB:-forgeops}" \
  --clean --if-exists --no-owner --no-acl \
  < backups/forgeops_pg_<TIMESTAMP>.dump
```

---

## 3. Railway Managed PostgreSQL Backup Instructions

1. Open the Railway dashboard (`forgeops-backend` -> `pgvector` -> **Backups**) and enable daily scheduled volume backups.
2. For an on-demand logical snapshot using Railway's `DATABASE_PUBLIC_URL`:
   ```bash
   python backend/scripts/backup_db.py --database-url "$DATABASE_PUBLIC_URL" --output-dir ./backups
   ```
3. Verify the backup checksum before archiving offsite:
   ```bash
   sha256sum -c backups/forgeops_pg_<TIMESTAMP>.dump.sha256
   ```

---

## 4. Safe Restore Procedure (Isolated Staging Test First)

1. Always verify the backup artifact checksum first and test restoration into an **isolated staging/scratch database** before touching production.
2. Run the verified restore tool (requires explicit `--confirm-restore`):
   ```bash
   python backend/scripts/restore_db.py \
     --backup-file ./backups/forgeops_pg_<TIMESTAMP>.dump \
     --target-database-url "$STAGING_DATABASE_URL" \
     --confirm-restore
   ```
3. Post-restore verification checklist:
   - Run `alembic current` to confirm revision (`6484f3a78d9f`).
   - Query `GET /api/v1/health/ready` and confirm `"database": "connected"` and `"pgvector_active": true`.
   - Spot-check row counts in `users`, `operational_requests`, `workflow_runs`, `approval_requests`, `knowledge_documents`, `document_chunks`, and `audit_logs`.

---

## 5. Legacy Local SQLite Alembic Alignment Note

If an existing local `backend/forgeops_dev.db` was originally created via `Base.metadata.create_all()` before Alembic was introduced (`alembic_version` absent), stamp its current matching schema revision before running future migrations:
```bash
cd backend
alembic stamp 6484f3a78d9f
alembic current
```
