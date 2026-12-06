"""Investigation Agent node: runs read-only diagnostics via Tool Execution Center."""

from app.agents.context import open_agent_session
from app.agents.nodes.common import trace_step
from app.agents.state import ForgeOpsState
from app.services import tool_service


def investigation_node(state: ForgeOpsState) -> dict:
    """Gather service health, logs, and platform operational status."""
    target_service = (
        state.get("intake_result", {}).get("target_service")
        or state.get("target_service")
        or "auth-gateway"
    )
    wf_id = state.get("workflow_run_id")
    req_id = state.get("request_id")

    with open_agent_session() as db:
        health_exec, _ = tool_service.execute_tool(
            db,
            tool_name="service_health_check",
            arguments={"service_name": target_service},
            workflow_run_id=wf_id,
            request_id=req_id,
        )
        logs_exec, _ = tool_service.execute_tool(
            db,
            tool_name="application_log_search",
            arguments={"service_name": target_service, "limit": 10},
            workflow_run_id=wf_id,
            request_id=req_id,
        )
        status_exec, _ = tool_service.execute_tool(
            db,
            tool_name="operational_status_check",
            arguments={"environment": "production"},
            workflow_run_id=wf_id,
            request_id=req_id,
        )

        health_data = health_exec.result or {}
        logs_data = logs_exec.result or {}
        ops_data = status_exec.result or {}
        exec_ids = [health_exec.id, logs_exec.id, status_exec.id]

    service_status = health_data.get("status", "unknown")
    match_count = logs_data.get("match_count", 0)
    summary = (
        f"Investigated '{target_service}': status={service_status}, "
        f"error_rate={health_data.get('error_rate_pct')}%, "
        f"logs_found={match_count}."
    )
    step_count, trace = trace_step(
        state,
        node="investigation",
        agent_name="Investigation Agent",
        summary=summary,
    )

    return {
        "investigation_result": {
            "target_service": target_service,
            "service_health": health_data,
            "logs": logs_data.get("logs", []),
            "operational_status": ops_data,
            "tool_execution_ids": exec_ids,
            "summary": summary,
        },
        "step_count": step_count,
        "node_trace": trace,
    }
