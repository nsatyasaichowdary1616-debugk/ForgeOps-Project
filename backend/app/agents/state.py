"""Shared typed workflow state for the ForgeOps LangGraph pipeline."""

from typing import Any, TypedDict


class ForgeOpsState(TypedDict, total=False):
    """Typed state passed explicitly between ForgeOps LangGraph nodes."""

    # Request identity & input
    workflow_run_id: str
    thread_id: str
    request_id: str
    request_code: str
    title: str
    description: str
    category: str
    priority: str
    target_service: str | None
    submitted_by: str
    submitted_by_email: str

    # Specialized agent outputs
    intake_result: dict[str, Any]
    investigation_result: dict[str, Any]
    knowledge_result: dict[str, Any]
    policy_result: dict[str, Any]
    approval_result: dict[str, Any]
    execution_result: dict[str, Any]
    verification_result: dict[str, Any]
    final_report: dict[str, Any]

    # Control & observability metadata
    step_count: int
    node_trace: list[dict[str, Any]]
    error: str | None
