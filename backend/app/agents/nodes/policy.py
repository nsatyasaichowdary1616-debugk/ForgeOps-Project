"""Policy Agent node: evaluates risk, compliance, and HITL authorization rules."""

from app.agents.nodes.common import trace_step
from app.agents.prompts.templates import (
    POLICY_PROMPT,
    PolicyOutput,
    call_structured_llm,
)
from app.agents.state import ForgeOpsState

_DENY_KEYWORDS = (
    "bypass approval",
    "disable audit",
    "drop production database",
    "exfiltrate",
    "disable authentication",
)


def _deterministic_policy(state: ForgeOpsState) -> dict:
    text = f"{state.get('title', '')} {state.get('description', '')}".lower()
    if any(kw in text for kw in _DENY_KEYWORDS):
        return {
            "verdict": "deny",
            "risk_score": 0.98,
            "reason": (
                "Policy violation: request attempts to bypass security, audit, or "
                "destructive data safeguards."
            ),
            "proposed_actions": [],
            "mode": "deterministic_policy",
        }

    intake = state.get("intake_result") or {}
    investigation = state.get("investigation_result") or {}
    svc_health = investigation.get("service_health") or {}

    priority = intake.get("classified_priority") or state.get("priority", "medium")
    category = intake.get("classified_category") or state.get("category", "incident")
    target_service = state.get("target_service") or "auth-gateway"
    svc_status = svc_health.get("status", "unknown")

    requires_human = (
        priority in {"high", "critical"}
        or category in {"incident", "security", "deployment", "access"}
        or svc_status in {"degraded", "down"}
    )

    if requires_human:
        proposed = [
            {
                "tool_name": "incident_ticket_create",
                "summary": f"Create incident ticket for {target_service} ({priority})",
                "arguments": {
                    "title": state.get("title", "Operational incident"),
                    "description": state.get("description", "Investigated by ForgeOps"),
                    "service_name": target_service,
                    "severity": priority,
                    "linked_request_id": state.get("request_id"),
                },
            },
            {
                "tool_name": "notification_dispatch",
                "summary": f"Notify on-call channel for {target_service}",
                "arguments": {
                    "channel": "slack",
                    "recipient": "#sre-incident-response",
                    "subject": f"[{priority.upper()}] {state.get('request_code')}: {target_service}",
                    "message": (
                        f"ForgeOps detected status={svc_status} on {target_service}. "
                        f"Authorized remediation ticket initiated."
                    ),
                    "severity": "critical" if priority == "critical" else "warning",
                },
            },
        ]
        risk_score = 0.85 if priority == "critical" or svc_status == "degraded" else 0.65
        return {
            "verdict": "require_approval",
            "risk_score": risk_score,
            "reason": (
                f"Human authorization required: priority={priority}, category={category}, "
                f"service_status={svc_status}. Proposed state-changing tools: "
                "incident_ticket_create, notification_dispatch."
            ),
            "proposed_actions": proposed,
            "mode": "deterministic_policy",
        }

    return {
        "verdict": "auto_approve",
        "risk_score": 0.2,
        "reason": (
            f"Low-risk read-only triage on healthy service '{target_service}' "
            f"(priority={priority}); no write tools required."
        ),
        "proposed_actions": [],
        "mode": "deterministic_policy",
    }


def policy_node(state: ForgeOpsState) -> dict:
    """Validate request and investigation findings against organizational policy."""
    # Always check hard safety denylist first before consulting any LLM
    text = f"{state.get('title', '')} {state.get('description', '')}".lower()
    if any(kw in text for kw in _DENY_KEYWORDS):
        policy_result = _deterministic_policy(state)
    else:
        llm_policy = call_structured_llm(
            system_prompt=POLICY_PROMPT,
            user_payload={
                "request_code": state.get("request_code"),
                "title": state.get("title"),
                "description": state.get("description"),
                "intake": state.get("intake_result"),
                "investigation": state.get("investigation_result"),
                "knowledge_citations": (state.get("knowledge_result") or {}).get("citations", []),
            },
            response_model=PolicyOutput,
        )
        if llm_policy is not None:
            policy_result = llm_policy.model_dump()
            policy_result["mode"] = "llm_structured"
            # Server-side policy guardrail: an LLM may never auto-approve write tools,
            # high/critical severity, degraded services, or elevated risk scores.
            intake = state.get("intake_result") or {}
            investigation = state.get("investigation_result") or {}
            svc_status = (investigation.get("service_health") or {}).get("status", "unknown")
            priority = intake.get("classified_priority") or state.get("priority", "medium")
            category = intake.get("classified_category") or state.get("category", "incident")
            has_write_actions = len(policy_result.get("proposed_actions") or []) > 0
            if policy_result.get("verdict") == "auto_approve" and (
                has_write_actions
                or priority in {"high", "critical"}
                or category in {"incident", "security", "deployment", "access"}
                or svc_status in {"degraded", "down"}
                or float(policy_result.get("risk_score", 0.0)) >= 0.6
            ):
                policy_result["verdict"] = "require_approval"
                policy_result["reason"] = (
                    f"{policy_result['reason']} [Enforced server-side HITL guardrail]"
                ).strip()
        else:
            policy_result = _deterministic_policy(state)

    step_count, trace = trace_step(
        state,
        node="policy",
        agent_name="Policy Agent",
        summary=f"Verdict={policy_result['verdict']} (risk={policy_result['risk_score']})",
    )
    return {
        "policy_result": policy_result,
        "step_count": step_count,
        "node_trace": trace,
    }
