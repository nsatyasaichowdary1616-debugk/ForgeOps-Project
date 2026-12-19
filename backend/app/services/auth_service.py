"""Authentication, user provisioning, and RBAC management service."""

import logging

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.security import (
    UserRole,
    create_access_token,
    hash_password,
    verify_password,
)
from app.models.user import User
from app.services import audit_service

logger = logging.getLogger("forgeops.auth")


def _normalize_email(email: str) -> str:
    return email.strip().lower()


def create_user(
    db: Session,
    *,
    email: str,
    full_name: str,
    password: str,
    role: UserRole = UserRole.OPERATOR,
) -> User:
    """Create a new user after checking email uniqueness."""
    normalized_email = _normalize_email(email)
    existing = db.query(User).filter(User.email == normalized_email).first()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A user with this email address already exists.",
        )

    user = User(
        email=normalized_email,
        full_name=full_name.strip(),
        hashed_password=hash_password(password),
        role=role.value,
        is_active=True,
    )
    db.add(user)
    db.flush()
    audit_service.record_event(
        db,
        event_type="user.provisioned",
        resource_type="user",
        resource_id=user.id,
        actor_id=user.id,
        actor_email=user.email,
        details={"role": user.role},
        commit=False,
    )
    db.commit()
    db.refresh(user)
    logger.info("Provisioned user id=%s role=%s", user.id, user.role)
    return user


def authenticate_user(db: Session, *, email: str, password: str) -> tuple[User, str]:
    """Validate credentials and issue a signed JWT access token."""
    normalized_email = _normalize_email(email)
    user = db.query(User).filter(User.email == normalized_email).first()

    if user is None or not verify_password(password, user.hashed_password):
        logger.warning("Failed authentication attempt for email=%s", normalized_email)
        audit_service.record_event(
            db,
            event_type="auth.login_failed",
            resource_type="user",
            resource_id=user.id if user else None,
            actor_id=user.id if user else None,
            actor_email=normalized_email,
            status="failure",
            details={"reason": "invalid_credentials"},
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user.is_active:
        logger.warning("Blocked login for inactive user id=%s", user.id)
        audit_service.record_event(
            db,
            event_type="auth.login_blocked",
            resource_type="user",
            resource_id=user.id,
            actor_id=user.id,
            actor_email=user.email,
            status="denied",
            details={"reason": "inactive_account"},
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is deactivated. Contact an administrator.",
        )

    token = create_access_token(subject=user.id, role=user.role)
    audit_service.record_event(
        db,
        event_type="auth.login",
        resource_type="user",
        resource_id=user.id,
        actor_id=user.id,
        actor_email=user.email,
        details={"role": user.role},
    )
    logger.info("Authenticated user id=%s role=%s", user.id, user.role)
    return user, token


def list_users(db: Session, *, skip: int = 0, limit: int = 50) -> list[User]:
    """Return paginated list of platform users."""
    return (
        db.query(User)
        .order_by(User.created_at.desc())
        .offset(skip)
        .limit(limit)
        .all()
    )


def get_user_by_id(db: Session, user_id: str) -> User:
    """Retrieve a user by ID or raise 404."""
    user = db.query(User).filter(User.id == user_id).first()
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found.",
        )
    return user


def update_user_role(
    db: Session,
    *,
    target_user_id: str,
    new_role: UserRole,
    acting_admin: User,
) -> User:
    """Update a user's RBAC role with self-demotion protection."""
    user = get_user_by_id(db, target_user_id)
    if user.id == acting_admin.id and new_role != UserRole.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Administrators cannot demote their own active role.",
        )

    previous_role = user.role
    user.role = new_role.value
    audit_service.record_event(
        db,
        event_type="user.role_updated",
        resource_type="user",
        resource_id=user.id,
        actor_id=acting_admin.id,
        actor_email=acting_admin.email,
        details={"previous_role": previous_role, "new_role": user.role},
        commit=False,
    )
    db.commit()
    db.refresh(user)
    logger.info(
        "Updated role for user=%s to role=%s by admin=%s",
        user.id,
        user.role,
        acting_admin.id,
    )
    return user


