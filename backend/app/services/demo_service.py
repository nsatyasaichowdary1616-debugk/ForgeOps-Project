"""Idempotent synthetic enterprise demo data seeder & cleaner."""

from datetime import datetime, timedelta, timezone
import hashlib
import uuid

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models.request import (
    OperationalRequest,
    RequestCategory,
    RequestPriority,
    RequestStatus,
)
from app.models.tool import IncidentTicket, ToolExecution
from app.models.user import User
from app.models.workflow import ApprovalRequest, WorkflowRun
from app.schemas.observability import DemoSeedResponse
from app.services import audit_service, knowledge_service

_DEMO_DOCS = [
    (
        "payments-api-incident-runbook.txt",
        "runbook",
        (
            "FORGEOPS SRE RUNBOOK — PAYMENTS-API UPSTREAM_502\n"
            "Symptom: Elevated HTTP 502 responses and stripe-gateway timeout errors.\n"
            "Triage Steps:\n"
            "1. Run service_health_check on payments-api and verify error_rate_pct.\n"
            "2. Search application logs for UPSTREAM_502 and POOL_SATURATION.\n"
            "3. Open a critical incident ticket and notify #sre-incident-response.\n"
            "4. Drain saturated pods and recycle HTTP keep-alive connection pools."
        ),
    ),
    (
        "production-change-approval-policy.txt",
        "policy",
        (
            "ENTERPRISE CHANGE GOVERNANCE POLICY (POL-SEC-014)\n"
            "All high or critical incidents, production deployments, access grants, "
            "and external pager/ticket actions require explicit Human Approval Center "
            "authorization from an Approver or Administrator. Autonomous bypass of "
            "approval gates or disabling audit logs is strictly prohibited."
        ),
    ),
    (
        "postgres-connection-pool-sop.txt",
        "sop",
        (
            "POSTGRES-ORDERS CONNECTION POOL SATURATION SOP\n"
            "When active connections exceed 85% capacity on read-replica-02:\n"
            "1. Inspect long-running analytics queries.\n"
            "2. Escalate to Database Reliability team via incident ticket.\n"
            "3. Throttle non-critical batch reporting jobs."
        ),
    ),
]


