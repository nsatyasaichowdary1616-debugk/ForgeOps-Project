"""Aggregation service for AI Command Center and Observability telemetry."""

from collections import defaultdict
from typing import Literal

from sqlalchemy import case, func
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import check_db_health
from app.integrations.simulated_ops import get_operations_adapter
from app.models.audit import AuditLog
from app.models.request import OperationalRequest
from app.models.tool import IncidentTicket, ToolExecution
from app.models.workflow import ApprovalRequest, WorkflowRun
from app.schemas.audit import AuditLogResponse
from app.schemas.observability import (
    DashboardSummaryResponse,
    EventCountItem,
    ExecutionMetricsSummary,
    ObservabilityMetricsResponse,
    SystemHealthSummary,
    TimelinePoint,
    ToolBreakdownItem,
    WorkflowKPIs,
)
from app.schemas.tool import IncidentTicketResponse, ToolExecutionResponse
from app.schemas.workflow import ApprovalRequestResponse
from app.services import workflow_service


def _apply_scope(query, model, data_scope: Literal["all", "live", "demo"]):
    if data_scope == "live":
        return query.filter(model.is_demo.is_(False))
    if data_scope == "demo":
        return query.filter(model.is_demo.is_(True))
    return query


def _build_execution_metrics(db: Session) -> ExecutionMetricsSummary:
    row = db.query(
        func.count(ToolExecution.id),
        func.coalesce(
            func.sum(case((ToolExecution.status == "success", 1), else_=0)),
            0,
        ),
        func.coalesce(func.avg(ToolExecution.duration_ms), 0.0),
        func.coalesce(func.sum(ToolExecution.retry_attempt), 0),
    ).one()

    total = int(row[0] or 0)
    if total == 0:
        return ExecutionMetricsSummary(
            total_tool_executions=0,
            successful_executions=0,
            failed_executions=0,
            success_rate_pct=100.0,
            avg_duration_ms=0.0,
            total_retries=0,
        )

    success_cnt = int(row[1] or 0)
    failed_cnt = total - success_cnt
    avg_dur = round(float(row[2] or 0.0), 2)
    retries = int(row[3] or 0)
    return ExecutionMetricsSummary(
        total_tool_executions=total,
        successful_executions=success_cnt,
        failed_executions=failed_cnt,
        success_rate_pct=round((success_cnt / total) * 100.0, 2),
        avg_duration_ms=avg_dur,
        total_retries=retries,
    )


def get_dashboard_summary(
    db: Session,
    *,
    data_scope: Literal["all", "live", "demo"] = "all",
) -> DashboardSummaryResponse:
    """Build real-time Command Center overview metrics and feeds."""
    # Fetch only lightweight columns instead of large state_snapshot / final_report JSON blobs
    wf_query = _apply_scope(
        db.query(WorkflowRun.status, WorkflowRun.started_at),
        WorkflowRun,
        data_scope,
    )
    workflows = wf_query.order_by(WorkflowRun.started_at.desc()).all()

    total_wf = len(workflows)
    active_wf = sum(1 for st, _ in workflows if st in {"running", "awaiting_approval"})
    completed_wf = sum(1 for st, _ in workflows if st == "completed")
    failed_wf = sum(1 for st, _ in workflows if st == "failed")
    rejected_wf = sum(1 for st, _ in workflows if st == "rejected")

    scope_counts = dict(
        db.query(WorkflowRun.is_demo, func.count(WorkflowRun.id))
        .group_by(WorkflowRun.is_demo)
        .all()
    )
    live_wf_count = int(scope_counts.get(False, 0))
    demo_wf_count = int(scope_counts.get(True, 0))

    pending_approvals_q = _apply_scope(
        db.query(ApprovalRequest).filter(ApprovalRequest.status == "pending"),
        ApprovalRequest,
        data_scope,
    )
    pending_approval_items = (
        pending_approvals_q.order_by(ApprovalRequest.created_at.desc()).limit(5).all()
    )
    pending_count = pending_approvals_q.count()

    total_requests = _apply_scope(
        db.query(OperationalRequest), OperationalRequest, data_scope
    ).count()

    # Build chronological execution timeline grouped by date
    buckets: dict[str, dict[str, int]] = defaultdict(
        lambda: {"completed": 0, "awaiting_approval": 0, "failed": 0, "rejected": 0}
    )
    for wf_status, wf_started_at in workflows:
        day_label = wf_started_at.strftime("%Y-%m-%d")
        if wf_status in buckets[day_label]:
            buckets[day_label][wf_status] += 1
        elif wf_status == "running":
            buckets[day_label]["awaiting_approval"] += 1

    timeline = [
        TimelinePoint(label=day, **counts)
        for day, counts in sorted(buckets.items())
    ]

    recent_incidents = (
        _apply_scope(db.query(IncidentTicket), IncidentTicket, data_scope)
        .order_by(IncidentTicket.created_at.desc())
        .limit(5)
        .all()
    )

    recent_audit = (
        db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(12).all()
    )

    # System health
    db_ok = "connected"
    try:
        check_db_health(db)
    except Exception:
        db_ok = "degraded"

    ops_status = get_operations_adapter().get_operational_status("production")
    settings = get_settings()
    ai_mode = "openai_live" if settings.OPENAI_API_KEY.strip() else "deterministic_fallback"

    return DashboardSummaryResponse(
        data_scope=data_scope,
        kpis=WorkflowKPIs(
            total_workflows=total_wf,
            active_workflows=active_wf,
            completed_workflows=completed_wf,
            failed_workflows=failed_wf,
            rejected_workflows=rejected_wf,
            pending_approvals=pending_count,
            total_requests=total_requests,
            live_workflow_count=live_wf_count,
            demo_workflow_count=demo_wf_count,
        ),
        agent_activity=workflow_service.get_agent_statuses(db),
        workflow_timeline=timeline,
        pending_approval_items=[
            ApprovalRequestResponse.model_validate(item) for item in pending_approval_items
        ],
        recent_incidents=[
            IncidentTicketResponse.model_validate(item) for item in recent_incidents
        ],
        execution_metrics=_build_execution_metrics(db),
        system_health=SystemHealthSummary(
            database=db_ok,
            operations_adapter=ops_status.get("adapter", "simulated"),
            overall_service_status=ops_status.get("overall_status", "unknown"),
            healthy_services=int(ops_status.get("healthy_count", 0)),
            degraded_services=int(ops_status.get("degraded_count", 0)),
            ai_mode=ai_mode,
            services=ops_status.get("services", []),
        ),
        recent_activity=[AuditLogResponse.model_validate(a) for a in recent_audit],
    )


