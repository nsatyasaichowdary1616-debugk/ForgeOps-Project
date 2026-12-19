"""Tests for single-owner HITL approval provisioning, duplicate decision protection, and audit trail."""

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.security import UserRole
from app.models.audit import AuditLog
from app.models.tool import IncidentTicket, ToolExecution
from app.models.user import User
from app.services import auth_service


def test_single_owner_bootstrap_promotes_existing_operator_and_blocks_hijack(
    client: TestClient,
    db_session: Session,
) -> None:
    """Owner previously self-registered as operator gets promoted securely via server-side env vars."""
    owner_email = "owner-portfolio@forgeops.io"

    # Public registration can ONLY create operator (and rejects role field)
    reg_escalation = client.post(
        "/api/v1/auth/register",
        json={
            "email": owner_email,
            "full_name": "Portfolio Owner",
            "password": "OldOperatorPassword1!",
            "role": "approver",
        },
    )
    assert reg_escalation.status_code == 422

    reg_ok = client.post(
        "/api/v1/auth/register",
        json={
            "email": owner_email,
            "full_name": "Portfolio Owner",
            "password": "OldOperatorPassword1!",
        },
    )
    assert reg_ok.status_code == 201
    assert reg_ok.json()["role"] == "operator"
    assert "hashed_password" not in reg_ok.json()

    # Configure server-side bootstrap approver env pointing to the owner's email
    settings = Settings(
        BOOTSTRAP_APPROVER_EMAIL=owner_email,
        BOOTSTRAP_APPROVER_PASSWORD="OwnerBootstrapPassword1!",
        BOOTSTRAP_APPROVER_NAME="Portfolio Owner Approver",
    )
    auth_service.ensure_bootstrap_approver(db_session, settings)

    promoted = db_session.query(User).filter(User.email == owner_email).first()
    assert promoted is not None
    assert promoted.role == UserRole.APPROVER.value
    assert promoted.is_active is True

    # Old password no longer works (prevents pre-registration hijack); bootstrap password logs in as approver
    old_login = client.post(
        "/api/v1/auth/login",
        json={"email": owner_email, "password": "OldOperatorPassword1!"},
    )
    assert old_login.status_code == 401

    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": owner_email, "password": "OwnerBootstrapPassword1!"},
    )
    assert login_resp.status_code == 200
    assert login_resp.json()["user"]["role"] == "approver"

    sync_audit = (
        db_session.query(AuditLog)
        .filter(
            AuditLog.event_type == "user.bootstrap_role_synced",
            AuditLog.resource_id == promoted.id,
        )
        .first()
    )
    assert sync_audit is not None


