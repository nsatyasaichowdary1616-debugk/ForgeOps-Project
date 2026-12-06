"""Admin-only user and RBAC management endpoints."""

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import UserRole, require_roles
from app.models.user import User
from app.schemas.auth import (
    AdminCreateUserRequest,
    UserResponse,
    UserRoleUpdateRequest,
    UserStatusUpdateRequest,
)
from app.services import auth_service

router = APIRouter(prefix="/users", tags=["Users & RBAC"])


@router.get(
    "",
    response_model=list[UserResponse],
    summary="List platform users (Admin only)",
)
def list_users(
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.ADMIN)),
) -> list[User]:
    """Return paginated users for administrative governance."""
    return auth_service.list_users(db, skip=skip, limit=limit)


@router.post(
    "",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a user with explicit role (Admin only)",
)
def admin_create_user(
    payload: AdminCreateUserRequest,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.ADMIN)),
) -> User:
    """Provision a user account with any RBAC role."""
    return auth_service.create_user(
        db,
        email=payload.email,
        full_name=payload.full_name,
        password=payload.password,
        role=payload.role,
    )


@router.patch(
    "/{user_id}/role",
    response_model=UserResponse,
    summary="Update user RBAC role (Admin only)",
)
def update_role(
    user_id: str,
    payload: UserRoleUpdateRequest,
    db: Session = Depends(get_db),
    acting_admin: User = Depends(require_roles(UserRole.ADMIN)),
) -> User:
    """Change a user's RBAC role."""
    return auth_service.update_user_role(
        db,
        target_user_id=user_id,
        new_role=payload.role,
        acting_admin=acting_admin,
    )


@router.patch(
    "/{user_id}/status",
    response_model=UserResponse,
    summary="Activate or deactivate user account (Admin only)",
)
def update_status(
    user_id: str,
    payload: UserStatusUpdateRequest,
    db: Session = Depends(get_db),
    acting_admin: User = Depends(require_roles(UserRole.ADMIN)),
) -> User:
    """Enable or disable a user account."""
    return auth_service.update_user_status(
        db,
        target_user_id=user_id,
        is_active=payload.is_active,
        acting_admin=acting_admin,
    )
