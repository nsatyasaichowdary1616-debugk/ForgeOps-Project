"""Tests for operational request management, idempotency, RBAC, and audit logs."""

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.security import UserRole
from app.services import auth_service


def _login_user(
    client: TestClient,
    db_session: Session,
    *,
    email: str,
    role: UserRole,
) -> str:
    auth_service.create_user(
        db_session,
        email=email,
        full_name=f"User {role.value}",
        password="StrongPassword123!",
        role=role,
    )
    resp = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "StrongPassword123!"},
    )
    assert resp.status_code == 200
    return resp.json()["access_token"]


def test_submit_request_idempotency_and_audit_trail(
    client: TestClient,
    db_session: Session,
) -> None:
    operator_token = _login_user(
        client, db_session, email="op1@forgeops.io", role=UserRole.OPERATOR
    )
    headers = {
        "Authorization": f"Bearer {operator_token}",
        "Idempotency-Key": "idem-payments-502-001",
    }

    payload = {
        "title": "Elevated 502 errors on payments-api",
        "description": "Payments gateway returning intermittent 502 Bad Gateway after deploy v2.14.0.",
        "category": "incident",
        "priority": "critical",
        "target_service": "payments-api",
    }
    create_resp = client.post("/api/v1/requests", json=payload, headers=headers)
    assert create_resp.status_code == 201
    created = create_resp.json()
    assert created["request_code"].startswith("REQ-")
    assert created["status"] == "submitted"
    assert created["priority"] == "critical"
    assert created["target_service"] == "payments-api"
    assert created["is_demo"] is False
    assert created["ai_summary"] is None
    assert len(created["workflow_history"]) == 1

    # Replay with same Idempotency-Key returns same record without duplicating
    replay_resp = client.post("/api/v1/requests", json=payload, headers=headers)
    assert replay_resp.status_code == 200
    assert replay_resp.headers.get("X-Idempotent-Replay") == "true"
    assert replay_resp.json()["id"] == created["id"]

    # Check request-specific audit events
    events_resp = client.get(
        f"/api/v1/requests/{created['id']}/events",
        headers={"Authorization": f"Bearer {operator_token}"},
    )
    assert events_resp.status_code == 200
    event_types = [ev["event_type"] for ev in events_resp.json()]
    assert "request.created" in event_types
    assert "request.idempotent_replay" in event_types


def test_search_filter_and_viewer_rbac(
    client: TestClient,
    db_session: Session,
) -> None:
    op_token = _login_user(
        client, db_session, email="op2@forgeops.io", role=UserRole.OPERATOR
    )
    viewer_token = _login_user(
        client, db_session, email="viewer2@forgeops.io", role=UserRole.VIEWER
    )

    client.post(
        "/api/v1/requests",
        json={
            "title": "Database connection pool exhaustion",
            "description": "Primary read replica pool reached 98% saturation during batch job.",
            "category": "infrastructure",
            "priority": "high",
            "target_service": "postgres-orders",
        },
        headers={"Authorization": f"Bearer {op_token}"},
    )
    client.post(
        "/api/v1/requests",
        json={
            "title": "Provision read-only VPN access for auditor",
            "description": "Temporary SOC2 audit window access request for Q4 external reviewer.",
            "category": "access",
            "priority": "low",
            "target_service": "vpn-gateway",
        },
        headers={"Authorization": f"Bearer {op_token}"},
    )

    # Viewer cannot submit requests
    forbidden_create = client.post(
        "/api/v1/requests",
        json={
            "title": "Should be blocked",
            "description": "Viewers have read-only access and cannot create requests.",
            "category": "other",
            "priority": "low",
        },
        headers={"Authorization": f"Bearer {viewer_token}"},
    )
    assert forbidden_create.status_code == 403

    # Viewer can search and filter requests
    search_resp = client.get(
        "/api/v1/requests?search=saturation&category=infrastructure",
        headers={"Authorization": f"Bearer {viewer_token}"},
    )
    assert search_resp.status_code == 200
    data = search_resp.json()
    assert data["total"] == 1
    assert data["items"][0]["target_service"] == "postgres-orders"


def test_update_cancel_ownership_and_audit_query(
    client: TestClient,
    db_session: Session,
    admin_token: str,
) -> None:
    op_a_token = _login_user(
        client, db_session, email="opa@forgeops.io", role=UserRole.OPERATOR
    )
    op_b_token = _login_user(
        client, db_session, email="opb@forgeops.io", role=UserRole.OPERATOR
    )

    create_resp = client.post(
        "/api/v1/requests",
        json={
            "title": "Rotate expiring TLS certificate on edge-proxy",
            "description": "Certificate expires in 72 hours on edge-proxy-eu-west.",
            "category": "security",
            "priority": "medium",
            "target_service": "edge-proxy",
        },
        headers={"Authorization": f"Bearer {op_a_token}"},
    )
    req_id = create_resp.json()["id"]

    # Operator B cannot modify Operator A's request
    other_patch = client.patch(
        f"/api/v1/requests/{req_id}",
        json={"priority": "high"},
        headers={"Authorization": f"Bearer {op_b_token}"},
    )
    assert other_patch.status_code == 403

    # Owner can escalate priority
    owner_patch = client.patch(
        f"/api/v1/requests/{req_id}",
        json={"priority": "high"},
        headers={"Authorization": f"Bearer {op_a_token}"},
    )
    assert owner_patch.status_code == 200
    assert owner_patch.json()["priority"] == "high"
    assert len(owner_patch.json()["workflow_history"]) == 2

    # Admin can cancel the request
    cancel_resp = client.patch(
        f"/api/v1/requests/{req_id}",
        json={"cancel": True, "reason": "Duplicate of automated renewal."},
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert cancel_resp.status_code == 200
    assert cancel_resp.json()["status"] == "cancelled"

    # Cancelled request cannot be modified again
    post_cancel = client.patch(
        f"/api/v1/requests/{req_id}",
        json={"priority": "low"},
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert post_cancel.status_code == 409

    # Audit logs endpoint records logins and request lifecycle events
    audit_resp = client.get(
        "/api/v1/audit-logs?resource_type=request",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert audit_resp.status_code == 200
    audit_data = audit_resp.json()
    assert audit_data["total"] >= 3
    events = {item["event_type"] for item in audit_data["items"]}
    assert {"request.created", "request.updated", "request.cancelled"}.issubset(events)
