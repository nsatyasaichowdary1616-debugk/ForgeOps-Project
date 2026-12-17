"""Automated tests for database backup, checksum tamper detection, retention, and restore."""

from pathlib import Path
import sqlite3
import subprocess
import time

from alembic import command
from alembic.config import Config
import pytest
from sqlalchemy.orm import sessionmaker

from app.core.database import build_engine
from app.core.security import UserRole
from app.models.audit import AuditLog
from app.models.request import OperationalRequest
from app.models.user import User
from app.schemas.request import RequestCreate
from app.services import auth_service, request_service
from scripts.backup_db import (
    backup_database,
    mask_database_url,
    normalize_libpq_url,
    verify_backup,
)
from scripts.restore_db import restore_database


def test_mask_and_normalize_database_urls():
    """Passwords are redacted in metadata/logs while libpq URL normalization strips +psycopg2."""
    raw = "postgresql+psycopg2://forgeops:SuperSecretPass!@db.internal:5432/forgeops"
    masked = mask_database_url(raw)
    assert "SuperSecretPass!" not in masked
    assert masked == "postgresql+psycopg2://forgeops:***@db.internal:5432/forgeops"
    assert (
        normalize_libpq_url(raw)
        == "postgresql://forgeops:SuperSecretPass!@db.internal:5432/forgeops"
    )


def test_sqlite_backup_verify_tamper_guard_and_isolated_restore(tmp_path: Path):
    """End-to-end backup, tamper check, confirmation guard, restore, and row/FK verification."""
    src_db = tmp_path / "source_forgeops.db"
    src_url = f"sqlite:///{src_db.as_posix()}"

    backend_dir = Path(__file__).resolve().parents[1]
    cfg = Config(str(backend_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    cfg.set_main_option("sqlalchemy.url", src_url)
    command.upgrade(cfg, "head")

    engine = build_engine(src_url)
    Session = sessionmaker(autocommit=False, autoflush=False, bind=engine, expire_on_commit=False)
    with Session() as db:
        admin = auth_service.create_user(
            db,
            email="backup-admin@forgeops.io",
            full_name="Backup Admin",
            password="StrongPassword1!",
            role=UserRole.ADMIN,
        )
        req, _ = request_service.create_request(
            db,
            payload=RequestCreate(
                title="Backup verification test request",
                description="Ensure request, user FK, and audit logs survive backup and restore.",
                target_service="payments-api",
            ),
            current_user=admin,
        )
        expected_req_id = req.id
    engine.dispose()

    backup_dir = tmp_path / "backups"
    result = backup_database(database_url=src_url, output_dir=backup_dir, retention_count=3)
    artifact = Path(str(result["path"]))
    assert artifact.exists()
    assert Path(f"{artifact}.sha256").exists()
    assert Path(f"{artifact}.meta.json").exists()

    verified = verify_backup(artifact)
    assert verified["status"] == "sqlite_integrity_ok"

    # Destructive restore refused without explicit confirm_restore=True
    restored_db = tmp_path / "restored_target.db"
    restored_url = f"sqlite:///{restored_db.as_posix()}"
    with pytest.raises(ValueError, match="Destructive restore blocked"):
        restore_database(
            backup_path=artifact,
            target_database_url=restored_url,
            confirm_restore=False,
        )
    assert not restored_db.exists()

    # Confirmed restore reproduces exact schema, data, FK links, and Alembic version
    restore_res = restore_database(
        backup_path=artifact,
        target_database_url=restored_url,
        confirm_restore=True,
    )
    assert restore_res["restored"] is True

    restored_engine = build_engine(restored_url)
    RestoredSession = sessionmaker(autocommit=False, autoflush=False, bind=restored_engine)
    with RestoredSession() as rdb:
        assert rdb.query(User).count() == 1
        assert rdb.query(OperationalRequest).filter(OperationalRequest.id == expected_req_id).count() == 1
        assert rdb.query(AuditLog).count() >= 2
    restored_engine.dispose()

    conn = sqlite3.connect(str(restored_db))
    alembic_ver = conn.execute("SELECT version_num FROM alembic_version").fetchone()[0]
    conn.close()
    assert alembic_ver == "6484f3a78d9f"

    # Tampered artifact is rejected cleanly before restore
    artifact.write_bytes(artifact.read_bytes() + b"CORRUPTED_BYTES")
    with pytest.raises(ValueError, match="checksum mismatch"):
        restore_database(
            backup_path=artifact,
            target_database_url=restored_url,
            confirm_restore=True,
        )


def test_backup_retention_pruning(tmp_path: Path):
    """Backup retention keeps only N newest backup sets and prunes older artifacts + sidecars."""
    src_db = tmp_path / "ret_source.db"
    conn = sqlite3.connect(str(src_db))
    conn.execute("CREATE TABLE sample (id INTEGER PRIMARY KEY)")
    conn.commit()
    conn.close()

    backup_dir = tmp_path / "ret_backups"
    for idx in range(3):
        backup_database(
            database_url=f"sqlite:///{src_db.as_posix()}",
            output_dir=backup_dir,
            retention_count=2,
        )
        if idx < 2:
            time.sleep(1.05)  # ensure distinct second-resolution filenames & mtimes

    dumps = [p for p in backup_dir.iterdir() if p.suffix == ".sqlite"]
    assert len(dumps) == 2


def test_postgres_backup_and_restore_invocation_with_mocked_cli(tmp_path: Path, monkeypatch):
    """Verify pg_dump and pg_restore flags, checksums, and credential safety on PostgreSQL URLs."""
    calls: list[list[str]] = []

    monkeypatch.setattr("scripts.backup_db.shutil.which", lambda name: f"/usr/bin/{name}")
    monkeypatch.setattr("scripts.restore_db.shutil.which", lambda name: f"/usr/bin/{name}")

    def fake_run(cmd, capture_output=True, text=True, check=False):
        calls.append(list(cmd))
        for part in cmd:
            if part.startswith("--file="):
                out = Path(part.split("=", 1)[1])
                out.write_bytes(b"PGDMP-MOCK-CUSTOM-FORMAT")
        return subprocess.CompletedProcess(cmd, 0, stdout="", stderr="")

    monkeypatch.setattr("scripts.backup_db.subprocess.run", fake_run)
    monkeypatch.setattr("scripts.restore_db.subprocess.run", fake_run)

    pg_url = "postgresql+psycopg2://forgeops:TopSecret99@pg.internal:5432/forgeops"
    backup_dir = tmp_path / "pg_backups"
    res = backup_database(database_url=pg_url, output_dir=backup_dir, retention_count=5)
    assert "TopSecret99" not in res["source_masked"]
    assert "--format=custom" in calls[0]
    assert "postgresql://forgeops:TopSecret99@pg.internal:5432/forgeops" in calls[0]

    dump_path = Path(str(res["path"]))
    restore_res = restore_database(
        backup_path=dump_path,
        target_database_url=pg_url,
        confirm_restore=True,
    )
    assert restore_res["restored"] is True
    assert "TopSecret99" not in restore_res["target_masked"]
    assert "--clean" in calls[1]
    assert "--if-exists" in calls[1]
