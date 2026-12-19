"""Orchestration service driving LangGraph workflows and HITL approvals."""

from datetime import datetime, timezone
import logging
import uuid

from fastapi import HTTPException, status
from langgraph.types import Command
from sqlalchemy import func
from sqlalchemy.orm import Session, sessionmaker

from app.agents.context import current_session_factory_ctx
from app.agents.graph import forgeops_graph
from app.core.security import UserRole
from app.models.audit import AuditLog
from app.models.request import OperationalRequest, RequestStatus
from app.models.user import User
from app.models.workflow import ApprovalRequest, WorkflowRun
from app.observability.logging import request_id_ctx
from app.schemas.workflow import AgentStatusItem
from app.services import audit_service, request_service

logger = logging.getLogger("forgeops.workflows")


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _append_request_history(
    req: OperationalRequest,
    *,
    status_value: str,
    actor: str,
    note: str,
) -> None:
    history = list(req.workflow_history or [])
    history.append(
        {
            "status": status_value,
            "actor": actor,
            "note": note,
            "timestamp": _utcnow().isoformat(),
        }
    )
    req.workflow_history = history


def _sync_run_after_graph(
    db: Session,
    *,
    wf_run: WorkflowRun,
    req: OperationalRequest,
    graph_result: dict,
    is_interrupted: bool,
) -> None:
    """Persist updated WorkflowRun and OperationalRequest state after invoke/resume."""
    trace = graph_result.get("node_trace") or []
    last_node = trace[-1]["node"] if trace else wf_run.current_node

    snapshot = {
        "intake_result": graph_result.get("intake_result"),
        "investigation_result": graph_result.get("investigation_result"),
        "knowledge_result": graph_result.get("knowledge_result"),
        "policy_result": graph_result.get("policy_result"),
        "approval_result": graph_result.get("approval_result"),
        "execution_result": graph_result.get("execution_result"),
        "verification_result": graph_result.get("verification_result"),
        "node_trace": trace,
    }
    wf_run.state_snapshot = snapshot
    wf_run.step_count = int(graph_result.get("step_count", len(trace)))

    if is_interrupted:
        wf_run.current_node = "approval_gate"
        wf_run.status = "awaiting_approval"
        req.status = RequestStatus.AWAITING_APPROVAL.value
        _append_request_history(
            req,
            status_value=RequestStatus.AWAITING_APPROVAL.value,
            actor="Policy Agent",
            note="Workflow paused at Human Approval Center gate.",
        )
        db.commit()
        db.refresh(wf_run)
        return

    report = graph_result.get("final_report")
    wf_run.final_report = report
    wf_run.current_node = last_node
    wf_run.completed_at = _utcnow()

    policy_verdict = (graph_result.get("policy_result") or {}).get("verdict")
    approval_status = (graph_result.get("approval_result") or {}).get("status")

    if policy_verdict == "deny" or approval_status == "rejected":
        wf_run.status = "rejected"
        req.status = RequestStatus.REJECTED.value
        note = (
            "Request denied by Policy Agent."
            if policy_verdict == "deny"
            else "Request rejected during Human Approval."
        )
    else:
        wf_run.status = "completed"
        req.status = RequestStatus.COMPLETED.value
        note = "Multi-agent workflow completed and operational report generated."

    if report and report.get("executive_summary"):
        req.ai_summary = report["executive_summary"]

    _append_request_history(
        req,
        status_value=req.status,
        actor="Reporting Agent",
        note=note,
    )
    db.commit()
    db.refresh(wf_run)


