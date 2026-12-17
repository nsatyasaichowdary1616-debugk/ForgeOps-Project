"""Workflow orchestration and specialized AI agent REST endpoints."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.rate_limit import rate_limit
from app.core.security import UserRole, get_current_user, require_roles
from app.models.user import User
from app.models.workflow import WorkflowRun
from app.schemas.audit import AuditLogResponse
from app.schemas.workflow import (
    AgentStatusItem,
    PaginatedWorkflowsResponse,
    WorkflowRunResponse,
)
from app.services import audit_service, workflow_service

router = APIRouter(tags=["Agent Workflows"])
_exec_rate_limit = rate_limit("workflow_run", lambda s: s.RATE_LIMIT_EXECUTION_PER_MINUTE)


@router.post(
    "/requests/{request_id}/run",
    response_model=WorkflowRunResponse,
    summary="Trigger LangGraph multi-agent workflow for a request",
    dependencies=[Depends(_exec_rate_limit)],
)
def run_workflow(
    request_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.OPERATOR, UserRole.APPROVER, UserRole.ADMIN)
    ),
) -> WorkflowRun:
    """Execute the LangGraph pipeline up to completion or Human Approval interrupt."""
    return workflow_service.start_workflow_for_request(
        db,
        request_id=request_id,
        current_user=current_user,
    )


@router.get(
    "/workflows",
    response_model=PaginatedWorkflowsResponse,
    summary="List LangGraph workflow runs",
)
def list_workflows(
    status_filter: str | None = Query(default=None, alias="status"),
    request_id: str | None = Query(default=None),
    is_demo: bool | None = Query(default=None),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> PaginatedWorkflowsResponse:
    items, total = workflow_service.list_workflows(
        db,
        status_filter=status_filter,
        request_id=request_id,
        is_demo=is_demo,
        skip=skip,
        limit=limit,
    )
    return PaginatedWorkflowsResponse(
        items=[WorkflowRunResponse.model_validate(item) for item in items],
        total=total,
        skip=skip,
        limit=limit,
    )


@router.get(
    "/workflows/{workflow_id}",
    response_model=WorkflowRunResponse,
    summary="Get LangGraph workflow run details and state snapshot",
)
def get_workflow(
    workflow_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> WorkflowRun:
    return workflow_service.get_workflow_by_id(db, workflow_id)


@router.post(
    "/workflows/{workflow_id}/cancel",
    response_model=WorkflowRunResponse,
    summary="Cancel a running or awaiting-approval workflow and close pending approvals",
)
def cancel_workflow(
    workflow_id: str,
    reason: str | None = Query(default=None, max_length=500),
    db: Session = Depends(get_db),
    current_user: User = Depends(
        require_roles(UserRole.OPERATOR, UserRole.APPROVER, UserRole.ADMIN)
    ),
) -> WorkflowRun:
    """Cancel an active workflow and mark pending approvals cancelled."""
    return workflow_service.cancel_workflow(
        db,
        workflow_id=workflow_id,
        acting_user=current_user,
        reason=reason,
    )


@router.get(
    "/workflows/{workflow_id}/events",
    response_model=list[AuditLogResponse],
    summary="Get audit events for a specific workflow run",
)
def get_workflow_events(
    workflow_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    workflow_service.get_workflow_by_id(db, workflow_id)
    items, _ = audit_service.list_audit_logs(
        db,
        resource_type="workflow",
        resource_id=workflow_id,
        limit=200,
    )
    return items


@router.get(
    "/agents/status",
    response_model=list[AgentStatusItem],
    summary="List specialized AI agents and execution counts",
)
def list_agent_statuses(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> list[AgentStatusItem]:
    return workflow_service.get_agent_statuses(db)