def seed_demo_data(db: Session, *, acting_user: User) -> DemoSeedResponse:
    """Seed realistic synthetic enterprise data tagged with `is_demo=True`."""
    existing_demo = (
        db.query(OperationalRequest)
        .filter(OperationalRequest.is_demo.is_(True))
        .count()
    )
    if existing_demo > 0:
        return DemoSeedResponse(
            seeded=False,
            message="Demo dataset is already populated. Clear demo data first to re-seed.",
            requests_created=0,
            workflows_created=0,
            approvals_created=0,
            documents_created=0,
            incidents_created=0,
        )

    now = datetime.now(timezone.utc)
    docs_created = 0
    for filename, category, body in _DEMO_DOCS:
        raw = body.encode("utf-8")
        try:
            knowledge_service.ingest_document(
                db,
                filename=filename,
                content_type="text/plain",
                raw_bytes=raw,
                category=category,
                current_user=acting_user,
            )
            docs_created += 1
        except HTTPException:
            # Skip if already uploaded by hash
            pass

    # 1. Completed critical incident (approved & ticket created)
    req1 = OperationalRequest(
        request_code="REQ-DEMO-1001",
        title="[DEMO] Payments API returning intermittent 502 Bad Gateway",
        description="Checkout telemetry indicates 4.8% HTTP 502 error rate against stripe-gateway.",
        category=RequestCategory.INCIDENT.value,
        priority=RequestPriority.CRITICAL.value,
        status=RequestStatus.COMPLETED.value,
        target_service="payments-api",
        ai_summary="Completed workflow for REQ-DEMO-1001 targeting 'payments-api' (ticket created & on-call notified).",
        workflow_history=[
            {
                "status": "submitted",
                "actor": acting_user.email,
                "note": "Demo operational request submitted.",
                "timestamp": (now - timedelta(hours=5)).isoformat(),
            },
            {
                "status": "awaiting_approval",
                "actor": "Policy Agent",
                "note": "Paused at Human Approval Center gate.",
                "timestamp": (now - timedelta(hours=4, minutes=55)).isoformat(),
            },
            {
                "status": "completed",
                "actor": "Reporting Agent",
                "note": "Approved and executed remediation ticket + Slack alert.",
                "timestamp": (now - timedelta(hours=4, minutes=50)).isoformat(),
            },
        ],
        is_demo=True,
        submitted_by=acting_user.id,
        created_at=now - timedelta(hours=5),
    )

    # 2. Active request awaiting Human Approval
    req2 = OperationalRequest(
        request_code="REQ-DEMO-1002",
        title="[DEMO] Read-replica connection pool at 91% saturation on postgres-orders",
        description="Analytics batch workload pushed active connections to 182/200 on postgres-orders.",
        category=RequestCategory.INFRASTRUCTURE.value,
        priority=RequestPriority.HIGH.value,
        status=RequestStatus.AWAITING_APPROVAL.value,
        target_service="postgres-orders",
        ai_summary=None,
        workflow_history=[
            {
                "status": "submitted",
                "actor": acting_user.email,
                "note": "Demo operational request submitted.",
                "timestamp": (now - timedelta(minutes=35)).isoformat(),
            },
            {
                "status": "awaiting_approval",
                "actor": "Policy Agent",
                "note": "Awaiting Approver sign-off for ticket creation and SRE escalation.",
                "timestamp": (now - timedelta(minutes=32)).isoformat(),
            },
        ],
        is_demo=True,
        submitted_by=acting_user.id,
        created_at=now - timedelta(minutes=35),
    )

    # 3. Auto-approved low-risk check
    req3 = OperationalRequest(
        request_code="REQ-DEMO-1003",
        title="[DEMO] Routine auth-gateway SLO & JWKS verification",
        description="Verify auth-gateway p95 latency and JWKS rotation status prior to release.",
        category=RequestCategory.OTHER.value,
        priority=RequestPriority.LOW.value,
        status=RequestStatus.COMPLETED.value,
        target_service="auth-gateway",
        ai_summary="Completed low-risk read-only verification for auth-gateway (99.99% uptime, 38ms p95).",
        workflow_history=[
            {
                "status": "submitted",
                "actor": acting_user.email,
                "note": "Demo operational request submitted.",
                "timestamp": (now - timedelta(days=1, hours=2)).isoformat(),
            },
            {
                "status": "completed",
                "actor": "Reporting Agent",
                "note": "Auto-approved read-only verification completed.",
                "timestamp": (now - timedelta(days=1, hours=1, minutes=58)).isoformat(),
            },
        ],
        is_demo=True,
        submitted_by=acting_user.id,
        created_at=now - timedelta(days=1, hours=2),
    )

    # 4. Rejected deployment during freeze window
    req4 = OperationalRequest(
        request_code="REQ-DEMO-1004",
        title="[DEMO] Emergency TLS cipher suite deployment on edge-proxy",
        description="Deploy non-scheduled edge-proxy configuration change during peak traffic.",
        category=RequestCategory.DEPLOYMENT.value,
        priority=RequestPriority.HIGH.value,
        status=RequestStatus.REJECTED.value,
        target_service="edge-proxy",
        ai_summary="Request REQ-DEMO-1004 was REJECTED during human approval (change freeze active).",
        workflow_history=[
            {
                "status": "submitted",
                "actor": acting_user.email,
                "note": "Demo operational request submitted.",
                "timestamp": (now - timedelta(days=2)).isoformat(),
            },
            {
                "status": "rejected",
                "actor": "Human Approval Center",
                "note": "Rejected: Peak-traffic change freeze window active.",
                "timestamp": (now - timedelta(days=2) + timedelta(minutes=15)).isoformat(),
            },
        ],
        is_demo=True,
        submitted_by=acting_user.id,
        created_at=now - timedelta(days=2),
    )

    db.add_all([req1, req2, req3, req4])
    db.flush()

    wf1 = WorkflowRun(
        request_id=req1.id,
        thread_id=f"wf-demo-{uuid.uuid4().hex[:8]}",
        current_node="reporting",
        status="completed",
        step_count=8,
        state_snapshot={
            "policy_result": {"verdict": "require_approval", "risk_score": 0.85},
            "approval_result": {"status": "approved", "decided_by_email": acting_user.email},
        },
        final_report={
            "executive_summary": req1.ai_summary,
            "root_cause_findings": "Upstream stripe-gateway timeouts caused 4.8% 502 error rate.",
            "recommendations": ["Drain saturated pods and monitor connection pool."],
        },
        is_demo=True,
        started_by=acting_user.id,
        started_at=now - timedelta(hours=5),
        completed_at=now - timedelta(hours=4, minutes=50),
    )
    wf2 = WorkflowRun(
        request_id=req2.id,
        thread_id=f"wf-demo-{uuid.uuid4().hex[:8]}",
        current_node="approval_gate",
        status="awaiting_approval",
        step_count=5,
        state_snapshot={
            "policy_result": {"verdict": "require_approval", "risk_score": 0.78},
        },
        is_demo=True,
        started_by=acting_user.id,
        started_at=now - timedelta(minutes=35),
    )
    wf3 = WorkflowRun(
        request_id=req3.id,
        thread_id=f"wf-demo-{uuid.uuid4().hex[:8]}",
        current_node="reporting",
        status="completed",
        step_count=7,
        state_snapshot={
            "policy_result": {"verdict": "auto_approve", "risk_score": 0.2},
        },
        final_report={
            "executive_summary": req3.ai_summary,
            "root_cause_findings": "All auth-gateway probes passed within SLO.",
            "recommendations": ["No remediation needed."],
        },
        is_demo=True,
        started_by=acting_user.id,
        started_at=now - timedelta(days=1, hours=2),
        completed_at=now - timedelta(days=1, hours=1, minutes=58),
    )
    wf4 = WorkflowRun(
        request_id=req4.id,
        thread_id=f"wf-demo-{uuid.uuid4().hex[:8]}",
        current_node="reporting",
        status="rejected",
        step_count=6,
        state_snapshot={
            "policy_result": {"verdict": "require_approval", "risk_score": 0.72},
            "approval_result": {"status": "rejected", "decided_by_email": acting_user.email},
        },
        final_report={
            "executive_summary": req4.ai_summary,
            "root_cause_findings": "Deployment paused by Policy Agent and rejected by Approver.",
            "recommendations": ["Reschedule deployment for off-peak maintenance window."],
        },
        is_demo=True,
        started_by=acting_user.id,
        started_at=now - timedelta(days=2),
        completed_at=now - timedelta(days=2) + timedelta(minutes=15),
    )
    db.add_all([wf1, wf2, wf3, wf4])
    db.flush()

    app1 = ApprovalRequest(
        workflow_run_id=wf1.id,
        request_id=req1.id,
        proposed_action="[DEMO] Create critical incident ticket & notify #sre-incident-response",
        proposed_tools=[{"tool_name": "incident_ticket_create"}, {"tool_name": "notification_dispatch"}],
        reason="Critical error rate (4.8%) on payments-api requires authorized incident escalation.",
        evidence={"service_health": {"service": "payments-api", "status": "degraded", "error_rate_pct": 4.8}},
        policy_verdict="require_approval",
        risk_score=0.85,
        status="approved",
        decided_by=acting_user.id,
        decided_by_email=acting_user.email,
        decision_comment="Approved for immediate SRE triage.",
        decided_at=now - timedelta(hours=4, minutes=52),
        is_demo=True,
        created_at=now - timedelta(hours=4, minutes=55),
    )
    app2 = ApprovalRequest(
        workflow_run_id=wf2.id,
        request_id=req2.id,
        proposed_action="[DEMO] Escalate postgres-orders pool saturation & notify DBA on-call",
        proposed_tools=[{"tool_name": "incident_ticket_create"}, {"tool_name": "notification_dispatch"}],
        reason="High priority infrastructure degradation (91% pool utilization on read-replica-02).",
        evidence={"service_health": {"service": "postgres-orders", "status": "degraded", "p95_latency_ms": 195}},
        policy_verdict="require_approval",
        risk_score=0.78,
        status="pending",
        is_demo=True,
        created_at=now - timedelta(minutes=32),
    )
    app3 = ApprovalRequest(
        workflow_run_id=wf4.id,
        request_id=req4.id,
        proposed_action="[DEMO] Authorize production deployment window for edge-proxy",
        proposed_tools=[{"tool_name": "notification_dispatch"}],
        reason="Production deployment change requires Change Advisory authorization.",
        evidence={"service_health": {"service": "edge-proxy", "status": "healthy"}},
        policy_verdict="require_approval",
        risk_score=0.72,
        status="rejected",
        decided_by=acting_user.id,
        decided_by_email=acting_user.email,
        decision_comment="Peak-traffic freeze window active; reschedule to Monday 02:00 UTC.",
        decided_at=now - timedelta(days=2) + timedelta(minutes=15),
        is_demo=True,
        created_at=now - timedelta(days=2) + timedelta(minutes=3),
    )
    db.add_all([app1, app2, app3])

    ticket1 = IncidentTicket(
        ticket_number=f"INC-DEMO-{uuid.uuid4().hex[:4].upper()}",
        title="[DEMO] Payments API upstream 502 spike",
        description="Created via ForgeOps demo workflow for payments-api stripe-gateway timeouts.",
        service_name="payments-api",
        severity="critical",
        status="mitigated",
        assignee="oncall-sre",
        resolution_note="Saturated pods drained; monitoring recovery.",
        linked_request_id=req1.id,
        is_demo=True,
        created_at=now - timedelta(hours=4, minutes=50),
    )
    db.add(ticket1)

    # Sample tool execution telemetry for observability charts
    db.add_all(
        [
            ToolExecution(
                workflow_run_id=wf1.id,
                request_id=req1.id,
                tool_name="service_health_check",
                risk_level="read",
                arguments={"service_name": "payments-api"},
                result={"status": "degraded", "error_rate_pct": 4.8},
                status="success",
                duration_ms=14.2,
                retry_attempt=0,
                executed_at=now - timedelta(hours=4, minutes=56),
            ),
            ToolExecution(
                workflow_run_id=wf1.id,
                request_id=req1.id,
                tool_name="incident_ticket_create",
                risk_level="write",
                arguments={"service_name": "payments-api", "severity": "critical"},
                result={"ticket_number": ticket1.ticket_number, "status": "open"},
                status="success",
                duration_ms=22.6,
                retry_attempt=0,
                executed_at=now - timedelta(hours=4, minutes=51),
            ),
        ]
    )

    audit_service.record_event(
        db,
        event_type="demo.seeded",
        resource_type="system",
        actor_id=acting_user.id,
        actor_email=acting_user.email,
        details={
            "is_demo": True,
            "requests": 4,
            "workflows": 4,
            "approvals": 3,
            "documents": docs_created,
        },
        commit=False,
    )
    db.commit()

    return DemoSeedResponse(
        seeded=True,
        message="Synthetic enterprise demo data seeded successfully (tagged is_demo=True).",
        requests_created=4,
        workflows_created=4,
        approvals_created=3,
        documents_created=docs_created,
        incidents_created=1,
    )


