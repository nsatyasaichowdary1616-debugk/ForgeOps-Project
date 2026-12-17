"""Comprehensive QA, security, persistence, AI/RAG, HITL, tool, and performance tests."""

from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
from datetime import timedelta
import time

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
import httpx
from sqlalchemy import text
from sqlalchemy.orm import sessionmaker

from app.agents.nodes.execution import execution_node
from app.core.database import Base, build_engine, get_db
from app.core.rate_limit import rate_limiter
from app.core.security import UserRole, create_access_token
from app.main import create_app
from app.models.audit import AuditLog
from app.models.request import OperationalRequest
from app.models.tool import IncidentTicket, ToolExecution
from app.models.user import User
from app.models.workflow import ApprovalRequest, LangGraphCheckpoint, WorkflowRun
from app.services import auth_service, request_service


def _auth_header(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


# ---------------------------------------------------------------------------
# PHASE 2: DATABASE, MIGRATIONS, ROLLBACK & RESTART PERSISTENCE
# ---------------------------------------------------------------------------


def test_qa_db_01_sqlite_restart_persistence_and_langgraph_resume(tmp_path: Path):
    """QA-DB-01: Requests, checkpoints, approvals, and docs persist across backend restarts."""
    db_file = tmp_path / "forgeops_restart_test.db"
    db_url = f"sqlite:///{db_file.as_posix()}"

    # Run Alembic upgrade head on isolated temporary SQLite file
    alembic_cfg = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    alembic_cfg.set_main_option("sqlalchemy.url", db_url)
    command.upgrade(alembic_cfg, "head")

    # Boot #1: Create admin, submit request, ingest knowledge doc, pause workflow at HITL
    engine_1 = build_engine(db_url)
    Session1 = sessionmaker(autocommit=False, autoflush=False, bind=engine_1, expire_on_commit=False)
    app1 = create_app()

    def _override_1():
        db = Session1()
        try:
            yield db
        finally:
            db.close()

    app1.dependency_overrides[get_db] = _override_1
    with TestClient(app1) as c1:
        with Session1() as db1:
            auth_service.create_user(
                db1,
                email="restart-admin@forgeops.io",
                full_name="Restart Admin",
                password="StrongPassword1!",
                role=UserRole.ADMIN,
            )
        token1 = c1.post(
            "/api/v1/auth/login",
            json={"email": "restart-admin@forgeops.io", "password": "StrongPassword1!"},
        ).json()["access_token"]

        up = c1.post(
            "/api/v1/knowledge/documents",
            headers=_auth_header(token1),
            files={"file": ("restart-runbook.txt", b"Restart resilience runbook for payments-api 502 recovery.", "text/plain")},
            data={"category": "runbook"},
        )
        assert up.status_code == 201

        req_resp = c1.post(
            "/api/v1/requests",
            headers=_auth_header(token1),
            json={
                "title": "Persistent restart workflow check",
                "description": "Critical 502 failure on payments-api requiring persistent HITL resume after restart.",
                "category": "incident",
                "priority": "critical",
                "target_service": "payments-api",
            },
        )
        assert req_resp.status_code == 201
        req_id = req_resp.json()["id"]

        wf_resp = c1.post(f"/api/v1/requests/{req_id}/run", headers=_auth_header(token1))
        assert wf_resp.status_code == 200
        assert wf_resp.json()["status"] == "awaiting_approval"
        wf_id = wf_resp.json()["id"]

        approvals = c1.get("/api/v1/approvals?status=pending", headers=_auth_header(token1)).json()
        assert len(approvals) == 1
        approval_id = approvals[0]["id"]

    engine_1.dispose()

    # Boot #2: Completely fresh SQLAlchemy engine & FastAPI app against the same SQLite file
    engine_2 = build_engine(db_url)
    Session2 = sessionmaker(autocommit=False, autoflush=False, bind=engine_2, expire_on_commit=False)
    app2 = create_app()

    def _override_2():
        db = Session2()
        try:
            yield db
        finally:
            db.close()

    app2.dependency_overrides[get_db] = _override_2
    with TestClient(app2) as c2:
        token2 = c2.post(
            "/api/v1/auth/login",
            json={"email": "restart-admin@forgeops.io", "password": "StrongPassword1!"},
        ).json()["access_token"]

        docs = c2.get("/api/v1/knowledge/documents", headers=_auth_header(token2)).json()
        assert any(d["filename"] == "restart-runbook.txt" for d in docs)

        approve_resp = c2.post(
            f"/api/v1/approvals/{approval_id}/approve",
            headers=_auth_header(token2),
            json={"comment": "Resumed after simulated process restart"},
        )
        assert approve_resp.status_code == 200
        assert approve_resp.json()["status"] == "approved"

        wf_after = c2.get(f"/api/v1/workflows/{wf_id}", headers=_auth_header(token2)).json()
        assert wf_after["status"] == "completed"
        assert wf_after["final_report"] is not None

        with Session2() as db2:
            cp_count = db2.query(LangGraphCheckpoint).count()
            assert cp_count >= 2
            alembic_ver = db2.execute(text("SELECT version_num FROM alembic_version")).scalar()
            assert alembic_ver == "6484f3a78d9f"

    engine_2.dispose()


def test_qa_db_02_transaction_rollback_and_foreign_key_integrity(db_session):
    """QA-DB-02: Failed transaction rolls back cleanly and FK constraints are enforced."""
    user = auth_service.create_user(
        db_session,
        email="fk-op@forgeops.io",
        full_name="FK Operator",
        password="Password123!",
        role=UserRole.OPERATOR,
    )
    bad_req = OperationalRequest(
        request_code="REQ-ROLLBACK-01",
        title="FK Violation Test",
        description="Attempting foreign key violation must fail cleanly and roll back.",
        category="incident",
        priority="low",
        submitted_by="non-existent-user-id",
    )
    db_session.add(bad_req)
    try:
        db_session.commit()
        assert False, "Expected FK constraint IntegrityError"
    except Exception:
        db_session.rollback()

    assert db_session.query(OperationalRequest).count() == 0
    assert db_session.query(User).filter(User.id == user.id).count() == 1


# ---------------------------------------------------------------------------
# PHASE 3: AUTHENTICATION, RBAC, RATE LIMITING, INPUT VALIDATION & SECURITY
# ---------------------------------------------------------------------------


def test_qa_sec_01_expired_tampered_and_wrong_type_jwts(client: TestClient, admin_token: str):
    """QA-SEC-01: Expired, tampered, and invalid-type JWT tokens must be rejected (401)."""
    assert client.get("/api/v1/auth/me").status_code == 401
    assert client.get("/api/v1/auth/me", headers=_auth_header("not.a.jwt")).status_code == 401

    tampered = admin_token[:-4] + "XXXX"
    assert client.get("/api/v1/auth/me", headers=_auth_header(tampered)).status_code == 401

    expired = create_access_token(
        subject="some-user",
        role="admin",
        expires_delta=timedelta(minutes=-5),
    )
    assert client.get("/api/v1/auth/me", headers=_auth_header(expired)).status_code == 401


def test_qa_sec_02_role_escalation_and_sensitive_data_exposure(client: TestClient, db_session, admin_token: str):
    """QA-SEC-02: Operators/Viewers cannot escalate roles or perform admin/approver mutations; no hashes leaked."""
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "email": "escalate-try@forgeops.io",
            "full_name": "Standard Operator",
            "password": "OperatorPassword1!",
        },
    )
    assert reg.status_code == 201
    reg_json = reg.json()
    assert reg_json["role"] == "operator"
    assert "hashed_password" not in reg_json

    op_token = client.post(
        "/api/v1/auth/login",
        json={"email": "escalate-try@forgeops.io", "password": "OperatorPassword1!"},
    ).json()["access_token"]

    # Operator cannot elevate own role or list/create users
    assert (
        client.patch(
            f"/api/v1/users/{reg_json['id']}/role",
            headers=_auth_header(op_token),
            json={"role": "admin"},
        ).status_code
        == 403
    )
    assert client.get("/api/v1/users", headers=_auth_header(op_token)).status_code == 403
    assert (
        client.post(
            "/api/v1/users",
            headers=_auth_header(op_token),
            json={
                "email": "rogue@forgeops.io",
                "full_name": "Rogue Admin",
                "password": "RoguePassword1!",
                "role": "admin",
            },
        ).status_code
        == 403
    )

    # Admin user list must never expose hashed_password
    users_list = client.get("/api/v1/users", headers=_auth_header(admin_token)).json()
    assert len(users_list) >= 2
    assert all("hashed_password" not in u for u in users_list)


