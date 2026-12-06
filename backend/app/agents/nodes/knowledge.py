"""Knowledge Agent node: queries Enterprise Knowledge Center via semantic RAG."""

from app.agents.context import open_agent_session
from app.agents.nodes.common import trace_step
from app.agents.state import ForgeOpsState
from app.services import knowledge_service


def knowledge_node(state: ForgeOpsState) -> dict:
    """Retrieve grounded runbooks and policy passages relevant to the request."""
    target_service = state.get("target_service") or ""
    query_text = f"{state.get('title', '')} {target_service} {state.get('description', '')}".strip()
    with open_agent_session() as db:
        rag_response = knowledge_service.query_knowledge_center(
            db,
            query_text=query_text[:1500],
            top_k=3,
        )

    citations = [c.model_dump() for c in rag_response.citations]
    summary = (
        f"Retrieved {len(citations)} grounded passage(s) "
        f"(mode={rag_response.answer_mode})."
    )
    step_count, trace = trace_step(
        state,
        node="knowledge",
        agent_name="Knowledge Agent",
        summary=summary,
    )
    return {
        "knowledge_result": {
            "answer": rag_response.answer,
            "answer_mode": rag_response.answer_mode,
            "embedding_provider": rag_response.embedding_provider,
            "citations": citations,
            "summary": summary,
        },
        "step_count": step_count,
        "node_trace": trace,
    }