def clear_demo_data(db: Session, *, acting_user: User) -> dict[str, int]:
    """Delete ONLY synthetic demo records (`is_demo=True`), preserving live data."""
    demo_wf_ids = [
        row[0]
        for row in db.query(WorkflowRun.id).filter(WorkflowRun.is_demo.is_(True)).all()
    ]
    if demo_wf_ids:
        db.query(ToolExecution).filter(
            ToolExecution.workflow_run_id.in_(demo_wf_ids)
        ).delete(synchronize_session=False)

    approvals_deleted = (
        db.query(ApprovalRequest).filter(ApprovalRequest.is_demo.is_(True)).delete()
    )
    tickets_deleted = (
        db.query(IncidentTicket).filter(IncidentTicket.is_demo.is_(True)).delete()
    )
    workflows_deleted = (
        db.query(WorkflowRun).filter(WorkflowRun.is_demo.is_(True)).delete()
    )
    requests_deleted = (
        db.query(OperationalRequest)
        .filter(OperationalRequest.is_demo.is_(True))
        .delete()
    )

    audit_service.record_event(
        db,
        event_type="demo.cleared",
        resource_type="system",
        actor_id=acting_user.id,
        actor_email=acting_user.email,
        details={
            "requests_deleted": requests_deleted,
            "workflows_deleted": workflows_deleted,
            "approvals_deleted": approvals_deleted,
            "tickets_deleted": tickets_deleted,
        },
        commit=False,
    )
    db.commit()
    return {
        "requests_deleted": requests_deleted,
        "workflows_deleted": workflows_deleted,
        "approvals_deleted": approvals_deleted,
        "tickets_deleted": tickets_deleted,
    }