def test_qa_sec_03_rate_limit_cannot_be_bypassed_by_forged_bearer_headers(
    client: TestClient, monkeypatch
):
    """QA-SEC-03: Auth rate limiter ignores forged Authorization headers and enforces IP burst cap."""
    from app.core.config import get_settings

    settings = get_settings()
    rate_limiter.reset()
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", True)
    monkeypatch.setattr(settings, "RATE_LIMIT_AUTH_PER_MINUTE", 3)

    statuses = []
    for i in range(4):
        resp = client.post(
            "/api/v1/auth/login",
            headers={"Authorization": f"Bearer forged-attacker-token-{i}"},
            json={"email": "nobody@forgeops.io", "password": "WrongPassword1!"},
        )
        statuses.append(resp.status_code)

    rate_limiter.reset()
    assert statuses[:3] == [401, 401, 401]
    assert statuses[3] == 429


def test_qa_sec_04_sqli_and_whitespace_validation_and_openapi_docs(
    client: TestClient, admin_token: str
):
    """QA-SEC-04: SQLi search strings, whitespace-only queries/tool args rejected/neutralized; docs served."""
    sqli = client.get(
        "/api/v1/requests",
        headers=_auth_header(admin_token),
        params={"search": "' OR '1'='1; DROP TABLE users;--"},
    )
    assert sqli.status_code == 200
    assert sqli.json()["items"] == []

    # Whitespace-only RAG query must be rejected with 422
    ws_rag = client.post(
        "/api/v1/knowledge/query",
        headers=_auth_header(admin_token),
        json={"query": "     ", "top_k": 3},
    )
    assert ws_rag.status_code == 422

    # Whitespace-only tool arguments must be rejected with 422
    ws_tool = client.post(
        "/api/v1/tools/service_health_check/execute",
        headers=_auth_header(admin_token),
        json={"arguments": {"service_name": "    "}},
    )
    assert ws_tool.status_code == 422

    assert client.get("/docs").status_code == 200
    assert client.get("/openapi.json").status_code == 200


