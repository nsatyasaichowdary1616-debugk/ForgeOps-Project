"""Tests for Phase 1 infrastructure config, health/AI endpoints, and OpenAI adapters."""

import json
from pathlib import Path

import httpx
import pytest
import yaml
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.agents.prompts.templates import IntakeOutput, call_structured_llm
from app.core.config import get_settings
from app.core.security import UserRole
from app.rag.embeddings import embed_texts
from app.rag.retriever import RetrievedPassage, generate_grounded_answer
from app.services import auth_service


def test_docker_compose_and_pgvector_init_manifest() -> None:
    root = Path(__file__).resolve().parents[2]
    compose_path = root / "docker-compose.yml"
    init_sql_path = root / "infra" / "postgres" / "init-pgvector.sql"

    assert compose_path.exists()
    assert init_sql_path.exists()
    assert "CREATE EXTENSION IF NOT EXISTS vector" in init_sql_path.read_text(encoding="utf-8")

    compose = yaml.safe_load(compose_path.read_text(encoding="utf-8"))
    services = compose["services"]
    assert services["postgres"]["image"] == "pgvector/pgvector:pg16"
    assert "healthcheck" in services["postgres"]
    assert "healthcheck" in services["redis"]
    assert "healthcheck" in services["backend"]
    assert "healthcheck" in services["frontend"]
    assert "forgeops_pgdata" in compose["volumes"]
    assert "forgeops_redisdata" in compose["volumes"]


def test_readiness_and_ai_diagnostics_endpoints(
    client: TestClient,
    db_session: Session,
    admin_token: str,
) -> None:
    ready = client.get("/api/v1/health/ready")
    assert ready.status_code == 200
    assert ready.json()["database_dialect"] == "sqlite"
    assert ready.json()["pgvector_active"] is False

    # Operator can read /health/ai but cannot trigger /health/ai/verify
    auth_service.create_user(
        db_session,
        email="infra_op@forgeops.io",
        full_name="Infra Operator",
        password="StrongPassword123!",
        role=UserRole.OPERATOR,
    )
    op_token = client.post(
        "/api/v1/auth/login",
        json={"email": "infra_op@forgeops.io", "password": "StrongPassword123!"},
    ).json()["access_token"]

    ai_info = client.get(
        "/api/v1/health/ai",
        headers={"Authorization": f"Bearer {op_token}"},
    )
    assert ai_info.status_code == 200
    assert ai_info.json()["openai_configured"] is False
    assert ai_info.json()["ai_mode"] == "deterministic_fallback"

    forbidden_verify = client.post(
        "/api/v1/health/ai/verify",
        headers={"Authorization": f"Bearer {op_token}"},
    )
    assert forbidden_verify.status_code == 403

    admin_verify = client.post(
        "/api/v1/health/ai/verify",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert admin_verify.status_code == 200
    assert admin_verify.json()["status"] == "not_configured"


def test_ai_strict_mode_blocks_fallback_and_openai_payload_parsing(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("OPENAI_API_KEY", "")
    monkeypatch.setenv("AI_STRICT_MODE", "true")
    get_settings.cache_clear()
    try:
        with pytest.raises(RuntimeError, match="AI_STRICT_MODE=true"):
            embed_texts(["payments-api outage"])

        with pytest.raises(RuntimeError, match="AI_STRICT_MODE=true"):
            call_structured_llm(
                system_prompt="Classify",
                user_payload={"title": "Test"},
                response_model=IntakeOutput,
            )
    finally:
        monkeypatch.delenv("AI_STRICT_MODE", raising=False)
        get_settings.cache_clear()

    # Verify OpenAI HTTP adapter parsing with mock transport (no external network call)
    monkeypatch.setenv("OPENAI_API_KEY", "sk-test-placeholder")
    monkeypatch.setenv("OPENAI_BASE_URL", "https://api.openai.com/v1")
    monkeypatch.setenv("AI_STRICT_MODE", "true")
    get_settings.cache_clear()

    def _mock_handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/embeddings"):
            return httpx.Response(
                200,
                json={"data": [{"index": 0, "embedding": [0.25] * 1536}]},
            )
        if request.url.path.endswith("/chat/completions"):
            body = json.loads(request.content.decode("utf-8"))
            if body.get("response_format"):
                content = json.dumps(
                    {
                        "intent": "investigate_service_degradation",
                        "classified_category": "incident",
                        "classified_priority": "critical",
                        "target_service": "payments-api",
                        "summary": "Critical payments-api issue.",
                    }
                )
            else:
                content = "Check stripe-gateway pool [1]."
            return httpx.Response(
                200,
                json={"choices": [{"message": {"content": content}}]},
            )
        return httpx.Response(404)

    transport = httpx.MockTransport(_mock_handler)
    orig_client = httpx.Client

    def _patched_client(*args, **kwargs):
        kwargs["transport"] = transport
        return orig_client(*args, **kwargs)

    monkeypatch.setattr(httpx, "Client", _patched_client)
    try:
        vecs, provider = embed_texts(["payments-api 502"])
        assert provider == "openai"
        assert len(vecs[0]) == 1536

        intake = call_structured_llm(
            system_prompt="Classify",
            user_payload={"title": "502"},
            response_model=IntakeOutput,
        )
        assert intake is not None
        assert intake.target_service == "payments-api"

        answer, mode = generate_grounded_answer(
            query="How to fix?",
            passages=[
                RetrievedPassage(
                    document_id="d1",
                    filename="runbook.txt",
                    category="runbook",
                    chunk_id="c1",
                    chunk_index=0,
                    page=1,
                    score=0.92,
                    content="Check stripe-gateway pool.",
                )
            ],
        )
        assert mode == "llm_grounded"
        assert "[1]" in answer
    finally:
        monkeypatch.setenv("OPENAI_API_KEY", "")
        monkeypatch.delenv("AI_STRICT_MODE", raising=False)
        get_settings.cache_clear()
