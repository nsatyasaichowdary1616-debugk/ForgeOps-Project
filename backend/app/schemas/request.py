"""Pydantic schemas for operational request submission, updates, and queries."""

from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from app.models.request import RequestCategory, RequestPriority, RequestStatus


class RequestCreate(BaseModel):
    """Payload to submit a new operational request."""

    title: str = Field(..., min_length=5, max_length=200)
    description: str = Field(..., min_length=10, max_length=8000)
    category: RequestCategory = RequestCategory.INCIDENT
    priority: RequestPriority = RequestPriority.MEDIUM
    target_service: str | None = Field(default=None, max_length=100)
    idempotency_key: str | None = Field(default=None, max_length=128)


class RequestUpdate(BaseModel):
    """Payload to update mutable fields or cancel a submitted request."""

    category: RequestCategory | None = None
    priority: RequestPriority | None = None
    target_service: str | None = Field(default=None, max_length=100)
    cancel: bool = False
    reason: str | None = Field(default=None, max_length=500)


class WorkflowHistoryEntry(BaseModel):
    """Structured lifecycle event recorded on a request."""

    status: str
    actor: str
    note: str
    timestamp: str


class RequestResponse(BaseModel):
    """Full operational request representation."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    request_code: str
    title: str
    description: str
    category: RequestCategory
    priority: RequestPriority
    status: RequestStatus
    target_service: str | None
    ai_summary: str | None
    workflow_history: list[dict[str, Any]]
    is_demo: bool
    submitted_by: str
    created_at: datetime
    updated_at: datetime


class PaginatedRequestsResponse(BaseModel):
    """Paginated operational requests list."""

    items: list[RequestResponse]
    total: int
    skip: int
    limit: int