# ---------------------------------------------------------------------------
# PHASE 4: AGENTIC AI, MOCKED LLM, RETRIES/STEP GUARD & DUPLICATE RUN BLOCK
# ---------------------------------------------------------------------------


def test_qa_ai_01_mocked_openai_workflow_and_duplicate_run_guard(
    client: TestClient, admin_token: str, monkeypatch
):
    """QA-AI-01: Full LangGraph pipeline works with mocked OpenAI structured outputs and blocks duplicate starts."""
    from app.core.config import get_settings

    settings = get_settings()
    monkeypatch.setattr(settings, "OPENAI_API_KEY", "sk-qa-mock-key")

    def fake_post(self, url, **kwargs):
        req_body = kwargs.get("json") or {}
        if url.endswith("/embeddings"):
            inputs = req_body.get("input") or [""]
            vec = [0.0] * 1536
            vec[0] = 1.0
            return httpx.Response(
                200,
                json={"data": [{"index": i, "embedding": vec} for i in range(len(inputs))]},
                request=httpx.Request("POST", url),
            )
        # Inspect schema prompt to return matching JSON
        sys_msg = (req_body.get("messages") or [{}])[0].get("content", "")
        if "IntakeOutput" in sys_msg or "Intake Agent" in sys_msg:
            content = json.dumps(
                {
                    "intent": "investigate_service_degradation",
                    "classified_category": "infrastructure",
                    "classified_priority": "low",
                    "target_service": "edge-proxy",
                    "summary": "Mocked LLM intake classified read-only edge-proxy check.",
                }
            )
        elif "Policy Agent" in sys_msg:
            content = json.dumps(
                {
                    "verdict": "auto_approve",
                    "risk_score": 0.15,
                    "reason": "Mocked LLM auto-approved healthy edge-proxy check.",
                    "proposed_actions": [],
                }
            )
        else:
            content = json.dumps(
                {
                    "executive_summary": "Mocked LLM executive report for edge-proxy.",
                    "root_cause_findings": "Edge proxy healthy.",
                    "policy_and_approval_summary": "Auto-approved by policy.",
                    "actions_taken": ["Read-only checks"],
                    "recommendations": ["Continue SLA monitoring."],
                }
            )
        return httpx.Response(
            200,
            json={"choices": [{"message": {"content": content}}]},
            request=httpx.Request("POST", url),
        )

    monkeypatch.setattr(httpx.Client, "post", fake_post)

    create_resp = client.post(
        "/api/v1/requests",
        headers=_auth_header(admin_token),
        json={
            "title": "Routine edge-proxy check via mocked LLM",
            "description": "Verify mocked structured OpenAI responses across intake, policy, and reporting.",
            "category": "infrastructure",
            "priority": "low",
            "target_service": "edge-proxy",
        },
    )
    assert create_resp.status_code == 201
    req_id = create_resp.json()["id"]

    run1 = client.post(f"/api/v1/requests/{req_id}/run", headers=_auth_header(admin_token))
    assert run1.status_code == 200
    body = run1.json()
    assert body["status"] == "completed"
    assert body["state_snapshot"]["intake_result"]["mode"] == "llm_structured"
    assert body["state_snapshot"]["policy_result"]["mode"] == "llm_structured"
    assert body["final_report"]["mode"] == "llm_structured"

    # Duplicate workflow start on completed request must be blocked with 409
    run2 = client.post(f"/api/v1/requests/{req_id}/run", headers=_auth_header(admin_token))
    assert run2.status_code == 409


