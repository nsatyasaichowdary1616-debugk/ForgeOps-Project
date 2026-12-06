"""Audit log inspection endpoints."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.user import User
from app.schemas.audit import AuditLogResponse, PaginatedAuditLogsResponse
from app.services import audit_service

router = APIRouter(prefix="/audit-logs", tags=["Audit & Observability"])


@router.get(
    "",
    response_model=PaginatedAuditLogsResponse,
    summary="Query immutable platform audit logs",
)
def list_audit_logs(
    event_type: str | None = Query(default=None),
    resource_type: str | None = Query(default=None),
    resource_id: str | None = Query(default=None),
    actor_type: str | None = Query(default=None),
    status: str | None = Query(default=None),
    search: str | None = Query(default=None, max_length=200),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> PaginatedAuditLogsResponse:
    """Return filtered, paginated audit log entries."""
    items, total = audit_service.list_audit_logs(
        db,
        event_type=event_type,
        resource_type=resource_type,
        resource_id=resource_id,
        actor_type=actor_type,
        status=status,
        search=search,
        skip=skip,
        limit=limit,
    )
    return PaginatedAuditLogsResponse(
        items=[AuditLogResponse.model_validate(item) for item in items],
        total=total,
        skip=skip,
        limit=limit,
    )
