"""Human Approval Center REST endpoints (backend-enforced HITL authorization)."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import UserRole, get_current_user, require_roles
from app.models.user import User
from app.models.workflow import ApprovalRequest
from app.schemas.workflow import (
    ApprovalApproveRequest,
    ApprovalRejectRequest,
    ApprovalRequestResponse,
)
from app.services import workflow_service

router = APIRouter(prefix="/approvals", tags=["Human Approval Center"])


@router.get(
    "",
    response_model=list[ApprovalRequestResponse],
    summary="List Human Approval Center requests",
)
def list_approvals(
    status_filter: str | None = Query(default=None, alias="status"),
    is_demo: bool | None = Query(default=None),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> list[ApprovalRequest]:
    return workflow_service.list_approvals(
        db,
        status_filter=status_filter,
        is_demo=is_demo,
        skip=skip,
        limit=limit,
    )


@router.get(
    "/{approval_id}",
    response_model=ApprovalRequestResponse,
    summary="Get approval request details and supporting evidence",
)
def get_approval(
    approval_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> ApprovalRequest:
    return workflow_service.get_approval_by_id(db, approval_id)


@router.post(
    "/{approval_id}/approve",
    response_model=ApprovalRequestResponse,
    summary="Approve proposed action and resume interrupted workflow (Approver/Admin only)",
)
def approve_action(
    approval_id: str,
    payload: ApprovalApproveRequest | None = None,
    db: Session = Depends(get_db),
    acting_user: User = Depends(require_roles(UserRole.APPROVER, UserRole.ADMIN)),
) -> ApprovalRequest:
    approval, _ = workflow_service.decide_approval(
        db,
        approval_id=approval_id,
        approved=True,
        comment=payload.comment if payload else None,
        acting_user=acting_user,
    )
    return approval


@router.post(
    "/{approval_id}/reject",
    response_model=ApprovalRequestResponse,
    summary="Reject proposed action with comment and resume workflow (Approver/Admin only)",
)
def reject_action(
    approval_id: str,
    payload: ApprovalRejectRequest,
    db: Session = Depends(get_db),
    acting_user: User = Depends(require_roles(UserRole.APPROVER, UserRole.ADMIN)),
) -> ApprovalRequest:
    approval, _ = workflow_service.decide_approval(
        db,
        approval_id=approval_id,
        approved=False,
        comment=payload.comment,
        acting_user=acting_user,
    )
    return approval