def test_qa_ai_02_max_workflow_steps_guard(client: TestClient, admin_token: str, monkeypatch):
    """QA-AI-02: Exceeding MAX_WORKFLOW_STEPS aborts workflow safely and sets status=failed."""
    from app.core.config import get_settings

    settings = get_settings()
    monkeypatch.setattr(settings, "MAX_WORKFLOW_STEPS", 2)

    req = client.post(
        "/api/v1/requests",
        headers=_auth_header(admin_token),
        json={
            "title": "Step limit guardrail check",
            "description": "Ensure workflow aborts cleanly when MAX_WORKFLOW_STEPS is exceeded.",
            "category": "infrastructure",
            "priority": "low",
            "target_service": "edge-proxy",
        },
    ).json()

    run = client.post(f"/api/v1/requests/{req['id']}/run", headers=_auth_header(admin_token))
    assert run.status_code == 200
    data = run.json()
    assert data["status"] == "failed"
    assert "MAX_WORKFLOW_STEPS" in (data["error_message"] or "")


# ---------------------------------------------------------------------------
# PHASE 5: RAG PIPELINE, CORRUPTED FILES, EVALUATION DATASET & GROUNDEDNESS
# ---------------------------------------------------------------------------


def test_qa_rag_01_corrupted_pdf_empty_txt_and_eval_dataset(client: TestClient, admin_token: str):
    """QA-RAG-01: Rejects corrupted PDF/blank TXT; passes multi-document RAG retrieval evaluation."""
    corrupted = client.post(
        "/api/v1/knowledge/documents",
        headers=_auth_header(admin_token),
        files={"file": ("corrupted.pdf", b"%PDF-1.4-NOT-VALID-BINARY-GARBAGE", "application/pdf")},
        data={"category": "runbook"},
    )
    assert corrupted.status_code == 422

    blank_txt = client.post(
        "/api/v1/knowledge/documents",
        headers=_auth_header(admin_token),
        files={"file": ("blank.txt", b"   \n\t  ", "text/plain")},
        data={"category": "runbook"},
    )
    assert blank_txt.status_code == 422

    eval_docs = [
        (
            "payments-upstream-502.txt",
            "runbook",
            "Payments API UPSTREAM_502 Remediation: Drain failing stripe-gateway worker pods and verify connection pool saturation.",
        ),
        (
            "auth-jwt-rotation.txt",
            "security",
            "Auth Gateway JWT Signing Rotation: Publish dual JWKS keys 24 hours prior to rotating JWT_SECRET_KEY in production.",
        ),
        (
            "pgvector-hnsw-tuning.txt",
            "architecture",
            "PostgreSQL pgvector HNSW Index Guide: Use vector_cosine_ops with ef_search tuning for low-latency similarity retrieval.",
        ),
        (
            "deployment-freeze-policy.txt",
            "policy",
            "Production Change Freeze Policy: Reject unscheduled deployments to auth-gateway during quarterly freeze windows.",
        ),
    ]
    for fname, cat, text_content in eval_docs:
        resp = client.post(
            "/api/v1/knowledge/documents",
            headers=_auth_header(admin_token),
            files={"file": (fname, text_content.encode("utf-8"), "text/plain")},
            data={"category": cat},
        )
        assert resp.status_code == 201

    eval_cases = [
        ("How do we recover payments-api from UPSTREAM_502 stripe-gateway saturation?", "payments-upstream-502.txt"),
        ("What is the procedure for JWT_SECRET_KEY JWKS rotation on auth-gateway?", "auth-jwt-rotation.txt"),
        ("How should PostgreSQL pgvector HNSW vector_cosine_ops be tuned?", "pgvector-hnsw-tuning.txt"),
        ("What does policy say about unscheduled production freeze window deployments?", "deployment-freeze-policy.txt"),
    ]
    top1_hits = 0
    for q, expected_file in eval_cases:
        res = client.post(
            "/api/v1/knowledge/query",
            headers=_auth_header(admin_token),
            json={"query": q, "top_k": 3},
        )
        assert res.status_code == 200
        body = res.json()
        assert len(body["citations"]) >= 1
        if body["citations"][0]["filename"] == expected_file:
            top1_hits += 1
        assert expected_file in body["answer"]

    assert top1_hits == len(eval_cases)


