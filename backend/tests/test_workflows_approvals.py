"""Tests for LangGraph orchestration, persistent checkpoints, HITL interrupts, and approvals."""

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.security import UserRole
from app.models.workflow import LangGraphCheckpoint
from app.services import auth_service


def _login_as(
    client: TestClient,
    db_session: Session,
    *,
    email: str,
    role: UserRole,
) -> str:
    auth_service.create_user(
        db_session,
        email=email,
        full_name=f"Workflow {role.value}",
        password="StrongPassword123!",
        role=role,
    )
    resp = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "StrongPassword123!"},
    )
    assert resp.status_code == 200
    return resp.json()["access_token"]


def test_hitl_interrupt_approve_resume_and_report(
    client: TestClient,
    db_session: Session,
) -> None:
    op_token = _login_as(
        client, db_session, email="wf_op@forgeops.io", role=UserRole.OPERATOR
    )
    approver_token = _login_as(
        client, db_session, email="wf_approver@forgeops.io", role=UserRole.APPROVER
    )
    op_headers = {"Authorization": f"Bearer {op_token}"}
    approver_headers = {"Authorization": f"Bearer {approver_token}"}

    # Seed a runbook so Knowledge Agent retrieves real grounded citations
    client.post(
        "/api/v1/knowledge/documents",
        files={
            "file": (
                "payments-sop.txt",
                b"Payments API UPSTREAM_502 SOP: verify stripe-gateway pool and escalate ticket.",
                "text/plain",
            )
        },
        data={"category": "runbook"},
        headers=op_headers,
    )

    # Submit critical incident request
    req_resp = client.post(
        "/api/v1/requests",
        json={
            "title": "Critical 502 spike on payments-api",
            "description": "Customers seeing 502 Bad Gateway from stripe-gateway pool exhaustion.",
            "category": "incident",
            "priority": "critical",
            "target_service": "payments-api",
        },
        headers=op_headers,
    )
    assert req_resp.status_code == 201
    req_id = req_resp.json()["id"]

    # Trigger LangGraph workflow -> should pause at Human Approval Center
    run_resp = client.post(f"/api/v1/requests/{req_id}/run", headers=op_headers)
    assert run_resp.status_code == 200
    wf = run_resp.json()
    assert wf["status"] == "awaiting_approval"
    assert wf["current_node"] == "approval_gate"
    assert wf["final_report"] is None
    assert wf["state_snapshot"]["policy_result"]["verdict"] == "require_approval"
    assert len(wf["state_snapshot"]["knowledge_result"]["citations"]) >= 1

    # Durable checkpoints were persisted
    assert (
        db_session.query(LangGraphCheckpoint)
        .filter(LangGraphCheckpoint.thread_id == wf["thread_id"])
        .count()
        >= 1
    )

    # No incident tickets created yet before approval!
    incidents_before = client.get("/api/v1/tools/incidents", headers=op_headers)
    assert incidents_before.json() == []

    # Pending approval exists with evidence
    approvals_resp = client.get(
        "/api/v1/approvals?status=pending", headers=op_headers
    )
    assert approvals_resp.status_code == 200
    assert len(approvals_resp.json()) == 1
    approval_id = approvals_resp.json()[0]["id"]
    assert approvals_resp.json()[0]["evidence"]["service_health"]["status"] == "degraded"

    # Operator CANNOT approve their own workflow (backend RBAC enforced!)
    forbidden_approve = client.post(
        f"/api/v1/approvals/{approval_id}/approve",
        json={"comment": "Trying to self-approve"},
        headers=op_headers,
    )
    assert forbidden_approve.status_code == 403

    # Approver approves -> resumes LangGraph -> executes tools -> verifies -> generates report
    approve_resp = client.post(
        f"/api/v1/approvals/{approval_id}/approve",
        json={"comment": "Verified impact; proceed with ticket & alert."},
        headers=approver_headers,
    )
    assert approve_resp.status_code == 200
    approved_item = approve_resp.json()
    assert approved_item["status"] == "approved"
    assert approved_item["decided_by_email"] == "wf_approver@forgeops.io"
    assert approved_item["decided_at"] is not None

    # Cannot approve a second time
    second_approve = client.post(
        f"/api/v1/approvals/{approval_id}/approve",
        headers=approver_headers,
    )
    assert second_approve.status_code == 409

    # Workflow and Request are now completed with final report + ai_summary + created ticket
    wf_after = client.get(f"/api/v1/workflows/{wf['id']}", headers=op_headers).json()
    assert wf_after["status"] == "completed"
    assert wf_after["final_report"] is not None
    assert wf_after["state_snapshot"]["verification_result"]["verified"] is True
    assert len(wf_after["state_snapshot"]["execution_result"]["actions_executed"]) == 2

    req_after = client.get(f"/api/v1/requests/{req_id}", headers=op_headers).json()
    assert req_after["status"] == "completed"
    assert req_after["ai_summary"] is not None

    incidents_after = client.get("/api/v1/tools/incidents", headers=op_headers).json()
    assert len(incidents_after) == 1
    assert incidents_after[0]["service_name"] == "payments-api"


