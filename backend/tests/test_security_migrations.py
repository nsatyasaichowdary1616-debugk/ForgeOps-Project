"""Tests for Phase 2 security hardening, rate limiting, token revocation, and Alembic."""

from pathlib import Path
import sqlite3

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
import pytest
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.rate_limit import rate_limiter


def test_production_security_validation() -> None:
    unsafe_secret = Settings(
        APP_ENV="production",
        DEBUG=False,
        JWT_SECRET_KEY="dev-insecure-secret-change-in-production-32chars",
    )
    with pytest.raises(RuntimeError, match="Unsafe JWT_SECRET_KEY"):
        unsafe_secret.validate_production_security()

    unsafe_debug = Settings(
        APP_ENV="production",
        DEBUG=True,
        JWT_SECRET_KEY="A_very_strong_random_production_secret_key_123456",
    )
    with pytest.raises(RuntimeError, match="DEBUG must be false"):
        unsafe_debug.validate_production_security()

    safe_prod = Settings(
        APP_ENV="production",
        DEBUG=False,
        JWT_SECRET_KEY="A_very_strong_random_production_secret_key_123456",
    )
    safe_prod.validate_production_security()


def test_password_strength_target_service_validation_and_security_headers(
    client: TestClient,
) -> None:
    # Weak password rejected
    weak_reg = client.post(
        "/api/v1/auth/register",
        json={
            "email": "weak@forgeops.io",
            "full_name": "Weak Pass",
            "password": "alllowercasepassword",
        },
    )
    assert weak_reg.status_code == 422

    # Valid registration + login + security headers check
    ok_reg = client.post(
        "/api/v1/auth/register",
        json={
            "email": "secop@forgeops.io",
            "full_name": "Sec Operator",
            "password": "StrongPassword123!",
        },
    )
    assert ok_reg.status_code == 201
    assert ok_reg.headers.get("X-Content-Type-Options") == "nosniff"
    assert ok_reg.headers.get("X-Frame-Options") == "DENY"

    token = client.post(
        "/api/v1/auth/login",
        json={"email": "secop@forgeops.io", "password": "StrongPassword123!"},
    ).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Invalid target_service with spaces/injection chars is rejected cleanly
    bad_req = client.post(
        "/api/v1/requests",
        json={
            "title": "Test invalid service slug",
            "description": "Attempting to pass invalid characters in target_service.",
            "target_service": "payments api; DROP TABLE users;",
        },
        headers=headers,
    )
    assert bad_req.status_code == 422
    assert isinstance(bad_req.json()["detail"], list)


def test_logout_revokes_token_and_rate_limiter_blocks_bursts(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client.post(
        "/api/v1/auth/register",
        json={
            "email": "logout_user@forgeops.io",
            "full_name": "Logout Tester",
            "password": "StrongPassword123!",
        },
    )
    token = client.post(
        "/api/v1/auth/login",
        json={"email": "logout_user@forgeops.io", "password": "StrongPassword123!"},
    ).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    assert client.get("/api/v1/auth/me", headers=headers).status_code == 200

    # Logout revokes active JTI immediately
    logout_resp = client.post("/api/v1/auth/logout", headers=headers)
    assert logout_resp.status_code == 200
    assert logout_resp.json()["status"] == "logged_out"

    # Subsequent use of revoked token is denied with 401
    after_logout = client.get("/api/v1/auth/me", headers=headers)
    assert after_logout.status_code == 401

    # Enable rate limiting temporarily and verify 429 on auth burst
    rate_limiter.reset()
    monkeypatch.setenv("RATE_LIMIT_ENABLED", "true")
    monkeypatch.setenv("RATE_LIMIT_AUTH_PER_MINUTE", "2")
    get_settings.cache_clear()
    try:
        for _ in range(2):
            res = client.post(
                "/api/v1/auth/login",
                json={"email": "logout_user@forgeops.io", "password": "WrongPassword1"},
            )
            assert res.status_code == 401

        throttled = client.post(
            "/api/v1/auth/login",
            json={"email": "logout_user@forgeops.io", "password": "WrongPassword1"},
        )
        assert throttled.status_code == 429
        assert "Retry-After" in throttled.headers
    finally:
        monkeypatch.setenv("RATE_LIMIT_ENABLED", "false")
        monkeypatch.delenv("RATE_LIMIT_AUTH_PER_MINUTE", raising=False)
        get_settings.cache_clear()
        rate_limiter.reset()


def test_alembic_upgrade_head_creates_all_tables(tmp_path: Path) -> None:
    backend_dir = Path(__file__).resolve().parents[1]
    db_file = tmp_path / "alembic_verify.db"
    cfg = Config(str(backend_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    cfg.set_main_option("sqlalchemy.url", f"sqlite:///{db_file.as_posix()}")

    command.upgrade(cfg, "head")

    conn = sqlite3.connect(str(db_file))
    tables = {
        row[0]
        for row in conn.execute(
            "SELECT name FROM sqlite_master WHERE type='table'"
        ).fetchall()
    }
    conn.close()

    expected = {
        "alembic_version",
        "users",
        "revoked_tokens",
        "operational_requests",
        "audit_logs",
        "tool_executions",
        "incident_tickets",
        "knowledge_documents",
        "document_chunks",
        "workflow_runs",
        "approval_requests",
        "langgraph_checkpoints",
        "langgraph_blobs",
        "langgraph_writes",
    }
    assert expected.issubset(tables)