# ---------------------------------------------------------------------------
# PHASE 6: HITL DEFENSE-IN-DEPTH & WORKFLOW CANCELLATION
# ---------------------------------------------------------------------------


def test_qa_hitl_01_defense_in_depth_and_workflow_cancellation(
    client: TestClient, db_session, admin_token: str
):
    """QA-HITL-01: execution_node blocks unapproved execution; workflow cancellation closes pending approvals."""
    # Direct execution_node safeguard check
    for bad_status in ("rejected", "pending", None):
        try:
            execution_node(
                {
                    "workflow_run_id": "wf-test-guard",
                    "request_id": "req-test-guard",
                    "policy_result": {"verdict": "require_approval", "proposed_actions": [{"tool_name": "incident_ticket_create", "arguments": {}}]},
                    "approval_result": {"status": bad_status} if bad_status else {},
                }
            )
            assert False, f"execution_node should have blocked status={bad_status}"
        except RuntimeError:
            pass

    # Create operator who submits request + starts high-risk workflow
    auth_service.create_user(
        db_session,
        email="cancel-owner@forgeops.io",
        full_name="Cancel Owner",
        password="OwnerPassword1!",
        role=UserRole.OPERATOR,
    )
    auth_service.create_user(
        db_session,
        email="other-op@forgeops.io",
        full_name="Other Operator",
        password="OtherPassword1!",
        role=UserRole.OPERATOR,
    )
    owner_tok = client.post(
        "/api/v1/auth/login",
        json={"email": "cancel-owner@forgeops.io", "password": "OwnerPassword1!"},
    ).json()["access_token"]
    other_tok = client.post(
        "/api/v1/auth/login",
        json={"email": "other-op@forgeops.io", "password": "OtherPassword1!"},
    ).json()["access_token"]

    req = client.post(
        "/api/v1/requests",
        headers=_auth_header(owner_tok),
        json={
            "title": "Cancel awaiting workflow check",
            "description": "High priority payments-api incident that owner decides to cancel while awaiting approval.",
            "category": "incident",
            "priority": "high",
            "target_service": "payments-api",
        },
    ).json()

    wf = client.post(f"/api/v1/requests/{req['id']}/run", headers=_auth_header(owner_tok)).json()
    assert wf["status"] == "awaiting_approval"

    approvals = client.get("/api/v1/approvals?status=pending", headers=_auth_header(admin_token)).json()
    target_approval = next(a for a in approvals if a["workflow_run_id"] == wf["id"])

    # Another non-privileged operator cannot cancel someone else's workflow
    forbidden = client.post(
        f"/api/v1/workflows/{wf['id']}/cancel",
        headers=_auth_header(other_tok),
    )
    assert forbidden.status_code == 403

    # Owner cancels awaiting workflow cleanly
    cancelled = client.post(
        f"/api/v1/workflows/{wf['id']}/cancel",
        headers=_auth_header(owner_tok),
        params={"reason": "Duplicate ticket opened externally"},
    )
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "cancelled"

    # Approval was closed as cancelled and cannot subsequently be approved
    post_approve = client.post(
        f"/api/v1/approvals/{target_approval['id']}/approve",
        headers=_auth_header(admin_token),
        json={"comment": "Should fail"},
    )
    assert post_approve.status_code == 409
    assert db_session.query(IncidentTicket).count() == 0