def test_single_owner_full_approval_resume_and_duplicate_guard(
    client: TestClient,
    db_session: Session,
) -> None:
    """Owner approves paused critical workflow, resumes execution->verification->reporting, and duplicate approve is blocked cleanly."""
    owner_email = "single-owner@forgeops.io"
    owner_pass = "OwnerSecurePass1!"
    auth_service.ensure_bootstrap_admin(
        db_session,
        Settings(
            BOOTSTRAP_ADMIN_EMAIL=owner_email,
            BOOTSTRAP_ADMIN_PASSWORD=owner_pass,
            BOOTSTRAP_ADMIN_NAME="Portfolio Owner",
        ),
    )

    owner_token = client.post(
        "/api/v1/auth/login",
        json={"email": owner_email, "password": owner_pass},
    ).json()["access_token"]
    owner_headers = {"Authorization": f"Bearer {owner_token}"}

    # Unprivileged operator cannot approve
    client.post(
        "/api/v1/auth/register",
        json={
            "email": "unpriv-op@forgeops.io",
            "full_name": "Unprivileged Operator",
            "password": "OperatorPassword1!",
        },
    )
    op_token = client.post(
        "/api/v1/auth/login",
        json={"email": "unpriv-op@forgeops.io", "password": "OperatorPassword1!"},
    ).json()["access_token"]
    op_headers = {"Authorization": f"Bearer {op_token}"}

    # 1. Critical request enters workflow -> pauses at Approval Gate
    req = client.post(
        "/api/v1/requests",
        headers=owner_headers,
        json={
            "title": "Critical 502 spike on payments-api",
            "description": "High error rate on payments-api requiring ticket creation.",
            "category": "incident",
            "priority": "critical",
            "target_service": "payments-api",
        },
    ).json()

    wf_start = client.post(f"/api/v1/requests/{req['id']}/run", headers=owner_headers)
    assert wf_start.status_code == 200
    assert wf_start.json()["status"] == "awaiting_approval"

    approvals = client.get("/api/v1/approvals?status=pending", headers=owner_headers).json()
    assert len(approvals) == 1
    approval_id = approvals[0]["id"]
    assert db_session.query(IncidentTicket).count() == 0

    # Operator blocked 403
    assert (
        client.post(
            f"/api/v1/approvals/{approval_id}/approve",
            headers=op_headers,
            json={"comment": "unauthorized"},
        ).status_code
        == 403
    )

    # 2. Owner approves -> resumes LangGraph -> execution -> verification -> reporting
    first_approve = client.post(
        f"/api/v1/approvals/{approval_id}/approve",
        headers=owner_headers,
        json={"comment": "Owner approved for portfolio demonstration"},
    )
    assert first_approve.status_code == 200
    assert first_approve.json()["status"] == "approved"
    assert first_approve.json()["decided_by_email"] == owner_email
    assert first_approve.json()["decided_at"] is not None

    # Duplicate approval must return 409 and NOT execute tools a second time
    dup_approve = client.post(
        f"/api/v1/approvals/{approval_id}/approve",
        headers=owner_headers,
        json={"comment": "Double click retry"},
    )
    assert dup_approve.status_code == 409

    # Rejecting an already approved request must also return 409
    dup_reject = client.post(
        f"/api/v1/approvals/{approval_id}/reject",
        headers=owner_headers,
        json={"comment": "Too late"},
    )
    assert dup_reject.status_code == 409

    wf_final = client.get(
        f"/api/v1/workflows/{wf_start.json()['id']}", headers=owner_headers
    ).json()
    assert wf_final["status"] == "completed"
    assert wf_final["current_node"] == "reporting"
    assert wf_final["final_report"] is not None
    assert wf_final["state_snapshot"]["execution_result"]["actions_executed"]
    assert wf_final["state_snapshot"]["verification_result"]["verified"] is True

    # Exactly 1 incident ticket & 1 write tool execution per action (no duplicate execution!)
    assert db_session.query(IncidentTicket).count() == 1
    assert (
        db_session.query(ToolExecution)
        .filter(ToolExecution.tool_name == "incident_ticket_create")
        .count()
        == 1
    )

    # Complete audit lifecycle present
    events = {
        row[0]
        for row in db_session.query(AuditLog.event_type).all()
    }
    for expected in (
        "approval.requested",
        "approval.approved",
        "agent.execution.completed",
        "agent.verification.completed",
        "agent.reporting.completed",
    ):
        assert expected in events


def test_provision_owner_cli_and_logout_rbac_lifecycle(client, db_session):
    """CLI owner provisioning assigns approver securely while keeping operator RBAC locked down."""
    import pytest
    from scripts.provision_owner import provision_owner_account
    from app.core.security import UserRole

    # Weak passwords & non-privileged roles must be rejected
    with pytest.raises(ValueError):
        provision_owner_account(
            db_session,
            email="cli-owner@forgeops.io",
            password="weak",
            full_name="CLI Owner",
            role=UserRole.APPROVER,
        )
    with pytest.raises(ValueError):
        provision_owner_account(
            db_session,
            email="cli-owner@forgeops.io",
            password="OwnerStrongPass1!",
            full_name="CLI Owner",
            role=UserRole.OPERATOR,
        )

    email, role = provision_owner_account(
        db_session,
        email="CLI-Owner@ForgeOps.io",
        password="OwnerStrongPass1!",
        full_name="CLI Owner",
        role=UserRole.APPROVER,
    )
    assert email == "cli-owner@forgeops.io"
    assert role == "approver"

    # Register public operator -> verify logout revokes token, and operator lacks /users & /approve
    client.post(
        "/api/v1/auth/register",
        json={
            "email": "op-rbac@forgeops.io",
            "full_name": "RBAC Operator",
            "password": "OperatorPass1!",
        },
    )
    op_login = client.post(
        "/api/v1/auth/login",
        json={"email": "op-rbac@forgeops.io", "password": "OperatorPass1!"},
    )
    assert op_login.status_code == 200
    op_token = op_login.json()["access_token"]
    op_headers = {"Authorization": f"Bearer {op_token}"}

    # Operator cannot access admin /users endpoint
    assert client.get("/api/v1/users", headers=op_headers).status_code == 403

    # Logout immediately revokes JWT
    logout_res = client.post("/api/v1/auth/logout", headers=op_headers)
    assert logout_res.status_code == 200
    assert client.get("/api/v1/auth/me", headers=op_headers).status_code == 401

    # Provisioned owner/approver logs in and confirms role
    owner_login = client.post(
        "/api/v1/auth/login",
        json={"email": "cli-owner@forgeops.io", "password": "OwnerStrongPass1!"},
    )
    assert owner_login.status_code == 200
    assert owner_login.json()["user"]["role"] == "approver"