def get_observability_metrics(db: Session) -> ObservabilityMetricsResponse:
    """Compute granular tool latency, failure tracking, and audit event metrics."""
    grouped_rows = (
        db.query(
            ToolExecution.tool_name,
            func.count(ToolExecution.id),
            func.coalesce(
                func.sum(case((ToolExecution.status == "success", 1), else_=0)),
                0,
            ),
            func.coalesce(func.avg(ToolExecution.duration_ms), 0.0),
            func.coalesce(func.max(ToolExecution.duration_ms), 0.0),
            func.coalesce(func.sum(ToolExecution.retry_attempt), 0),
        )
        .group_by(ToolExecution.tool_name)
        .order_by(ToolExecution.tool_name.asc())
        .all()
    )

    tool_breakdown: list[ToolBreakdownItem] = []
    for tool_name, total_raw, ok_raw, avg_raw, max_raw, retries_raw in grouped_rows:
        total = int(total_raw or 0)
        ok = int(ok_raw or 0)
        tool_breakdown.append(
            ToolBreakdownItem(
                tool_name=tool_name,
                total_calls=total,
                success_count=ok,
                failure_count=total - ok,
                avg_duration_ms=round(float(avg_raw or 0.0), 2),
                max_duration_ms=round(float(max_raw or 0.0), 2),
                total_retries=int(retries_raw or 0),
            )
        )

    event_rows = (
        db.query(AuditLog.event_type, func.count(AuditLog.id))
        .group_by(AuditLog.event_type)
        .order_by(func.count(AuditLog.id).desc())
        .limit(12)
        .all()
    )
    event_breakdown = [
        EventCountItem(event_type=ev_type, count=int(cnt))
        for ev_type, cnt in event_rows
    ]

    recent_failures = (
        db.query(ToolExecution)
        .filter(ToolExecution.status != "success")
        .order_by(ToolExecution.executed_at.desc())
        .limit(10)
        .all()
    )

    avg_steps_raw = db.query(func.avg(WorkflowRun.step_count)).scalar()
    avg_steps = round(float(avg_steps_raw), 2) if avg_steps_raw is not None else 0.0

    return ObservabilityMetricsResponse(
        execution_metrics=_build_execution_metrics(db),
        tool_breakdown=tool_breakdown,
        event_breakdown=event_breakdown,
        recent_failures=[
            ToolExecutionResponse.model_validate(f) for f in recent_failures
        ],
        avg_workflow_steps=avg_steps,
    )