# ---------------------------------------------------------------------------
# PHASE 7: TOOL EXECUTION RETRIES, IDEMPOTENCY CONFLICT & ERROR HANDLING
# ---------------------------------------------------------------------------


def test_qa_tool_01_retries_idempotency_conflict_and_viewer_block(
    client: TestClient, db_session, admin_token: str, monkeypatch
):
    """QA-TOOL-01: Tool retries handle transient failures; non-matching idempotency key conflicts cleanly."""
    from app.integrations.simulated_ops import SimulatedOperationsAdapter
    from app.tools.base import ToolExecutionError

    attempts = {"n": 0}

    def flaky_health(self, service_name: str):
        attempts["n"] += 1
        if attempts["n"] < 3:
            raise ToolExecutionError("Transient upstream telemetry timeout", retryable=True)
        return {"service_name": service_name, "status": "healthy", "error_rate_pct": 0.1, "notes": "Recovered"}

    monkeypatch.setattr(SimulatedOperationsAdapter, "check_service_health", flaky_health)

    r_ok = client.post(
        "/api/v1/tools/service_health_check/execute",
        headers={**_auth_header(admin_token), "Idempotency-Key": "qa-retry-idem-1"},
        json={"arguments": {"service_name": "edge-proxy"}},
    )
    assert r_ok.status_code == 200
    body = r_ok.json()
    assert body["status"] == "success"
    assert body["retry_attempt"] == 2

    # Same idempotency key for a DIFFERENT tool returns 409 Conflict
    r_conflict = client.post(
        "/api/v1/tools/operational_status_check/execute",
        headers={**_auth_header(admin_token), "Idempotency-Key": "qa-retry-idem-1"},
        json={"arguments": {"environment": "production"}},
    )
    assert r_conflict.status_code == 409

    # Viewer role cannot execute even read-only tools
    viewer = auth_service.create_user(
        db_session,
        email="qa-viewer@forgeops.io",
        full_name="QA Viewer",
        password="ViewerPassword1!",
        role=UserRole.VIEWER,
    )
    assert viewer.role == "viewer"
    v_tok = client.post(
        "/api/v1/auth/login",
        json={"email": "qa-viewer@forgeops.io", "password": "ViewerPassword1!"},
    ).json()["access_token"]
    assert (
        client.post(
            "/api/v1/tools/service_health_check/execute",
            headers=_auth_header(v_tok),
            json={"arguments": {"service_name": "edge-proxy"}},
        ).status_code
        == 403
    )


