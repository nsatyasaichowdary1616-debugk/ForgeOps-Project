"""Human-in-the-Loop Approval Gate node using LangGraph interrupt()."""

from langgraph.types import interrupt

from app.agents.context import open_agent_session
from app.agents.nodes.common import trace_step
from app.agents.state import ForgeOpsState
from app.models.workflow import ApprovalRequest
from app.services import audit_service


def approval_gate_node(state: ForgeOpsState) -> dict:
    """Pause workflow via LangGraph interrupt() until an Approver/Admin decides."""
    wf_id = state["workflow_run_id"]
    req_id = state["request_id"]
    policy = state.get("policy_result") or {}
    investigation = state.get("investigation_result") or {}
    knowledge = state.get("knowledge_result") or {}

    proposed_actions = policy.get("proposed_actions") or []
    proposed_summary = (
        "; ".join(act.get("summary", act.get("tool_name", "action")) for act in proposed_actions)
        or f"Authorize operational workflow for {state.get('request_code')}"
    )

    with open_agent_session() as db:
        existing = (
            db.query(ApprovalRequest)
            .filter(ApprovalRequest.workflow_run_id == wf_id)
            .order_by(ApprovalRequest.created_at.desc())
            .first()
        )
        if existing is None:
            existing = ApprovalRequest(
                workflow_run_id=wf_id,
                request_id=req_id,
                proposed_action=proposed_summary[:255],
                proposed_tools=proposed_actions,
                reason=policy.get("reason", "Policy requires human authorization."),
                evidence={
                    "service_health": investigation.get("service_health"),
                    "recent_logs": (investigation.get("logs") or [])[:5],
                    "knowledge_citations": knowledge.get("citations", []),
                },
                policy_verdict=policy.get("verdict", "require_approval"),
                risk_score=float(policy.get("risk_score", 0.7)),
                status="pending",
                is_demo=False,
            )
            db.add(existing)
            db.flush()
            audit_service.record_event(
                db,
                event_type="approval.requested",
                resource_type="approval",
                resource_id=existing.id,
                actor_email="Policy Agent",
                actor_type="agent",
                details={
                    "workflow_run_id": wf_id,
                    "request_code": state.get("request_code"),
                    "proposed_action": existing.proposed_action,
                },
                commit=False,
            )
            db.commit()
            db.refresh(existing)

        approval_id = existing.id
        proposed_action_text = existing.proposed_action
        approval_reason = existing.reason

    # Interrupt execution and wait for Command(resume=...) from approval endpoint
    decision_payload = interrupt(
        {
            "approval_id": approval_id,
            "workflow_run_id": wf_id,
            "request_code": state.get("request_code"),
            "proposed_action": proposed_action_text,
            "reason": approval_reason,
        }
    )

    approved = bool((decision_payload or {}).get("approved", False))
    decided_by_email = (decision_payload or {}).get("decided_by_email", "unknown")
    comment = (decision_payload or {}).get("comment", "")
    status_str = "approved" if approved else "rejected"

    step_count, trace = trace_step(
        state,
        node="approval_gate",
        agent_name="Human Approval Center",
        summary=f"Decision={status_str} by {decided_by_email}"
        + (f" ({comment})" if comment else ""),
    )
    return {
        "approval_result": {
            "approval_id": approval_id,
            "status": status_str,
            "decided_by_email": decided_by_email,
            "comment": comment,
        },
        "step_count": step_count,
        "node_trace": trace,
    }
