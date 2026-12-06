"""Operational request management REST endpoints."""

from fastapi import APIRouter, Depends, Header, Query, Response, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import UserRole, get_current_user, require_roles
from app.models.request import (
    OperationalRequest,
    RequestCategory,
    RequestPriority,
    RequestStatus,
)
from app.models.user import User
from app.schemas.audit import AuditLogResponse
from app.schemas.request import (
    PaginatedRequestsResponse,
    RequestCreate,
    RequestResponse,
    RequestUpdate,
)
from app.services import audit_service, request_service

router = APIRouter(prefix="/requests", tags=["Operational Requests"])


@router.post(
    "",
    response_model=RequestResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Submit a new operational request",
)
def submit_request(
    payload: RequestCreate,
    response: Response,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.OPERATOR, UserRole.APPROVER, UserRole.ADMIN)
    ),
) -> OperationalRequest:
    """Submit a new operational request with optional idempotency key support."""
    req, is_replay = request_service.create_request(
        db,
        payload=payload,
        current_user=current_user,
        header_idempotency_key=idempotency_key,
    )
    if is_replay:
        response.status_code = status.HTTP_200_OK
        response.headers["X-Idempotent-Replay"] = "true"
    return req


@router.get(
    "",
    response_model=PaginatedRequestsResponse,
    summary="Search and list operational requests",
)
def list_requests(
    search: str | None = Query(default=None, max_length=200),
    status_filter: RequestStatus | None = Query(default=None, alias="status"),
    category: RequestCategory | None = Query(default=None),
    priority: RequestPriority | None = Query(default=None),
    is_demo: bool | None = Query(default=None),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> PaginatedRequestsResponse:
    """List operational requests with filtering by status, category, priority, and text search."""
    items, total = request_service.list_requests(
        db,
        search=search,
        status_filter=status_filter,
        category=category,
        priority=priority,
        is_demo=is_demo,
        skip=skip,
        limit=limit,
    )
    return PaginatedRequestsResponse(
        items=[RequestResponse.model_validate(item) for item in items],
        total=total,
        skip=skip,
        limit=limit,
    )


@router.get(
    "/{request_id}",
    response_model=RequestResponse,
    summary="Get operational request details",
)
def get_request(
    request_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> OperationalRequest:
    """Return full details and workflow history for a specific request."""
    return request_service.get_request_by_id(db, request_id)


@router.patch(
    "/{request_id}",
    response_model=RequestResponse,
    summary="Update or cancel a submitted request",
)
def update_request(
    request_id: str,
    payload: RequestUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.OPERATOR, UserRole.APPROVER, UserRole.ADMIN)
    ),
) -> OperationalRequest:
    """Modify mutable request fields or cancel while in submitted status."""
    return request_service.update_request(
        db,
        request_id=request_id,
        payload=payload,
        current_user=current_user,
    )


@router.get(
    "/{request_id}/events",
    response_model=list[AuditLogResponse],
    summary="Get audit events for a specific operational request",
)
def get_request_events(
    request_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    """Return immutable audit log records associated with the request."""
    request_service.get_request_by_id(db, request_id)
    items, _ = audit_service.list_audit_logs(
        db,
        resource_type="request",
        resource_id=request_id,
        limit=200,
    )
    return items