def start_workflow_for_request(
    db: Session,
    *,
    request_id: str,
    current_user: User,
) -> WorkflowRun:
    """Create a persistent WorkflowRun and execute the LangGraph pipeline."""
    req = request_service.get_request_by_id(db, request_id)
    if req.status not in {RequestStatus.SUBMITTED.value, RequestStatus.FAILED.value}:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot start workflow for request in '{req.status}' status.",
        )

    active_wf = (
        db.query(WorkflowRun.id)
        .filter(
            WorkflowRun.request_id == req.id,
            WorkflowRun.status.in_(["running", "awaiting_approval"]),
        )
        .first()
    )
    if active_wf is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An active workflow run already exists for this request.",
        )

    thread_id = f"wf-{uuid.uuid4().hex[:12]}"
    wf_run = WorkflowRun(
        request_id=req.id,
        thread_id=thread_id,
        current_node="intake",
        status="running",
        started_by=current_user.id,
        is_demo=False,
    )
    db.add(wf_run)
    req.status = RequestStatus.TRIAGING.value
    _append_request_history(
        req,
        status_value=RequestStatus.TRIAGING.value,
        actor=current_user.email,
        note=f"Started LangGraph workflow (thread={thread_id}).",
    )
    db.flush()

    audit_service.record_event(
        db,
        event_type="workflow.started",
        resource_type="workflow",
        resource_id=wf_run.id,
        actor_id=current_user.id,
        actor_email=current_user.email,
        details={"request_id": req.id, "request_code": req.request_code, "thread_id": thread_id},
        commit=False,
    )
    db.commit()
    db.refresh(wf_run)

    initial_state = {
        "workflow_run_id": wf_run.id,
        "thread_id": thread_id,
        "request_id": req.id,
        "request_code": req.request_code,
        "title": req.title,
        "description": req.description,
        "category": req.category,
        "priority": req.priority,
        "target_service": req.target_service,
        "submitted_by": req.submitted_by,
        "submitted_by_email": current_user.email,
        "step_count": 0,
        "node_trace": [],
    }
    config = {"configurable": {"thread_id": thread_id}, "max_concurrency": 1}

    agent_factory = sessionmaker(
        autocommit=False,
        autoflush=False,
        bind=db.get_bind(),
        expire_on_commit=False,
    )
    token = current_session_factory_ctx.set(agent_factory)
    try:
        result = forgeops_graph.invoke(initial_state, config)
        db.expire_all()
        is_interrupted = "__interrupt__" in result or bool(
            forgeops_graph.get_state(config).next
        )
        _sync_run_after_graph(
            db,
            wf_run=wf_run,
            req=req,
            graph_result=result,
            is_interrupted=is_interrupted,
        )
    except Exception as exc:
        db.rollback()
        wf_run = db.query(WorkflowRun).filter(WorkflowRun.id == wf_run.id).first()
        req = db.query(OperationalRequest).filter(OperationalRequest.id == req.id).first()
        if wf_run is not None:
            wf_run.status = "failed"
            wf_run.error_message = str(exc)
            wf_run.completed_at = _utcnow()
        if req is not None:
            req.status = RequestStatus.FAILED.value
            _append_request_history(
                req,
                status_value=RequestStatus.FAILED.value,
                actor="System",
                note=f"Workflow failed: {exc}",
            )
        audit_service.record_event(
            db,
            event_type="workflow.failed",
            resource_type="workflow",
            resource_id=wf_run.id if wf_run else None,
            actor_type="system",
            status="failure",
            details={"error": str(exc)},
            commit=False,
        )
        db.commit()
        logger.exception("Workflow %s failed", thread_id)
        if wf_run is not None:
            db.refresh(wf_run)
        return wf_run
    finally:
        current_session_factory_ctx.reset(token)

    return wf_run


