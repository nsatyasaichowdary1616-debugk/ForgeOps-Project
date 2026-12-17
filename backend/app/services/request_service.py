"""Business logic for operational request submission, filtering, and lifecycle."""

from datetime import datetime, timezone
import logging
import uuid

from fastapi import HTTPException, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.core.security import UserRole
from app.models.request import (
    OperationalRequest,
    RequestCategory,
    RequestPriority,
    RequestStatus,
)
from app.models.user import User
from app.schemas.request import RequestCreate, RequestUpdate
from app.services import audit_service

logger = logging.getLogger("forgeops.requests")


def _generate_request_code() -> str:
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d")
    suffix = uuid.uuid4().hex[:6].upper()
    return f"REQ-{stamp}-{suffix}"


def _history_entry(status_value: str, actor: str, note: str) -> dict:
    return {
        "status": status_value,
        "actor": actor,
        "note": note,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


def create_request(
    db: Session,
    *,
    payload: RequestCreate,
    current_user: User,
    header_idempotency_key: str | None = None,
) -> tuple[OperationalRequest, bool]:
    """Create an operational request, honoring idempotency keys per submitter.

    Returns `(request_obj, is_idempotent_replay)`.
    """
    idem_key = (header_idempotency_key or payload.idempotency_key or "").strip() or None
    if idem_key:
        existing = (
            db.query(OperationalRequest)
            .filter(
                OperationalRequest.submitted_by == current_user.id,
                OperationalRequest.idempotency_key == idem_key,
            )
            .first()
        )
        if existing is not None:
            audit_service.record_event(
                db,
                event_type="request.idempotent_replay",
                resource_type="request",
                resource_id=existing.id,
                actor_id=current_user.id,
                actor_email=current_user.email,
                details={"request_code": existing.request_code, "idempotency_key": idem_key},
            )
            return existing, True

    target_service = payload.target_service.strip() if payload.target_service else None
    request_obj = OperationalRequest(
        request_code=_generate_request_code(),
        title=payload.title.strip(),
        description=payload.description.strip(),
        category=payload.category.value,
        priority=payload.priority.value,
        status=RequestStatus.SUBMITTED.value,
        target_service=target_service,
        ai_summary=None,
        workflow_history=[
            _history_entry(
                RequestStatus.SUBMITTED.value,
                current_user.email,
                "Operational request submitted.",
            )
        ],
        idempotency_key=idem_key,
        is_demo=False,
        submitted_by=current_user.id,
    )
    db.add(request_obj)
    db.flush()

    audit_service.record_event(
        db,
        event_type="request.created",
        resource_type="request",
        resource_id=request_obj.id,
        actor_id=current_user.id,
        actor_email=current_user.email,
        details={
            "request_code": request_obj.request_code,
            "category": request_obj.category,
            "priority": request_obj.priority,
            "target_service": request_obj.target_service,
        },
        commit=False,
    )
    db.commit()
    db.refresh(request_obj)
    logger.info("Created request %s (%s)", request_obj.request_code, request_obj.id)
    return request_obj, False


def list_requests(
    db: Session,
    *,
    search: str | None = None,
    status_filter: RequestStatus | None = None,
    category: RequestCategory | None = None,
    priority: RequestPriority | None = None,
    is_demo: bool | None = None,
    skip: int = 0,
    limit: int = 50,
) -> tuple[list[OperationalRequest], int]:
    """List operational requests with search, filters, and pagination."""
    query = db.query(OperationalRequest)

    if status_filter is not None:
        query = query.filter(OperationalRequest.status == status_filter.value)
    if category is not None:
        query = query.filter(OperationalRequest.category == category.value)
    if priority is not None:
        query = query.filter(OperationalRequest.priority == priority.value)
    if is_demo is not None:
        query = query.filter(OperationalRequest.is_demo == is_demo)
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
                OperationalRequest.request_code.ilike(pattern, escape="\\"),
                OperationalRequest.title.ilike(pattern, escape="\\"),
                OperationalRequest.description.ilike(pattern, escape="\\"),
                OperationalRequest.target_service.ilike(pattern, escape="\\"),
            )
        )

    total = query.count()
    items = (
        query.order_by(OperationalRequest.created_at.desc())
        .offset(skip)
        .limit(limit)
        .all()
    )
    return items, total


def get_request_by_id(db: Session, request_id: str) -> OperationalRequest:
    """Retrieve an operational request by ID or raise 404."""
    req = db.query(OperationalRequest).filter(OperationalRequest.id == request_id).first()
    if req is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Operational request not found.",
        )
    return req


def update_request(
    db: Session,
    *,
    request_id: str,
    payload: RequestUpdate,
    current_user: User,
) -> OperationalRequest:
    """Update metadata or cancel a request while still in submitted state."""
    req = get_request_by_id(db, request_id)

    # Non-admins can only update/cancel their own requests.
    if current_user.role != UserRole.ADMIN.value and req.submitted_by != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You may only modify operational requests that you submitted.",
        )

    if req.status != RequestStatus.SUBMITTED.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot modify request in '{req.status}' status.",
        )

    changes: dict[str, object] = {}
    history = list(req.workflow_history or [])

    if payload.category is not None and payload.category.value != req.category:
        req.category = payload.category.value
        changes["category"] = req.category

    if payload.priority is not None and payload.priority.value != req.priority:
        req.priority = payload.priority.value
        changes["priority"] = req.priority

    if payload.target_service is not None:
        cleaned_target = payload.target_service.strip() or None
        if cleaned_target != req.target_service:
            req.target_service = cleaned_target
            changes["target_service"] = cleaned_target

    if payload.cancel:
        req.status = RequestStatus.CANCELLED.value
        changes["status"] = RequestStatus.CANCELLED.value
        note = payload.reason.strip() if payload.reason else "Cancelled by requester."
        history.append(_history_entry(RequestStatus.CANCELLED.value, current_user.email, note))
    elif changes:
        history.append(
            _history_entry(
                req.status,
                current_user.email,
                f"Updated request attributes: {', '.join(sorted(changes.keys()))}.",
            )
        )

    req.workflow_history = history
    audit_service.record_event(
        db,
        event_type="request.cancelled" if payload.cancel else "request.updated",
        resource_type="request",
        resource_id=req.id,
        actor_id=current_user.id,
        actor_email=current_user.email,
        details={"request_code": req.request_code, "changes": changes},
        commit=False,
    )
    db.commit()
    db.refresh(req)
    return req
