"""Shared pytest fixtures for ForgeOps backend tests."""

import os
from collections.abc import Generator

# Configure isolated test environment before importing application modules.
os.environ["APP_ENV"] = "test"
os.environ["DATABASE_URL"] = "sqlite:///:memory:"
os.environ["JWT_SECRET_KEY"] = "test-only-jwt-secret-key-at-least-32-chars"
os.environ["BOOTSTRAP_ADMIN_EMAIL"] = ""
os.environ["BOOTSTRAP_ADMIN_PASSWORD"] = ""
os.environ["BOOTSTRAP_APPROVER_EMAIL"] = ""
os.environ["BOOTSTRAP_APPROVER_PASSWORD"] = ""
os.environ["BOOTSTRAP_VIEWER_EMAIL"] = ""
os.environ["BOOTSTRAP_VIEWER_PASSWORD"] = ""
os.environ["RATE_LIMIT_ENABLED"] = "false"

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from app.core.database import Base, build_engine, get_db
from app.core.security import UserRole
from app.main import create_app
from app.services import auth_service


@pytest.fixture()
def db_session() -> Generator[Session, None, None]:
    """Provide a clean isolated in-memory database session per test."""
    test_engine = build_engine("sqlite:///:memory:")
    from app import models  # noqa: F401

    Base.metadata.create_all(bind=test_engine)
    TestingSessionLocal = sessionmaker(
        autocommit=False,
        autoflush=False,
        bind=test_engine,
        expire_on_commit=False,
    )
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=test_engine)
        test_engine.dispose()


@pytest.fixture()
def client(db_session: Session) -> Generator[TestClient, None, None]:
    """Provide FastAPI TestClient wired to the isolated test DB session."""
    app = create_app()

    def _override_get_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


@pytest.fixture()
def admin_token(client: TestClient, db_session: Session) -> str:
    """Create an admin user and return a valid JWT access token."""
    auth_service.create_user(
        db_session,
        email="admin@forgeops.io",
        full_name="Test Admin",
        password="AdminPassword123!",
        role=UserRole.ADMIN,
    )
    resp = client.post(
        "/api/v1/auth/login",
        json={"email": "admin@forgeops.io", "password": "AdminPassword123!"},
    )
    assert resp.status_code == 200
    return resp.json()["access_token"]
