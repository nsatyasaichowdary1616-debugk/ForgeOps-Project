"""Pydantic schemas for operational request submission, updates, and queries."""

from datetime import datetime
import re
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.request import RequestCategory, RequestPriority, RequestStatus

_SERVICE_SLUG_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9._-]{1,99}$")


def _clean_text(value: str) -> str:
    if "\x00" in value:
        raise ValueError("Null bytes are not permitted.")
    return value.strip()


def _validate_target_service(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    if not _SERVICE_SLUG_RE.match(cleaned):
        raise ValueError(
            "target_service must be 2-100 alphanumeric characters ('.', '_', '-' allowed)."
        )
    return cleaned


class RequestCreate(BaseModel):
    """Payload to submit a new operational request."""

    title: str = Field(..., min_length=5, max_length=200)
    description: str = Field(..., min_length=10, max_length=8000)
    category: RequestCategory = RequestCategory.INCIDENT
    priority: RequestPriority = RequestPriority.MEDIUM
    target_service: str | None = Field(default=None, max_length=100)
    idempotency_key: str | None = Field(default=None, max_length=128)

    @field_validator("title", "description")
    @classmethod
    def sanitize_text(cls, v: str) -> str:
        return _clean_text(v)

    @field_validator("target_service")
    @classmethod
    def validate_service(cls, v: str | None) -> str | None:
        return _validate_target_service(v)


class RequestUpdate(BaseModel):
    """Payload to update mutable fields or cancel a submitted request."""

    category: RequestCategory | None = None
    priority: RequestPriority | None = None
    target_service: str | None = Field(default=None, max_length=100)
    cancel: bool = False
    reason: str | None = Field(default=None, max_length=500)

    @field_validator("target_service")
    @classmethod
    def validate_service(cls, v: str | None) -> str | None:
        return _validate_target_service(v)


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
