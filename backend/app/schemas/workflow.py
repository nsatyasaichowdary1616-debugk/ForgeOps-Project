"""Pydantic schemas for LangGraph workflows, HITL approvals, and agent statuses."""

from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class WorkflowRunResponse(BaseModel):
    """Serialized workflow run record with state snapshot and report."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    request_id: str
    thread_id: str
    current_node: str
    status: str
    state_snapshot: dict[str, Any]
    final_report: dict[str, Any] | None
    step_count: int
    retry_count: int
    error_message: str | None
    is_demo: bool
    started_by: str | None
    started_at: datetime
    completed_at: datetime | None


class PaginatedWorkflowsResponse(BaseModel):
    """Paginated list of workflow runs."""

    items: list[WorkflowRunResponse]
    total: int
    skip: int
    limit: int


class ApprovalRequestResponse(BaseModel):
    """Serialized Human-in-the-Loop approval gate record."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    workflow_run_id: str
    request_id: str
    proposed_action: str
    proposed_tools: list[dict[str, Any]]
    reason: str
    evidence: dict[str, Any]
    policy_verdict: str
    risk_score: float
    status: str
    decided_by: str | None
    decided_by_email: str | None
    decision_comment: str | None
    decided_at: datetime | None
    is_demo: bool
    created_at: datetime


class ApprovalApproveRequest(BaseModel):
    """Payload to approve an interrupted workflow."""

    comment: str | None = Field(default=None, max_length=1000)


class ApprovalRejectRequest(BaseModel):
    """Payload to reject an interrupted workflow (comment required)."""

    comment: str = Field(..., min_length=3, max_length=1000)


class AgentStatusItem(BaseModel):
    """Metadata and live telemetry summary for a specialized ForgeOps agent."""

    key: str
    name: str
    role: str
    description: str
    node_name: str
    total_executions: int
    status: str
