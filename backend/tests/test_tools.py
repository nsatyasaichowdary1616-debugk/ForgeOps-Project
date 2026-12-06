"""Tests for Tool Execution Center: allowlist, RBAC, 6 tools, idempotency, telemetry."""

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.security import UserRole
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
        full_name=f"Tool {role.value}",
        password="StrongPassword123!",
        role=role,
    )
    resp = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "StrongPassword123!"},
    )
    assert resp.status_code == 200
    return resp.json()["access_token"]


def test_tool_catalog_and_read_tools(
    client: TestClient,
    db_session: Session,
) -> None:
    op_token = _login_as(
        client, db_session, email="toolop@forgeops.io", role=UserRole.OPERATOR
    )
    headers = {"Authorization": f"Bearer {op_token}"}

    catalog = client.get("/api/v1/tools", headers=headers)
    assert catalog.status_code == 200
    names = {item["name"] for item in catalog.json()}
    assert names == {
        "service_health_check",
        "application_log_search",
        "operational_status_check",
        "incident_ticket_create",
        "incident_ticket_update",
        "notification_dispatch",
    }

    # 1. Service health check
    health_resp = client.post(
        "/api/v1/tools/service_health_check/execute",
        json={"arguments": {"service_name": "payments-api"}},
        headers=headers,
    )
    assert health_resp.status_code == 200
    assert health_resp.json()["status"] == "success"
    assert health_resp.json()["result"]["status"] == "degraded"

    # 2. Application log search
    logs_resp = client.post(
        "/api/v1/tools/application_log_search/execute",
        json={"arguments": {"service_name": "payments-api", "level": "ERROR"}},
        headers=headers,
    )
    assert logs_resp.status_code == 200
    assert logs_resp.json()["result"]["match_count"] >= 1

    # 3. Operational status check
    ops_resp = client.post(
        "/api/v1/tools/operational_status_check/execute",
        json={"arguments": {"environment": "production"}},
        headers=headers,
    )
    assert ops_resp.status_code == 200
    assert ops_resp.json()["result"]["services_total"] >= 5


def test_tool_allowlist_and_rbac_enforcement(
    client: TestClient,
    db_session: Session,
) -> None:
    viewer_token = _login_as(
        client, db_session, email="toolviewer@forgeops.io", role=UserRole.VIEWER
    )
    op_token = _login_as(
        client, db_session, email="toolop2@forgeops.io", role=UserRole.OPERATOR
    )

    # Non-allowlisted arbitrary tool is rejected with 404
    unknown_resp = client.post(
        "/api/v1/tools/shell_exec/execute",
        json={"arguments": {"cmd": "whoami"}},
        headers={"Authorization": f"Bearer {op_token}"},
    )
    assert unknown_resp.status_code == 404

    # Viewer cannot execute even read-only tools directly
    viewer_resp = client.post(
        "/api/v1/tools/service_health_check/execute",
        json={"arguments": {"service_name": "auth-gateway"}},
        headers={"Authorization": f"Bearer {viewer_token}"},
    )
    assert viewer_resp.status_code == 403

    # Operator cannot directly execute state-changing WRITE tools without approval/approver role
    op_write_resp = client.post(
        "/api/v1/tools/notification_dispatch/execute",
        json={
            "arguments": {
                "channel": "slack",
                "recipient": "#sre-alerts",
                "subject": "Test alert",
                "message": "Unauthorized direct write test",
            }
        },
        headers={"Authorization": f"Bearer {op_token}"},
    )
    assert op_write_resp.status_code == 403


def test_write_tools_ticket_lifecycle_idempotency_and_failures(
    client: TestClient,
    db_session: Session,
) -> None:
    approver_token = _login_as(
        client, db_session, email="toolapprover@forgeops.io", role=UserRole.APPROVER
    )
    headers = {"Authorization": f"Bearer {approver_token}"}

    # 4. Incident ticket create with Idempotency-Key
    create_payload = {
        "arguments": {
            "title": "Payments gateway 502 spike",
            "description": "Investigating upstream stripe-gateway timeouts on payments-api.",
            "service_name": "payments-api",
            "severity": "critical",
        }
    }
    create_resp = client.post(
        "/api/v1/tools/incident_ticket_create/execute",
        json=create_payload,
        headers={**headers, "Idempotency-Key": "idem-ticket-001"},
    )
    assert create_resp.status_code == 200
    exec_data = create_resp.json()
    assert exec_data["status"] == "success"
    ticket_number = exec_data["result"]["ticket_number"]
    assert ticket_number.startswith("INC-")

    # Idempotent replay returns exact same execution & ticket without duplication
    replay_resp = client.post(
        "/api/v1/tools/incident_ticket_create/execute",
        json=create_payload,
        headers={**headers, "Idempotency-Key": "idem-ticket-001"},
    )
    assert replay_resp.status_code == 200
    assert replay_resp.headers.get("X-Idempotent-Replay") == "true"
    assert replay_resp.json()["id"] == exec_data["id"]

    # 5. Incident ticket update
    update_resp = client.post(
        "/api/v1/tools/incident_ticket_update/execute",
        json={
            "arguments": {
                "ticket_number": ticket_number,
                "status": "mitigated",
                "resolution_note": "Increased connection pool timeout and drained unhealthy pod.",
            }
        },
        headers=headers,
    )
    assert update_resp.status_code == 200
    assert update_resp.json()["result"]["status"] == "mitigated"

    # Non-existent ticket records a failed ToolExecution gracefully
    missing_resp = client.post(
        "/api/v1/tools/incident_ticket_update/execute",
        json={
            "arguments": {
                "ticket_number": "INC-DOESNOTEXIST",
                "status": "resolved",
            }
        },
        headers=headers,
    )
    assert missing_resp.status_code == 200
    assert missing_resp.json()["status"] == "failed"
    assert "not found" in missing_resp.json()["error_message"].lower()

    # 6. Notification dispatch
    notify_resp = client.post(
        "/api/v1/tools/notification_dispatch/execute",
        json={
            "arguments": {
                "channel": "slack",
                "recipient": "#incident-response",
                "subject": f"{ticket_number} mitigated",
                "message": "Payments API mitigated and under observation.",
                "severity": "warning",
            }
        },
        headers=headers,
    )
    assert notify_resp.status_code == 200
    assert notify_resp.json()["result"]["delivered"] is True

    # Verify incidents & executions listing
    incidents_resp = client.get("/api/v1/tools/incidents", headers=headers)
    assert incidents_resp.status_code == 200
    assert len(incidents_resp.json()) == 1
    assert incidents_resp.json()[0]["ticket_number"] == ticket_number

    execs_resp = client.get("/api/v1/tools/executions", headers=headers)
    assert execs_resp.status_code == 200
    assert execs_resp.json()["total"] == 4
