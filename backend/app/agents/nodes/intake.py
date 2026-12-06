"""Intake Agent node: request normalization, service extraction, and classification."""

from app.agents.nodes.common import trace_step
from app.agents.prompts.templates import (
    INTAKE_PROMPT,
    IntakeOutput,
    call_structured_llm,
)
from app.agents.state import ForgeOpsState

_KNOWN_SERVICES = (
    "payments-api",
    "auth-gateway",
    "postgres-orders",
    "edge-proxy",
    "billing-worker",
)


def _infer_target_service(state: ForgeOpsState) -> str:
    explicit = (state.get("target_service") or "").strip().lower()
    if explicit:
        return explicit
    haystack = f"{state.get('title', '')} {state.get('description', '')}".lower()
    for svc in _KNOWN_SERVICES:
        if svc in haystack:
            return svc
    return "payments-api" if "payment" in haystack else "auth-gateway"


def _infer_intent(category: str, description: str) -> str:
    lower = description.lower()
    if any(kw in lower for kw in ("502", "outage", "timeout", "latency", "error", "spike")):
        return "investigate_service_degradation"
    if any(kw in lower for kw in ("cert", "tls", "rotate", "token", "secret")):
        return "security_remediation"
    if any(kw in lower for kw in ("access", "permission", "vpn", "role")):
        return "access_provisioning"
    if category == "deployment":
        return "deployment_verification"
    return "operational_triage"


def intake_node(state: ForgeOpsState) -> dict:
    """Classify the operational request and extract normalized routing attributes."""
    llm_output = call_structured_llm(
        system_prompt=INTAKE_PROMPT,
        user_payload={
            "title": state.get("title"),
            "description": state.get("description"),
            "submitted_category": state.get("category"),
            "submitted_priority": state.get("priority"),
            "target_service": state.get("target_service"),
        },
        response_model=IntakeOutput,
    )

    if llm_output is not None:
        intake_result = llm_output.model_dump()
        intake_result["mode"] = "llm_structured"
    else:
        target_svc = _infer_target_service(state)
        category = state.get("category", "incident")
        priority = state.get("priority", "medium")
        intent = _infer_intent(category, state.get("description", ""))
        intake_result = {
            "intent": intent,
            "classified_category": category,
            "classified_priority": priority,
            "target_service": target_svc,
            "summary": (
                f"Classified as {category} ({priority}) targeting '{target_svc}' "
                f"with intent '{intent}'."
            ),
            "mode": "deterministic_rules",
        }

    step_count, trace = trace_step(
        state,
        node="intake",
        agent_name="Intake Agent",
        summary=intake_result["summary"],
    )
    return {
        "target_service": intake_result["target_service"],
        "intake_result": intake_result,
        "step_count": step_count,
        "node_trace": trace,
    }
