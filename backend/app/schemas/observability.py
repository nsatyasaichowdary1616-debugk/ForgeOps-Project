"""Pydantic schemas for AI Command Center, Observability, and Demo Data management."""

from typing import Any, Literal

from pydantic import BaseModel

from app.schemas.audit import AuditLogResponse
from app.schemas.tool import IncidentTicketResponse, ToolExecutionResponse
from app.schemas.workflow import AgentStatusItem, ApprovalRequestResponse


class WorkflowKPIs(BaseModel):
    total_workflows: int
    active_workflows: int
    completed_workflows: int
    failed_workflows: int
    rejected_workflows: int
    pending_approvals: int
    total_requests: int
    live_workflow_count: int
    demo_workflow_count: int


class ExecutionMetricsSummary(BaseModel):
    total_tool_executions: int
    successful_executions: int
    failed_executions: int
    success_rate_pct: float
    avg_duration_ms: float
    total_retries: int


class TimelinePoint(BaseModel):
    label: str
    completed: int
    awaiting_approval: int
    failed: int
    rejected: int


class SystemHealthSummary(BaseModel):
    database: str
    operations_adapter: str
    overall_service_status: str
    healthy_services: int
    degraded_services: int
    ai_mode: str
    services: list[dict[str, Any]]


class DashboardSummaryResponse(BaseModel):
    data_scope: Literal["all", "live", "demo"]
    kpis: WorkflowKPIs
    agent_activity: list[AgentStatusItem]
    workflow_timeline: list[TimelinePoint]
    pending_approval_items: list[ApprovalRequestResponse]
    recent_incidents: list[IncidentTicketResponse]
    execution_metrics: ExecutionMetricsSummary
    system_health: SystemHealthSummary
    recent_activity: list[AuditLogResponse]


class ToolBreakdownItem(BaseModel):
    tool_name: str
    total_calls: int
    success_count: int
    failure_count: int
    avg_duration_ms: float
    max_duration_ms: float
    total_retries: int


class EventCountItem(BaseModel):
    event_type: str
    count: int


class ObservabilityMetricsResponse(BaseModel):
    execution_metrics: ExecutionMetricsSummary
    tool_breakdown: list[ToolBreakdownItem]
    event_breakdown: list[EventCountItem]
    recent_failures: list[ToolExecutionResponse]
    avg_workflow_steps: float


class DemoSeedResponse(BaseModel):
    seeded: bool
    message: str
    requests_created: int
    workflows_created: int
    approvals_created: int
    documents_created: int
    incidents_created: int
