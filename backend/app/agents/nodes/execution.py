"""Execution Agent node: runs authorized write tools with backend approval check."""

from app.agents.context import open_agent_session
from app.agents.nodes.common import trace_step
from app.agents.state import ForgeOpsState
from app.services import tool_service


def execution_node(state: ForgeOpsState) -> dict:
    """Execute proposed tools ONLY when authorized by policy or human approval."""
    policy = state.get("policy_result") or {}
    approval = state.get("approval_result") or {}
    verdict = policy.get("verdict")
    approval_status = approval.get("status")

    # Defense-in-depth: never allow an agent to bypass authorization
    if verdict == "deny":
        raise RuntimeError("Authorization denied by Policy Agent; execution blocked.")
    if verdict != "auto_approve" and approval_status != "approved":
        raise RuntimeError(
            "Execution blocked: human approval is required and has not been granted."
        )

    wf_id = state["workflow_run_id"]
    req_id = state["request_id"]
    proposed_actions = policy.get("proposed_actions") or []
    executed_records = []

    with open_agent_session() as db:
        for idx, action in enumerate(proposed_actions):
            tool_name = action["tool_name"]
            args = dict(action.get("arguments") or {})
            idem_key = f"wf-{wf_id}-{idx}-{tool_name}"
            execution, _ = tool_service.execute_tool(
                db,
                tool_name=tool_name,
                arguments=args,
                bypass_direct_write_rbac=True,
                workflow_run_id=wf_id,
                request_id=req_id,
                idempotency_key=idem_key,
            )
            executed_records.append(
                {
                    "execution_id": execution.id,
                    "tool_name": execution.tool_name,
                    "status": execution.status,
                    "result": execution.result,
                    "error_message": execution.error_message,
                    "duration_ms": execution.duration_ms,
                }
            )

    summary = (
        f"Executed {len(executed_records)} authorized tool action(s)."
        if executed_records
        else "No state-changing tool actions required."
    )
    step_count, trace = trace_step(
        state,
        node="execution",
        agent_name="Execution Agent",
        summary=summary,
    )
    return {
        "execution_result": {
            "actions_executed": executed_records,
            "summary": summary,
        },
        "step_count": step_count,
        "node_trace": trace,
    }
