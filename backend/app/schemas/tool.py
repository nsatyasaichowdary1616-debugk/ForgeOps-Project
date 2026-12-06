"""Pydantic schemas for Tool Execution Center and Incident Tickets."""

from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class ToolCatalogItem(BaseModel):
    """Metadata describing an allowlisted operational tool."""

    name: str
    description: str
    risk_level: str
    requires_approval_in_workflow: bool
    input_schema: dict[str, Any]


class ToolExecuteRequest(BaseModel):
    """Payload to invoke an allowlisted tool."""

    arguments: dict[str, Any] = Field(default_factory=dict)
    request_id: str | None = None
    idempotency_key: str | None = Field(default=None, max_length=128)


class ToolExecutionResponse(BaseModel):
    """Serialized tool execution telemetry record."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    workflow_run_id: str | None
    request_id: str | None
    tool_name: str
    risk_level: str
    arguments: dict[str, Any]
    result: dict[str, Any] | None
    status: str
    error_message: str | None
    duration_ms: float
    retry_attempt: int
    idempotency_key: str | None
    executed_by: str | None
    executed_at: datetime


class PaginatedToolExecutionsResponse(BaseModel):
    """Paginated tool execution history."""

    items: list[ToolExecutionResponse]
    total: int
    skip: int
    limit: int


class IncidentTicketResponse(BaseModel):
    """Serialized incident ticket record."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    ticket_number: str
    title: str
    description: str
    service_name: str
    severity: str
    status: str
    assignee: str | None
    resolution_note: str | None
    linked_request_id: str | None
    is_demo: bool
    created_at: datetime
    updated_at: datetime