# ---------------------------------------------------------------------------
# PHASE 9: PERFORMANCE & CONTROLLED LOAD VERIFICATION
# ---------------------------------------------------------------------------


def test_qa_perf_01_latency_baselines_and_concurrent_reads(tmp_path: Path):
    """QA-PERF-01: Measure response times across health, requests, RAG, workflow, and concurrent reads."""
    perf_db = tmp_path / "forgeops_perf.db"
    db_url = f"sqlite:///{perf_db.as_posix()}"
    engine = build_engine(db_url)
    Base.metadata.create_all(bind=engine)
    PerfSession = sessionmaker(autocommit=False, autoflush=False, bind=engine, expire_on_commit=False)

    app = create_app()

    def _override_db():
        db = PerfSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_db
    try:
        with TestClient(app) as perf_client:
            with PerfSession() as db:
                auth_service.create_user(
                    db,
                    email="perf-admin@forgeops.io",
                    full_name="Perf Admin",
                    password="PerfPassword1!",
                    role=UserRole.ADMIN,
                )
            token = perf_client.post(
                "/api/v1/auth/login",
                json={"email": "perf-admin@forgeops.io", "password": "PerfPassword1!"},
            ).json()["access_token"]

            perf_client.post(
                "/api/v1/knowledge/documents",
                headers=_auth_header(token),
                files={"file": ("perf-doc.txt", b"PostgreSQL connection pool latency runbook.", "text/plain")},
                data={"category": "runbook"},
            )
            req = perf_client.post(
                "/api/v1/requests",
                headers=_auth_header(token),
                json={
                    "title": "Perf test read-only check",
                    "description": "Measure full workflow latency on low-risk healthy service.",
                    "category": "infrastructure",
                    "priority": "low",
                    "target_service": "edge-proxy",
                },
            ).json()

            t0 = time.perf_counter()
            assert perf_client.get("/api/v1/health/ready").status_code == 200
            health_ms = round((time.perf_counter() - t0) * 1000, 2)

            t1 = time.perf_counter()
            assert (
                perf_client.post(
                    "/api/v1/knowledge/query",
                    headers=_auth_header(token),
                    json={"query": "PostgreSQL connection pool latency", "top_k": 3},
                ).status_code
                == 200
            )
            rag_ms = round((time.perf_counter() - t1) * 1000, 2)

            t2 = time.perf_counter()
            wf = perf_client.post(f"/api/v1/requests/{req['id']}/run", headers=_auth_header(token))
            assert wf.status_code == 200
            wf_ms = round((time.perf_counter() - t2) * 1000, 2)

            def _hit():
                return perf_client.get("/api/v1/dashboard/summary", headers=_auth_header(token)).status_code

            t3 = time.perf_counter()
            with ThreadPoolExecutor(max_workers=4) as pool:
                results = list(pool.map(lambda _: _hit(), range(8)))
            concurrent_ms = round((time.perf_counter() - t3) * 1000, 2)

            print(
                f"\n[PERF] health_ready_ms={health_ms} rag_query_ms={rag_ms} "
                f"workflow_run_ms={wf_ms} concurrent_8x_dashboard_ms={concurrent_ms}"
            )
            assert all(code == 200 for code in results)
            assert health_ms < 250
            assert rag_ms < 1000
            assert wf_ms < 3000
            assert concurrent_ms < 3000
    finally:
        app.dependency_overrides.clear()
        engine.dispose()
