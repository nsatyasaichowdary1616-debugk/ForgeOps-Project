"""Service layer for immutable audit logging and querying."""

from typing import Any

from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.models.audit import AuditLog
from app.observability.logging import request_id_ctx


def record_event(
    db: Session,
    *,
    event_type: str,
    resource_type: str,
    resource_id: str | None = None,
    actor_id: str | None = None,
    actor_email: str | None = None,
    actor_type: str = "user",
    status: str = "success",
    details: dict[str, Any] | None = None,
    commit: bool = True,
) -> AuditLog:
    """Persist an immutable audit log entry."""
    corr_id = request_id_ctx.get("-")
    entry = AuditLog(
        actor_id=actor_id,
        actor_email=actor_email,
        actor_type=actor_type,
        event_type=event_type,
        resource_type=resource_type,
        resource_id=resource_id,
        status=status,
        details=details or {},
        correlation_id=None if corr_id == "-" else corr_id,
    )
    db.add(entry)
    if commit:
        db.commit()
        db.refresh(entry)
    return entry


def list_audit_logs(
    db: Session,
    *,
    event_type: str | None = None,
    resource_type: str | None = None,
    resource_id: str | None = None,
    actor_type: str | None = None,
    status: str | None = None,
    search: str | None = None,
    skip: int = 0,
    limit: int = 50,
) -> tuple[list[AuditLog], int]:
    """Query audit logs with filters and pagination."""
    query = db.query(AuditLog)

    if event_type:
        query = query.filter(AuditLog.event_type == event_type)
    if resource_type:
        query = query.filter(AuditLog.resource_type == resource_type)
    if resource_id:
        query = query.filter(AuditLog.resource_id == resource_id)
    if actor_type:
        query = query.filter(AuditLog.actor_type == actor_type)
    if status:
        query = query.filter(AuditLog.status == status)
    if search:
        cleaned_search = (
            search.strip()
            .replace("\\", "\\\\")
            .replace("%", "\\%")
            .replace("_", "\\_")
        )
        pattern = f"%{cleaned_search}%"
        query = query.filter(
            or_(
                AuditLog.event_type.ilike(pattern, escape="\\"),
                AuditLog.actor_email.ilike(pattern, escape="\\"),
                AuditLog.resource_id.ilike(pattern, escape="\\"),
            )
        )

    total = query.count()
    items = (
        query.order_by(AuditLog.created_at.desc())
        .offset(skip)
        .limit(limit)
        .all()
    )
    return items, total