def decide_approval(
    db: Session,
    *,
    approval_id: str,
    approved: bool,
    comment: str | None,
    acting_user: User,
) -> tuple[ApprovalRequest, WorkflowRun]:
    """Record human decision and resume the interrupted LangGraph workflow."""
    approval = (
        db.query(ApprovalRequest).filter(ApprovalRequest.id == approval_id).first()
    )
    if approval is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Approval request not found.",
        )

    if approval.status != "pending":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Approval request has already been '{approval.status}'.",
        )

    wf_run = (
        db.query(WorkflowRun)
        .filter(WorkflowRun.id == approval.workflow_run_id)
        .first()
    )
    req = (
        db.query(OperationalRequest)
        .filter(OperationalRequest.id == approval.request_id)
        .first()
    )
    if wf_run is None or req is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Associated workflow run or operational request not found.",
        )

    if wf_run.status == "cancelled" or req.status == RequestStatus.CANCELLED.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot decide approval for a cancelled workflow.",
        )

    approval.status = "approved" if approved else "rejected"
    approval.decided_by = acting_user.id
    approval.decided_by_email = acting_user.email
    approval.decision_comment = comment.strip() if comment else None
    approval.decided_at = _utcnow()

    audit_service.record_event(
        db,
        event_type="approval.approved" if approved else "approval.rejected",
        resource_type="approval",
        resource_id=approval.id,
        actor_id=acting_user.id,
        actor_email=acting_user.email,
        details={
            "workflow_run_id": wf_run.id,
            "request_code": req.request_code,
            "comment": approval.decision_comment,
        },
        commit=False,
    )
    db.commit()
    db.refresh(approval)

    config = {"configurable": {"thread_id": wf_run.thread_id}, "max_concurrency": 1}
    resume_payload = {
        "approval_id": approval.id,
        "approved": approved,
        "decided_by_email": acting_user.email,
        "comment": approval.decision_comment or "",
    }

    agent_factory = sessionmaker(
        autocommit=False,
        autoflush=False,
        bind=db.get_bind(),
        expire_on_commit=False,
    )
    token = current_session_factory_ctx.set(agent_factory)
    try:
        result = forgeops_graph.invoke(Command(resume=resume_payload), config)
        db.expire_all()
        is_interrupted = "__interrupt__" in result or bool(
            forgeops_graph.get_state(config).next
        )
        _sync_run_after_graph(
            db,
            wf_run=wf_run,
            req=req,
            graph_result=result,
            is_interrupted=is_interrupted,
        )
    except Exception as exc:
        db.rollback()
        wf_run = db.query(WorkflowRun).filter(WorkflowRun.id == wf_run.id).first()
        req = db.query(OperationalRequest).filter(OperationalRequest.id == req.id).first()
        if wf_run is not None:
            wf_run.status = "failed"
            wf_run.error_message = str(exc)
            wf_run.completed_at = _utcnow()
        if req is not None:
            req.status = RequestStatus.FAILED.value
            _append_request_history(
                req,
                status_value=RequestStatus.FAILED.value,
                actor="System",
                note=f"Workflow resume failed after approval: {exc}",
            )
        audit_service.record_event(
            db,
            event_type="workflow.resume_failed",
            resource_type="workflow",
            resource_id=wf_run.id if wf_run else None,
            actor_type="system",
            status="failure",
            details={"approval_id": approval.id, "error": str(exc)},
            commit=False,
        )
        db.commit()
        if wf_run is not None:
            db.refresh(wf_run)
        logger.exception("Resuming workflow %s failed", wf_run.thread_id if wf_run else "?")
        corr_id = request_id_ctx.get("-")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to resume workflow after approval decision (correlation_id={corr_id}).",
        ) from exc
    finally:
        current_session_factory_ctx.reset(token)

    return approval, wf_run


def list_workflows(
    db: Session,
    *,
    status_filter: str | None = None,
    request_id: str | None = None,
    is_demo: bool | None = None,
    skip: int = 0,
    limit: int = 50,
) -> tuple[list[WorkflowRun], int]:
    query = db.query(WorkflowRun)
    if status_filter:
        query = query.filter(WorkflowRun.status == status_filter)
    if request_id:
        query = query.filter(WorkflowRun.request_id == request_id)
    if is_demo is not None:
        query = query.filter(WorkflowRun.is_demo == is_demo)
    total = query.count()
    items = (
        query.order_by(WorkflowRun.started_at.desc())
        .offset(skip)
        .limit(limit)
        .all()
    )
    return items, total


def get_workflow_by_id(db: Session, workflow_id: str) -> WorkflowRun:
    wf = db.query(WorkflowRun).filter(WorkflowRun.id == workflow_id).first()
    if wf is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Workflow run not found.",
        )
    return wf