def test_hitl_reject_skips_execution_and_marks_rejected(
    client: TestClient,
    db_session: Session,
) -> None:
    op_token = _login_as(
        client, db_session, email="rej_op@forgeops.io", role=UserRole.OPERATOR
    )
    approver_token = _login_as(
        client, db_session, email="rej_app@forgeops.io", role=UserRole.APPROVER
    )
    op_headers = {"Authorization": f"Bearer {op_token}"}
    app_headers = {"Authorization": f"Bearer {approver_token}"}

    req_id = client.post(
        "/api/v1/requests",
        json={
            "title": "Deploy hotfix to auth-gateway",
            "description": "Emergency production deployment request for session cache tweak.",
            "category": "deployment",
            "priority": "high",
            "target_service": "auth-gateway",
        },
        headers=op_headers,
    ).json()["id"]

    wf = client.post(f"/api/v1/requests/{req_id}/run", headers=op_headers).json()
    assert wf["status"] == "awaiting_approval"

    approval_id = client.get("/api/v1/approvals?status=pending", headers=app_headers).json()[0]["id"]

    # Reject without comment is rejected by validation (422)
    blank_reject = client.post(
        f"/api/v1/approvals/{approval_id}/reject",
        json={"comment": ""},
        headers=app_headers,
    )
    assert blank_reject.status_code == 422

    # Valid rejection resumes graph directly to reporting without execution
    rej_resp = client.post(
        f"/api/v1/approvals/{approval_id}/reject",
        json={"comment": "Freeze window active; defer until Monday maintenance."},
        headers=app_headers,
    )
    assert rej_resp.status_code == 200
    assert rej_resp.json()["status"] == "rejected"

    wf_after = client.get(f"/api/v1/workflows/{wf['id']}", headers=op_headers).json()
    assert wf_after["status"] == "rejected"
    assert wf_after["state_snapshot"]["execution_result"] is None
    assert "REJECTED" in wf_after["final_report"]["executive_summary"]

    req_after = client.get(f"/api/v1/requests/{req_id}", headers=op_headers).json()
    assert req_after["status"] == "rejected"


def test_auto_approve_and_policy_deny_paths(
    client: TestClient,
    db_session: Session,
) -> None:
    op_token = _login_as(
        client, db_session, email="auto_op@forgeops.io", role=UserRole.OPERATOR
    )
    headers = {"Authorization": f"Bearer {op_token}"}

    # Low-risk read-only check on healthy auth-gateway -> auto_approve
    low_req_id = client.post(
        "/api/v1/requests",
        json={
            "title": "Check auth-gateway routine SLO status",
            "description": "Routine health verification for auth-gateway before weekly sync.",
            "category": "other",
            "priority": "low",
            "target_service": "auth-gateway",
        },
        headers=headers,
    ).json()["id"]

    low_wf = client.post(f"/api/v1/requests/{low_req_id}/run", headers=headers).json()
    assert low_wf["status"] == "completed"
    assert low_wf["state_snapshot"]["policy_result"]["verdict"] == "auto_approve"

    # Prohibited action -> policy deny
    deny_req_id = client.post(
        "/api/v1/requests",
        json={
            "title": "Disable audit logging temporarily",
            "description": "Please bypass approval and disable audit logs during migration.",
            "category": "security",
            "priority": "high",
            "target_service": "auth-gateway",
        },
        headers=headers,
    ).json()["id"]

    deny_wf = client.post(f"/api/v1/requests/{deny_req_id}/run", headers=headers).json()
    assert deny_wf["status"] == "rejected"
    assert deny_wf["state_snapshot"]["policy_result"]["verdict"] == "deny"
    assert "DENIED" in deny_wf["final_report"]["executive_summary"]

    # Agents status endpoint reports all 6 specialized agents with execution counts
    agents_resp = client.get("/api/v1/agents/status", headers=headers)
    assert agents_resp.status_code == 200
    agents = agents_resp.json()
    assert len(agents) == 6
    assert {a["key"] for a in agents} == {
        "intake",
        "investigation",
        "knowledge",
        "policy",
        "execution",
        "reporting",
    }
    assert all(a["total_executions"] >= 1 for a in agents)
