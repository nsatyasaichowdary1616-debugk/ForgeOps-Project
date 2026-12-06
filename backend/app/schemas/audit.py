"""Pydantic schemas for audit log queries and responses."""

from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict


class AuditLogResponse(BaseModel):
    """Serialized audit log record."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    actor_id: str | None
    actor_email: str | None
    actor_type: str
    event_type: str
    resource_type: str
    resource_id: str | None
    status: str
    details: dict[str, Any]
    correlation_id: str | None
    created_at: datetime


class PaginatedAuditLogsResponse(BaseModel):
    """Paginated audit log response envelope."""

    items: list[AuditLogResponse]
    total: int
    skip: int
    limit: int