def test_bootstrap_demo_viewer_is_strictly_read_only(client, db_session):
    """Bootstrap demo viewer provisions read-only viewer role with mutations blocked 403."""
    from app.core.config import Settings
    from app.services import auth_service

    settings = Settings(
        BOOTSTRAP_VIEWER_EMAIL="recruiter@demo-portfolio.dev",
        BOOTSTRAP_VIEWER_PASSWORD="DemoReview#2026",
        BOOTSTRAP_VIEWER_NAME="Recruiter Sandbox Reviewer",
    )
    auth_service.ensure_bootstrap_viewer(db_session, settings)

    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": "recruiter@demo-portfolio.dev", "password": "DemoReview#2026"},
    )
    assert login_res.status_code == 200
    assert login_res.json()["user"]["role"] == "viewer"
    headers = {"Authorization": f"Bearer {login_res.json()['access_token']}"}

    # Read endpoints allowed
    assert client.get("/api/v1/dashboard/summary", headers=headers).status_code == 200
    assert client.get("/api/v1/workflows", headers=headers).status_code == 200
    assert client.get("/api/v1/approvals", headers=headers).status_code == 200

    # Mutating endpoints blocked cleanly 403
    assert (
        client.post(
            "/api/v1/requests",
            headers=headers,
            json={
                "title": "Blocked viewer write",
                "description": "Viewer cannot mutate requests",
                "category": "incident",
                "priority": "low",
            },
        ).status_code
        == 403
    )
    assert client.get("/api/v1/users", headers=headers).status_code == 403


def test_bootstrap_recovers_gracefully_from_concurrent_worker_integrity_error(
    db_session, monkeypatch
):
    """Multi-worker startup race IntegrityError during bootstrap recovers without crashing."""
    from sqlalchemy.exc import IntegrityError
    from app.core.config import Settings
    from app.core.security import hash_password
    from app.models.user import User
    from app.services import auth_service

    email = "race-viewer@forgeops.io"
    existing = User(
        email=email,
        full_name="Pre-existing Race Winner",
        hashed_password=hash_password("DemoReview#2026"),
        role="operator",
        is_active=True,
    )
    db_session.add(existing)
    db_session.commit()

    real_query = db_session.query
    first_call = {"seen": False}

    class _EmptyOnceQuery:
        def __init__(self, inner):
            self._inner = inner

        def filter(self, *args, **kwargs):
            filtered = self._inner.filter(*args, **kwargs)
            return filtered

        def first(self):
            return None

    # Intercept first User lookup to simulate concurrent worker insert race -> IntegrityError
    def patched_query(*entities, **kwargs):
        q = real_query(*entities, **kwargs)
        if entities and entities[0] is User and not first_call["seen"]:
            first_call["seen"] = True

            class _FakeQuery:
                def filter(self, *a, **kw):
                    return self

                def first(self):
                    return None

            return _FakeQuery()
        return q

    monkeypatch.setattr(db_session, "query", patched_query)

    # Should recover cleanly on IntegrityError, rollback, re-query winner, and sync role to viewer
    auth_service.ensure_bootstrap_viewer(
        db_session,
        Settings(
            BOOTSTRAP_VIEWER_EMAIL=email,
            BOOTSTRAP_VIEWER_PASSWORD="DemoReview#2026",
            BOOTSTRAP_VIEWER_NAME="Recruiter Sandbox Reviewer",
        ),
    )

    monkeypatch.undo()
    winner = db_session.query(User).filter(User.email == email).first()
    assert winner is not None
    assert winner.role == "viewer"
