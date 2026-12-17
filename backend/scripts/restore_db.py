"""Safe verified database restore utility for ForgeOps (requires --confirm-restore)."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import shutil
import sqlite3
import subprocess
import sys

SCRIPTS_DIR = Path(__file__).resolve().parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from backup_db import (  # noqa: E402
    BACKEND_DIR,
    mask_database_url,
    normalize_libpq_url,
    verify_backup,
)


def restore_database(
    *,
    backup_path: Path,
    target_database_url: str,
    confirm_restore: bool = False,
) -> dict[str, object]:
    """Verify backup integrity and restore into target database when explicitly confirmed."""
    if not confirm_restore:
        raise ValueError(
            "Destructive restore blocked: pass confirm_restore=True (--confirm-restore) to proceed."
        )

    verification = verify_backup(backup_path)
    masked_target = mask_database_url(target_database_url)

    if backup_path.suffix == ".dump":
        if not target_database_url.startswith(
            ("postgres://", "postgresql://", "postgresql+psycopg2://")
        ):
            raise ValueError("Target URL must be PostgreSQL when restoring a .dump file.")
        pg_restore = shutil.which("pg_restore")
        if not pg_restore:
            raise RuntimeError("pg_restore binary not found on PATH.")
        libpq_url = normalize_libpq_url(target_database_url)
        proc = subprocess.run(
            [
                pg_restore,
                "--clean",
                "--if-exists",
                "--no-owner",
                "--no-acl",
                f"--dbname={libpq_url}",
                str(backup_path),
            ],
            capture_output=True,
            text=True,
            check=False,
        )
        if proc.returncode != 0:
            raise RuntimeError(
                f"pg_restore failed (exit={proc.returncode}): {proc.stderr.strip()}"
            )
        dialect = "postgresql"
    elif backup_path.suffix == ".sqlite":
        if not target_database_url.startswith("sqlite:///"):
            raise ValueError("Target URL must be sqlite:/// when restoring a .sqlite backup.")
        raw = target_database_url[len("sqlite:///") :]
        target_path = Path(raw)
        if not target_path.is_absolute():
            target_path = (BACKEND_DIR / target_path).resolve()
        target_path.parent.mkdir(parents=True, exist_ok=True)

        src_conn = sqlite3.connect(f"file:{backup_path.as_posix()}?mode=ro", uri=True)
        dst_conn = sqlite3.connect(str(target_path))
        try:
            src_conn.backup(dst_conn)
        finally:
            dst_conn.close()
            src_conn.close()
        dialect = "sqlite"
    else:
        raise ValueError(f"Unsupported backup artifact extension: {backup_path.suffix}")

    return {
        "restored": True,
        "artifact": backup_path.name,
        "dialect": dialect,
        "target_masked": masked_target,
        "verification": verification,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="ForgeOps Verified Database Restore Tool")
    parser.add_argument("--backup-file", type=Path, required=True, help="Path to .dump or .sqlite backup.")
    parser.add_argument("--target-database-url", required=True, help="Target database URL to restore into.")
    parser.add_argument(
        "--confirm-restore",
        action="store_true",
        help="Required explicit confirmation flag acknowledging target database overwrite.",
    )
    args = parser.parse_args(argv)

    result = restore_database(
        backup_path=args.backup_file,
        target_database_url=args.target_database_url,
        confirm_restore=args.confirm_restore,
    )
    print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