def update_user_status(
    db: Session,
    *,
    target_user_id: str,
    is_active: bool,
    acting_admin: User,
) -> User:
    """Activate or deactivate a user account with self-lockout protection."""
    user = get_user_by_id(db, target_user_id)
    if user.id == acting_admin.id and not is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Administrators cannot deactivate their own account.",
        )

    user.is_active = is_active
    audit_service.record_event(
        db,
        event_type="user.status_updated",
        resource_type="user",
        resource_id=user.id,
        actor_id=acting_admin.id,
        actor_email=acting_admin.email,
        details={"is_active": user.is_active},
        commit=False,
    )
    db.commit()
    db.refresh(user)
    logger.info(
        "Updated active status for user=%s to is_active=%s by admin=%s",
        user.id,
        user.is_active,
        acting_admin.id,
    )
    return user


def _sync_existing_bootstrap_user(
    db: Session,
    *,
    existing: User,
    normalized: str,
    cleaned_password: str,
    role: UserRole,
) -> None:
    changed = False
    previous_role = existing.role
    if existing.role != role.value:
        existing.role = role.value
        changed = True
    if not existing.is_active:
        existing.is_active = True
        changed = True
    if not verify_password(cleaned_password, existing.hashed_password):
        existing.hashed_password = hash_password(cleaned_password)
        changed = True
    if changed:
        audit_service.record_event(
            db,
            event_type="user.bootstrap_role_synced",
            resource_type="user",
            resource_id=existing.id,
            actor_type="system",
            actor_email=normalized,
            details={"previous_role": previous_role, "new_role": role.value},
            commit=False,
        )
        db.commit()
        logger.info(
            "Synchronized bootstrap %s privileges for existing email=%s",
            role.value,
            normalized,
        )


def _ensure_bootstrap_role(
    db: Session,
    *,
    email: str,
    password: str,
    full_name: str,
    role: UserRole,
) -> None:
    from sqlalchemy.exc import IntegrityError

    normalized = _normalize_email(email)
    cleaned_password = password.strip()
    if not normalized or not cleaned_password:
        return

    existing = db.query(User).filter(User.email == normalized).first()
    if existing is not None:
        _sync_existing_bootstrap_user(
            db,
            existing=existing,
            normalized=normalized,
            cleaned_password=cleaned_password,
            role=role,
        )
        return

    user = User(
        email=normalized,
        full_name=full_name.strip() or f"ForgeOps {role.value.title()}",
        hashed_password=hash_password(cleaned_password),
        role=role.value,
        is_active=True,
    )
    try:
        db.add(user)
        db.flush()
        audit_service.record_event(
            db,
            event_type="user.bootstrapped",
            resource_type="user",
            resource_id=user.id,
            actor_type="system",
            actor_email=normalized,
            details={"role": role.value},
            commit=False,
        )
        db.commit()
        logger.info("Bootstrapped initial %s user email=%s", role.value, normalized)
    except IntegrityError:
        # Another worker inserted the same bootstrap user concurrently on startup.
        db.rollback()
        winner = db.query(User).filter(User.email == normalized).first()
        if winner is None:
            raise
        _sync_existing_bootstrap_user(
            db,
            existing=winner,
            normalized=normalized,
            cleaned_password=cleaned_password,
            role=role,
        )


def ensure_bootstrap_admin(db: Session, settings: Settings) -> None:
    """Seed initial admin user if configured via environment and missing."""
    _ensure_bootstrap_role(
        db,
        email=settings.BOOTSTRAP_ADMIN_EMAIL,
        password=settings.BOOTSTRAP_ADMIN_PASSWORD,
        full_name=settings.BOOTSTRAP_ADMIN_NAME or "ForgeOps Platform Admin",
        role=UserRole.ADMIN,
    )


def ensure_bootstrap_approver(db: Session, settings: Settings) -> None:
    """Seed initial approver user if configured via environment and missing."""
    _ensure_bootstrap_role(
        db,
        email=settings.BOOTSTRAP_APPROVER_EMAIL,
        password=settings.BOOTSTRAP_APPROVER_PASSWORD,
        full_name=settings.BOOTSTRAP_APPROVER_NAME or "ForgeOps Change Approver",
        role=UserRole.APPROVER,
    )


def ensure_bootstrap_viewer(db: Session, settings: Settings) -> None:
    """Seed read-only demo viewer user if configured via environment."""
    _ensure_bootstrap_role(
        db,
        email=settings.BOOTSTRAP_VIEWER_EMAIL,
        password=settings.BOOTSTRAP_VIEWER_PASSWORD,
        full_name=settings.BOOTSTRAP_VIEWER_NAME or "Recruiter Sandbox Reviewer",
        role=UserRole.VIEWER,
    )
