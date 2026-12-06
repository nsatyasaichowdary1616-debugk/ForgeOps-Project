"""Tests for Command Center summary, Observability metrics, and Demo seeder isolation."""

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
        full_name=f"Obs {role.value}",
        password="StrongPassword123!",
        role=role,
    )
    resp = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "StrongPassword123!"},
    )
    assert resp.status_code == 200
    return resp.json()["access_token"]


def test_demo_seed_clear_and_live_scope_separation(
    client: TestClient,
    db_session: Session,
    admin_token: str,
) -> None:
    op_token = _login_as(
        client, db_session, email="obs_op@forgeops.io", role=UserRole.OPERATOR
    )
    admin_headers = {"Authorization": f"Bearer {admin_token}"}
    op_headers = {"Authorization": f"Bearer {op_token}"}

    # Non-admin cannot seed or clear demo data
    forbidden_seed = client.post("/api/v1/demo/seed", headers=op_headers)
    assert forbidden_seed.status_code == 403

    # Create 1 real live request + auto-approved workflow
    live_req_id = client.post(
        "/api/v1/requests",
        json={
            "title": "Live auth-gateway SLO check",
            "description": "Real production verification of auth-gateway latency.",
            "category": "other",
            "priority": "low",
            "target_service": "auth-gateway",
        },
        headers=op_headers,
    ).json()["id"]
    live_wf = client.post(f"/api/v1/requests/{live_req_id}/run", headers=op_headers).json()
    assert live_wf["is_demo"] is False

    # Seed demo data as Admin
    seed_resp = client.post("/api/v1/demo/seed", headers=admin_headers)
    assert seed_resp.status_code == 200
    seed_data = seed_resp.json()
    assert seed_data["seeded"] is True
    assert seed_data["requests_created"] == 4
    assert seed_data["workflows_created"] == 4

    # Idempotent second seed call does not duplicate
    second_seed = client.post("/api/v1/demo/seed", headers=admin_headers)
    assert second_seed.status_code == 200
    assert second_seed.json()["seeded"] is False

    # Dashboard summary distinguishes all vs live vs demo
    dash_all = client.get("/api/v1/dashboard/summary?data_scope=all", headers=op_headers).json()
    assert dash_all["kpis"]["total_workflows"] == 5
    assert dash_all["kpis"]["live_workflow_count"] == 1
    assert dash_all["kpis"]["demo_workflow_count"] == 4
    assert dash_all["kpis"]["pending_approvals"] == 1
    assert len(dash_all["workflow_timeline"]) >= 1
    assert dash_all["system_health"]["database"] == "connected"

    dash_live = client.get("/api/v1/dashboard/summary?data_scope=live", headers=op_headers).json()
    assert dash_live["kpis"]["total_workflows"] == 1
    assert dash_live["kpis"]["pending_approvals"] == 0

    dash_demo = client.get("/api/v1/dashboard/summary?data_scope=demo", headers=op_headers).json()
    assert dash_demo["kpis"]["total_workflows"] == 4
    assert dash_demo["kpis"]["pending_approvals"] == 1

    # Observability metrics endpoint
    obs_resp = client.get("/api/v1/observability/metrics", headers=op_headers)
    assert obs_resp.status_code == 200
    obs_data = obs_resp.json()
    assert obs_data["execution_metrics"]["total_tool_executions"] >= 5
    assert len(obs_data["tool_breakdown"]) >= 2
    assert obs_data["avg_workflow_steps"] > 0

    # Clear demo data preserves the real live request & workflow
    clear_resp = client.delete("/api/v1/demo/clear", headers=admin_headers)
    assert clear_resp.status_code == 200
    assert clear_resp.json()["requests_deleted"] == 4
    assert clear_resp.json()["workflows_deleted"] == 4

    dash_after = client.get("/api/v1/dashboard/summary?data_scope=all", headers=op_headers).json()
    assert dash_after["kpis"]["total_workflows"] == 1
    assert dash_after["kpis"]["live_workflow_count"] == 1
    assert dash_after["kpis"]["demo_workflow_count"] == 0
