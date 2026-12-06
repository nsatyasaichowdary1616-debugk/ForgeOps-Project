"""Shared helper utilities for LangGraph agent nodes."""

from datetime import datetime, timezone
from typing import Any

from app.agents.context import open_agent_session
from app.agents.state import ForgeOpsState
from app.core.config import get_settings
from app.services import audit_service


def trace_step(
    state: ForgeOpsState,
    *,
    node: str,
    agent_name: str,
    summary: str,
    status: str = "completed",
) -> tuple[int, list[dict[str, Any]]]:
    """Increment step counter, enforce MAX_WORKFLOW_STEPS, and append trace entry."""
    settings = get_settings()
    next_step = int(state.get("step_count", 0)) + 1
    if next_step > settings.MAX_WORKFLOW_STEPS:
        raise RuntimeError(
            f"Workflow exceeded MAX_WORKFLOW_STEPS ({settings.MAX_WORKFLOW_STEPS})."
        )

    trace = list(state.get("node_trace") or [])
    trace.append(
        {
            "step": next_step,
            "node": node,
            "agent": agent_name,
            "status": status,
            "summary": summary,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
    )

    with open_agent_session() as db:
        audit_service.record_event(
            db,
            event_type=f"agent.{node}.{status}",
            resource_type="workflow",
            resource_id=state.get("workflow_run_id"),
            actor_email=agent_name,
            actor_type="agent",
            details={
                "request_code": state.get("request_code"),
                "step": next_step,
                "summary": summary,
            },
            commit=True,
        )

    return next_step, trace