def cancel_workflow(
    db: Session,
    *,
    workflow_id: str,
    acting_user: User,
    reason: str | None = None,
) -> WorkflowRun:
    """Cancel an active or awaiting-approval workflow and any pending approvals."""
    wf_run = get_workflow_by_id(db, workflow_id)
    req = request_service.get_request_by_id(db, wf_run.request_id)

    is_privileged = acting_user.role in {UserRole.ADMIN.value, UserRole.APPROVER.value}
    if not is_privileged and req.submitted_by != acting_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the request submitter, an Approver, or an Admin can cancel this workflow.",
        )

    if wf_run.status not in {"running", "awaiting_approval"}:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot cancel workflow in '{wf_run.status}' status.",
        )

    note = reason.strip() if reason and reason.strip() else "Workflow cancelled by authorized user."
    now = _utcnow()
    wf_run.status = "cancelled"
    wf_run.completed_at = now
    req.status = RequestStatus.CANCELLED.value
    _append_request_history(
        req,
        status_value=RequestStatus.CANCELLED.value,
        actor=acting_user.email,
        note=note,
    )

    pending_approvals = (
        db.query(ApprovalRequest)
        .filter(
            ApprovalRequest.workflow_run_id == wf_run.id,
            ApprovalRequest.status == "pending",
        )
        .all()
    )
    for approval in pending_approvals:
        approval.status = "cancelled"
        approval.decided_by = acting_user.id
        approval.decided_by_email = acting_user.email
        approval.decision_comment = note
        approval.decided_at = now

    audit_service.record_event(
        db,
        event_type="workflow.cancelled",
        resource_type="workflow",
        resource_id=wf_run.id,
        actor_id=acting_user.id,
        actor_email=acting_user.email,
        details={
            "request_id": req.id,
            "request_code": req.request_code,
            "cancelled_approvals": len(pending_approvals),
            "reason": note,
        },
        commit=False,
    )
    db.commit()
    db.refresh(wf_run)
    return wf_run


def list_approvals(
    db: Session,
    *,
    status_filter: str | None = None,
    is_demo: bool | None = None,
    skip: int = 0,
    limit: int = 50,
) -> list[ApprovalRequest]:
    query = db.query(ApprovalRequest)
    if status_filter:
        query = query.filter(ApprovalRequest.status == status_filter)
    if is_demo is not None:
        query = query.filter(ApprovalRequest.is_demo == is_demo)
    return (
        query.order_by(ApprovalRequest.created_at.desc())
        .offset(skip)
        .limit(limit)
        .all()
    )


def get_approval_by_id(db: Session, approval_id: str) -> ApprovalRequest:
    item = db.query(ApprovalRequest).filter(ApprovalRequest.id == approval_id).first()
    if item is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Approval request not found.",
        )
    return item


def get_agent_statuses(db: Session) -> list[AgentStatusItem]:
    """Return catalog of the 6 specialized agents with live execution counts."""
    agent_specs = [
        (
            "intake",
            "Intake Agent",
            "Request Classification & Normalization",
            "Understands operational requests, extracts impacted services, and classifies intent.",
            "intake",
        ),
        (
            "investigation",
            "Investigation Agent",
            "Telemetry & Diagnostics",
            "Investigates service health, error rates, and structured application logs.",
            "investigation",
        ),
        (
            "knowledge",
            "Knowledge Agent",
            "RAG Retrieval & Citations",
            "Queries Enterprise Knowledge Center vectors for runbooks and policy guidance.",
            "knowledge",
        ),
        (
            "policy",
            "Policy Agent",
            "Risk & Compliance Governance",
            "Validates proposed actions against enterprise policies and triggers HITL gates.",
            "policy",
        ),
        (
            "execution",
            "Execution Agent",
            "Authorized Tool Invocation",
            "Executes allowlisted state-changing tools with idempotency after authorization.",
            "execution",
        ),
        (
            "reporting",
            "Reporting Agent",
            "Operational Synthesis",
            "Produces structured executive operational reports with evidence and recommendations.",
            "reporting",
        ),
    ]

    event_counts = dict(
        db.query(AuditLog.event_type, func.count(AuditLog.id))
        .filter(AuditLog.actor_type == "agent")
        .group_by(AuditLog.event_type)
        .all()
    )

    items: list[AgentStatusItem] = []
    for key, name, role, desc, node_name in agent_specs:
        count = int(event_counts.get(f"agent.{node_name}.completed", 0))
        items.append(
            AgentStatusItem(
                key=key,
                name=name,
                role=role,
                description=desc,
                node_name=node_name,
                total_executions=count,
                status="active",
            )
        )
    return items
