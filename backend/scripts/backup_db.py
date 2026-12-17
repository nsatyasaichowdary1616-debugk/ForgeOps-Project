"""Automated database backup and integrity verification utility for ForgeOps."""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import shutil
import sqlite3
import subprocess
import sys
from urllib.parse import urlsplit, urlunsplit

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))


def normalize_libpq_url(database_url: str) -> str:
    """Convert SQLAlchemy/Heroku Postgres URLs to standard libpq postgresql:// format."""
    cleaned = database_url.strip()
    if cleaned.startswith("postgresql+psycopg2://"):
        return "postgresql://" + cleaned[len("postgresql+psycopg2://") :]
    if cleaned.startswith("postgres://"):
        return "postgresql://" + cleaned[len("postgres://") :]
    return cleaned


def mask_database_url(database_url: str) -> str:
    """Redact credentials before printing or writing database URLs to metadata."""
    parts = urlsplit(database_url.strip())
    if not parts.netloc or "@" not in parts.netloc:
        return database_url
    userinfo, hostinfo = parts.netloc.rsplit("@", 1)
    user = userinfo.split(":", 1)[0]
    masked_netloc = f"{user}:***@{hostinfo}" if user else f"***@{hostinfo}"
    return urlunsplit((parts.scheme, masked_netloc, parts.path, parts.query, parts.fragment))


def compute_sha256(file_path: Path) -> str:
    """Return lowercase hex SHA-256 digest of a file."""
    digest = hashlib.sha256()
    with file_path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _resolve_sqlite_path(database_url: str) -> Path:
    if not database_url.startswith("sqlite:///"):
        raise ValueError("Expected sqlite:/// file path URL for SQLite backup.")
    raw_path = database_url[len("sqlite:///") :]
    if raw_path == ":memory:":
        raise ValueError("Cannot create file backup from an in-memory SQLite database.")
    path = Path(raw_path)
    if not path.is_absolute():
        path = (BACKEND_DIR / path).resolve()
    return path


def _prune_old_backups(output_dir: Path, *, retention_count: int) -> list[str]:
    if retention_count <= 0:
        return []
    artifacts = sorted(
        [
            p
            for p in output_dir.iterdir()
            if p.is_file() and (p.name.endswith(".dump") or p.name.endswith(".sqlite"))
        ],
        key=lambda p: p.stat().st_mtime,
        reverse=True,
    )
    removed: list[str] = []
    for stale in artifacts[retention_count:]:
        for sidecar in (
            stale,
            Path(f"{stale}.sha256"),
            Path(f"{stale}.meta.json"),
        ):
            if sidecar.exists():
                sidecar.unlink()
        removed.append(stale.name)
    return removed


def backup_database(
    *,
    database_url: str,
    output_dir: Path,
    retention_count: int = 7,
) -> dict[str, object]:
    """Create a verified PostgreSQL (.dump) or SQLite (.sqlite) backup with SHA-256 sidecar."""
    output_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    masked_url = mask_database_url(database_url)

    if database_url.startswith(("postgres://", "postgresql://", "postgresql+psycopg2://")):
        pg_dump = shutil.which("pg_dump")
        if not pg_dump:
            raise RuntimeError(
                "pg_dump binary not found on PATH. Install PostgreSQL client tools or run inside the postgres container."
            )
        libpq_url = normalize_libpq_url(database_url)
        artifact = output_dir / f"forgeops_pg_{stamp}.dump"
        proc = subprocess.run(
            [
                pg_dump,
                "--format=custom",
                "--compress=9",
                "--no-owner",
                "--no-acl",
                f"--file={artifact}",
                libpq_url,
            ],
            capture_output=True,
            text=True,
            check=False,
        )
        if proc.returncode != 0:
            if artifact.exists():
                artifact.unlink()
            raise RuntimeError(f"pg_dump failed (exit={proc.returncode}): {proc.stderr.strip()}")
        dialect = "postgresql"
    elif database_url.startswith("sqlite:///"):
        src_path = _resolve_sqlite_path(database_url)
        if not src_path.exists():
            raise FileNotFoundError(f"Source SQLite database not found: {src_path}")
        artifact = output_dir / f"forgeops_sqlite_{stamp}.sqlite"
        src_conn = sqlite3.connect(f"file:{src_path.as_posix()}?mode=ro", uri=True)
        dst_conn = sqlite3.connect(str(artifact))
        try:
            src_conn.backup(dst_conn)
        finally:
            dst_conn.close()
            src_conn.close()
        dialect = "sqlite"
    else:
        raise ValueError(f"Unsupported database dialect in URL: {masked_url}")

    checksum = compute_sha256(artifact)
    sha_path = Path(f"{artifact}.sha256")
    sha_path.write_text(f"{checksum}  {artifact.name}\n", encoding="utf-8")

    meta = {
        "artifact": artifact.name,
        "dialect": dialect,
        "created_at_utc": datetime.now(timezone.utc).isoformat(),
        "size_bytes": artifact.stat().st_size,
        "sha256": checksum,
        "source_masked": masked_url,
    }
    Path(f"{artifact}.meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    pruned = _prune_old_backups(output_dir, retention_count=retention_count)
    return {**meta, "path": str(artifact), "pruned": pruned}


def verify_backup(artifact_path: Path) -> dict[str, object]:
    """Verify SHA-256 checksum and database artifact integrity."""
    if not artifact_path.exists():
        raise FileNotFoundError(f"Backup artifact not found: {artifact_path}")

    sha_file = Path(f"{artifact_path}.sha256")
    if not sha_file.exists():
        raise FileNotFoundError(f"Checksum file missing: {sha_file}")

    expected_sha = sha_file.read_text(encoding="utf-8").strip().split()[0].lower()
    actual_sha = compute_sha256(artifact_path).lower()
    if actual_sha != expected_sha:
        raise ValueError(
            f"Backup checksum mismatch for {artifact_path.name}: expected {expected_sha}, got {actual_sha}"
        )

    integrity_status = "checksum_ok"
    if artifact_path.suffix == ".sqlite":
        conn = sqlite3.connect(f"file:{artifact_path.as_posix()}?mode=ro", uri=True)
        try:
            row = conn.execute("PRAGMA integrity_check").fetchone()
            if not row or row[0] != "ok":
                raise ValueError(f"SQLite integrity check failed: {row}")
            integrity_status = "sqlite_integrity_ok"
        finally:
            conn.close()

    return {
        "artifact": artifact_path.name,
        "sha256": actual_sha,
        "size_bytes": artifact_path.stat().st_size,
        "status": integrity_status,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="ForgeOps PostgreSQL/SQLite Backup Tool")
    parser.add_argument(
        "--database-url",
        default=None,
        help="Override DATABASE_URL from app configuration.",
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=BACKEND_DIR.parent / "backups",
        help="Directory where verified backup artifacts are stored.",
    )
    parser.add_argument(
        "--retention",
        type=int,
        default=7,
        help="Number of recent backup artifacts to retain (default: 7).",
    )
    args = parser.parse_args(argv)

    db_url = args.database_url
    if not db_url:
        from app.core.config import get_settings

        db_url = get_settings().DATABASE_URL

    result = backup_database(
        database_url=db_url,
        output_dir=args.output_dir,
        retention_count=args.retention,
    )
    verified = verify_backup(Path(str(result["path"])))
    print(json.dumps({**result, "verification": verified}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
