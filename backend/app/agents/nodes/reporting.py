"""Reporting Agent node: generates final structured operational report."""

from app.agents.nodes.common import trace_step
from app.agents.prompts.templates import (
    REPORTING_PROMPT,
    OperationalReportOutput,
    call_structured_llm,
)
from app.agents.state import ForgeOpsState


def reporting_node(state: ForgeOpsState) -> dict:
    """Produce a structured operational report summarizing the full workflow."""
    intake = state.get("intake_result") or {}
    investigation = state.get("investigation_result") or {}
    knowledge = state.get("knowledge_result") or {}
    policy = state.get("policy_result") or {}
    approval = state.get("approval_result") or {}
    execution = state.get("execution_result") or {}
    verification = state.get("verification_result") or {}

    llm_report = call_structured_llm(
        system_prompt=REPORTING_PROMPT,
        user_payload={
            "request_code": state.get("request_code"),
            "title": state.get("title"),
            "intake": intake,
            "investigation": investigation,
            "knowledge_citations": knowledge.get("citations", []),
            "policy": policy,
            "approval": approval,
            "execution": execution,
            "verification": verification,
        },
        response_model=OperationalReportOutput,
    )

    if llm_report is not None:
        report_dict = llm_report.model_dump()
        report_dict["mode"] = "llm_structured"
    else:
        actions = [
            f"{item['tool_name']}: {item['status']} ({item.get('result')})"
            for item in execution.get("actions_executed", [])
        ]
        citations = knowledge.get("citations", [])
        svc_health = investigation.get("service_health") or {}
        svc_name = investigation.get("target_service") or state.get("target_service")

        if policy.get("verdict") == "deny":
            outcome_summary = f"Request {state.get('request_code')} was DENIED by Policy Agent."
        elif approval.get("status") == "rejected":
            outcome_summary = (
                f"Request {state.get('request_code')} was REJECTED during human approval "
                f"by {approval.get('decided_by_email')}."
            )
        else:
            outcome_summary = (
                f"Completed workflow for {state.get('request_code')} targeting '{svc_name}' "
                f"(status={svc_health.get('status', 'unknown')})."
            )

        report_dict = {
            "executive_summary": outcome_summary,
            "root_cause_findings": (
                f"{intake.get('summary', '')} {investigation.get('summary', '')} "
                f"Knowledge references found: {len(citations)}."
            ).strip(),
            "policy_and_approval_summary": (
                f"Policy verdict: {policy.get('verdict')} (risk={policy.get('risk_score')}). "
                f"Approval: {approval.get('status', 'not_required')}"
                + (
                    f" by {approval.get('decided_by_email')}"
                    if approval.get("decided_by_email")
                    else ""
                )
                + "."
            ),
            "actions_taken": actions or ["Read-only investigation & knowledge retrieval only."],
            "recommendations": [
                svc_health.get("notes") or "Continue monitoring service SLOs.",
                *(
                    [f"Review cited document: {citations[0]['filename']}"]
                    if citations
                    else []
                ),
            ],
            "mode": "deterministic_structured",
        }

    report_dict["citations"] = knowledge.get("citations", [])
    report_dict["verified"] = verification.get("verified")

    step_count, trace = trace_step(
        state,
        node="reporting",
        agent_name="Reporting Agent",
        summary=report_dict["executive_summary"],
    )
    return {
        "final_report": report_dict,
        "step_count": step_count,
        "node_trace": trace,
    }
