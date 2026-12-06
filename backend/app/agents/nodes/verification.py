"""Verification node: validates execution outcomes and re-checks service telemetry."""

from app.agents.context import open_agent_session
from app.agents.nodes.common import trace_step
from app.agents.state import ForgeOpsState
from app.services import tool_service


def verification_node(state: ForgeOpsState) -> dict:
    """Verify executed tool results and perform post-execution service status check."""
    executed = (state.get("execution_result") or {}).get("actions_executed", [])
    failed_actions = [item for item in executed if item.get("status") != "success"]

    target_service = state.get("target_service") or "auth-gateway"
    with open_agent_session() as db:
        recheck_exec, _ = tool_service.execute_tool(
            db,
            tool_name="service_health_check",
            arguments={"service_name": target_service},
            workflow_run_id=state.get("workflow_run_id"),
            request_id=state.get("request_id"),
        )
        recheck_status = recheck_exec.status
        recheck_result = recheck_exec.result

    verified = len(failed_actions) == 0 and recheck_status == "success"
    summary = (
        f"Verification {'passed' if verified else 'flagged failures'}: "
        f"{len(executed)} action(s) checked, {len(failed_actions)} failure(s)."
    )
    step_count, trace = trace_step(
        state,
        node="verification",
        agent_name="Verification Engine",
        summary=summary,
    )
    return {
        "verification_result": {
            "verified": verified,
            "failed_actions": failed_actions,
            "post_check_health": recheck_result,
            "summary": summary,
        },
        "step_count": step_count,
        "node_trace": trace,
    }
