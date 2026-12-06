"""Explicit LangGraph StateGraph definition with conditional routing and HITL interrupt."""

from langgraph.graph import END, START, StateGraph

from app.agents.checkpointer import SQLAlchemyCheckpointSaver
from app.agents.nodes.approval import approval_gate_node
from app.agents.nodes.execution import execution_node
from app.agents.nodes.intake import intake_node
from app.agents.nodes.investigation import investigation_node
from app.agents.nodes.knowledge import knowledge_node
from app.agents.nodes.policy import policy_node
from app.agents.nodes.reporting import reporting_node
from app.agents.nodes.verification import verification_node
from app.agents.state import ForgeOpsState


def _route_after_policy(state: ForgeOpsState) -> str:
    verdict = (state.get("policy_result") or {}).get("verdict", "require_approval")
    if verdict == "deny":
        return "reporting"
    if verdict == "auto_approve":
        return "execution"
    return "approval_gate"


def _route_after_approval(state: ForgeOpsState) -> str:
    status = (state.get("approval_result") or {}).get("status", "rejected")
    if status == "approved":
        return "execution"
    return "reporting"


def build_forgeops_graph():
    """Compile the ForgeOps StateGraph with durable SQLAlchemy checkpointing."""
    builder = StateGraph(ForgeOpsState)

    builder.add_node("intake", intake_node)
    builder.add_node("investigation", investigation_node)
    builder.add_node("knowledge", knowledge_node)
    builder.add_node("policy", policy_node)
    builder.add_node("approval_gate", approval_gate_node)
    builder.add_node("execution", execution_node)
    builder.add_node("verification", verification_node)
    builder.add_node("reporting", reporting_node)

    builder.add_edge(START, "intake")
    builder.add_edge("intake", "investigation")
    builder.add_edge("investigation", "knowledge")
    builder.add_edge("knowledge", "policy")

    builder.add_conditional_edges(
        "policy",
        _route_after_policy,
        {
            "reporting": "reporting",
            "approval_gate": "approval_gate",
            "execution": "execution",
        },
    )

    builder.add_conditional_edges(
        "approval_gate",
        _route_after_approval,
        {
            "execution": "execution",
            "reporting": "reporting",
        },
    )

    builder.add_edge("execution", "verification")
    builder.add_edge("verification", "reporting")
    builder.add_edge("reporting", END)

    checkpointer = SQLAlchemyCheckpointSaver()
    return builder.compile(checkpointer=checkpointer)


forgeops_graph = build_forgeops_graph()
