"""Tests for authentication, JWT validation, password security, and RBAC."""

from fastapi.testclient import TestClient


def test_register_and_login_flow(client: TestClient) -> None:
    reg_resp = client.post(
        "/api/v1/auth/register",
        json={
            "email": "Operator@ForgeOps.io",
            "full_name": "Alex Operator",
            "password": "StrongPassword123!",
        },
    )
    assert reg_resp.status_code == 201
    user_data = reg_resp.json()
    assert user_data["email"] == "operator@forgeops.io"
    assert user_data["role"] == "operator"
    assert "hashed_password" not in user_data

    # Duplicate registration should fail with 409
    dup_resp = client.post(
        "/api/v1/auth/register",
        json={
            "email": "operator@forgeops.io",
            "full_name": "Duplicate",
            "password": "StrongPassword123!",
        },
    )
    assert dup_resp.status_code == 409

    # Login JSON endpoint
    login_resp = client.post(
        "/api/v1/auth/login",
        json={
            "email": "operator@forgeops.io",
            "password": "StrongPassword123!",
        },
    )
    assert login_resp.status_code == 200
    token_data = login_resp.json()
    assert token_data["token_type"] == "bearer"
    token = token_data["access_token"]

    # Authenticated /me check
    me_resp = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert me_resp.status_code == 200
    assert me_resp.json()["email"] == "operator@forgeops.io"


def test_oauth2_form_token_and_invalid_credentials(client: TestClient) -> None:
    client.post(
        "/api/v1/auth/register",
        json={
            "email": "viewer@forgeops.io",
            "full_name": "Val Viewer",
            "password": "StrongPassword123!",
        },
    )

    bad_resp = client.post(
        "/api/v1/auth/login",
        json={"email": "viewer@forgeops.io", "password": "WrongPassword"},
    )
    assert bad_resp.status_code == 401

    form_resp = client.post(
        "/api/v1/auth/token",
        data={"username": "viewer@forgeops.io", "password": "StrongPassword123!"},
    )
    assert form_resp.status_code == 200
    assert "access_token" in form_resp.json()


def test_rbac_blocks_non_admin_and_allows_admin(
    client: TestClient,
    admin_token: str,
) -> None:
    # Self-registered operator cannot access admin user-management routes
    reg_resp = client.post(
        "/api/v1/auth/register",
        json={
            "email": "regular@forgeops.io",
            "full_name": "Regular User",
            "password": "StrongPassword123!",
        },
    )
    user_id = reg_resp.json()["id"]

    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": "regular@forgeops.io", "password": "StrongPassword123!"},
    )
    operator_token = login_resp.json()["access_token"]

    forbidden_resp = client.get(
        "/api/v1/users",
        headers={"Authorization": f"Bearer {operator_token}"},
    )
    assert forbidden_resp.status_code == 403

    # Unauthenticated request fails with 401
    unauth_resp = client.get("/api/v1/users")
    assert unauth_resp.status_code == 401

    # Admin can list users, create an approver, promote/demote, and deactivate
    list_resp = client.get(
        "/api/v1/users",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert list_resp.status_code == 200
    assert len(list_resp.json()) >= 2

    role_resp = client.patch(
        f"/api/v1/users/{user_id}/role",
        json={"role": "approver"},
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert role_resp.status_code == 200
    assert role_resp.json()["role"] == "approver"

    deactivate_resp = client.patch(
        f"/api/v1/users/{user_id}/status",
        json={"is_active": False},
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert deactivate_resp.status_code == 200
    assert deactivate_resp.json()["is_active"] is False

    # Deactivated user can no longer log in or use existing token
    blocked_login = client.post(
        "/api/v1/auth/login",
        json={"email": "regular@forgeops.io", "password": "StrongPassword123!"},
    )
    assert blocked_login.status_code == 403

    blocked_me = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {operator_token}"},
    )
    assert blocked_me.status_code == 401


def test_admin_create_user_and_self_protection(
    client: TestClient,
    admin_token: str,
) -> None:
    create_resp = client.post(
        "/api/v1/users",
        json={
            "email": "approver@forgeops.io",
            "full_name": "Pat Approver",
            "password": "StrongPassword123!",
            "role": "approver",
        },
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert create_resp.status_code == 201
    assert create_resp.json()["role"] == "approver"

    me_resp = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    admin_id = me_resp.json()["id"]

    # Admin cannot demote or deactivate themselves
    self_demote = client.patch(
        f"/api/v1/users/{admin_id}/role",
        json={"role": "operator"},
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert self_demote.status_code == 400

    self_disable = client.patch(
        f"/api/v1/users/{admin_id}/status",
        json={"is_active": False},
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert self_disable.status_code == 400
