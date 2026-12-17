"""Six modular deterministic enterprise operational tools."""

from typing import Any, Literal
import uuid

from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

from app.integrations.simulated_ops import get_operations_adapter
from app.models.tool import IncidentTicket
from app.tools.base import BaseTool, ToolExecutionError, ToolRiskLevel


def _strip_required(value: str, *, min_len: int, field_name: str) -> str:
    cleaned = value.strip()
    if len(cleaned) < min_len:
        raise ValueError(f"{field_name} must contain at least {min_len} non-whitespace characters.")
    return cleaned


# --- 1. Service Health Check ---
class ServiceHealthCheckArgs(BaseModel):
    service_name: str = Field(..., min_length=2, max_length=100)

    @field_validator("service_name")
    @classmethod
    def validate_service_name(cls, v: str) -> str:
        return _strip_required(v, min_len=2, field_name="service_name")


class ServiceHealthCheckTool(BaseTool):
    name = "service_health_check"
    description = "Check real-time health, latency, error rate, and dependencies of an enterprise service."
    risk_level = ToolRiskLevel.READ
    args_schema = ServiceHealthCheckArgs
    requires_approval_in_workflow = False

    def run(self, args: ServiceHealthCheckArgs, db: Session) -> dict[str, Any]:
        adapter = get_operations_adapter()
        return adapter.check_service_health(args.service_name)


# --- 2. Application Log Search ---
class ApplicationLogSearchArgs(BaseModel):
    service_name: str = Field(..., min_length=2, max_length=100)
    query: str | None = Field(default=None, max_length=200)
    level: Literal["INFO", "WARN", "ERROR"] | None = None
    limit: int = Field(default=10, ge=1, le=50)

    @field_validator("service_name")
    @classmethod
    def validate_service_name(cls, v: str) -> str:
        return _strip_required(v, min_len=2, field_name="service_name")


class ApplicationLogSearchTool(BaseTool):
    name = "application_log_search"
    description = "Search structured application logs by service, severity level, and keyword."
    risk_level = ToolRiskLevel.READ
    args_schema = ApplicationLogSearchArgs
    requires_approval_in_workflow = False

    def run(self, args: ApplicationLogSearchArgs, db: Session) -> dict[str, Any]:
        adapter = get_operations_adapter()
        entries = adapter.search_logs(
            service_name=args.service_name,
            query=args.query,
            level=args.level,
            limit=args.limit,
        )
        return {
            "service_name": args.service_name.strip().lower(),
            "match_count": len(entries),
            "logs": entries,
        }


# --- 3. Operational Status Check ---
class OperationalStatusCheckArgs(BaseModel):
    environment: Literal["production", "staging", "development"] = "production"


class OperationalStatusCheckTool(BaseTool):
    name = "operational_status_check"
    description = "Inspect overall platform operational health across registered services."
    risk_level = ToolRiskLevel.READ
    args_schema = OperationalStatusCheckArgs
    requires_approval_in_workflow = False

    def run(self, args: OperationalStatusCheckArgs, db: Session) -> dict[str, Any]:
        adapter = get_operations_adapter()
        return adapter.get_operational_status(args.environment)


# --- 4. Incident Ticket Creation ---
class IncidentTicketCreateArgs(BaseModel):
    title: str = Field(..., min_length=5, max_length=200)
    description: str = Field(..., min_length=10, max_length=4000)
    service_name: str = Field(..., min_length=2, max_length=100)
    severity: Literal["low", "medium", "high", "critical"] = "medium"
    assignee: str | None = Field(default=None, max_length=120)
    linked_request_id: str | None = Field(default=None, max_length=36)

    @field_validator("title")
    @classmethod
    def validate_title(cls, v: str) -> str:
        return _strip_required(v, min_len=5, field_name="title")

    @field_validator("description")
    @classmethod
    def validate_description(cls, v: str) -> str:
        return _strip_required(v, min_len=10, field_name="description")

    @field_validator("service_name")
    @classmethod
    def validate_service_name(cls, v: str) -> str:
        return _strip_required(v, min_len=2, field_name="service_name")


class IncidentTicketCreateTool(BaseTool):
    name = "incident_ticket_create"
    description = "Create a tracked enterprise incident ticket for an impacted service."
    risk_level = ToolRiskLevel.WRITE
    args_schema = IncidentTicketCreateArgs
    requires_approval_in_workflow = True

    def run(self, args: IncidentTicketCreateArgs, db: Session) -> dict[str, Any]:
        ticket_number = f"INC-{uuid.uuid4().hex[:6].upper()}"
        ticket = IncidentTicket(
            ticket_number=ticket_number,
            title=args.title.strip(),
            description=args.description.strip(),
            service_name=args.service_name.strip().lower(),
            severity=args.severity,
            status="open",
            assignee=args.assignee.strip() if args.assignee else "oncall-sre",
            linked_request_id=args.linked_request_id,
        )
        db.add(ticket)
        db.flush()
        return {
            "ticket_id": ticket.id,
            "ticket_number": ticket.ticket_number,
            "status": ticket.status,
            "severity": ticket.severity,
            "service_name": ticket.service_name,
            "assignee": ticket.assignee,
        }


# --- 5. Incident Ticket Update ---
class IncidentTicketUpdateArgs(BaseModel):
    ticket_number: str = Field(..., min_length=4, max_length=32)
    status: Literal["open", "investigating", "mitigated", "resolved", "closed"] | None = None
    assignee: str | None = Field(default=None, max_length=120)
    resolution_note: str | None = Field(default=None, max_length=2000)


class IncidentTicketUpdateTool(BaseTool):
    name = "incident_ticket_update"
    description = "Update status, assignee, or resolution notes on an existing incident ticket."
    risk_level = ToolRiskLevel.WRITE
    args_schema = IncidentTicketUpdateArgs
    requires_approval_in_workflow = True

    def run(self, args: IncidentTicketUpdateArgs, db: Session) -> dict[str, Any]:
        ticket = (
            db.query(IncidentTicket)
            .filter(IncidentTicket.ticket_number == args.ticket_number.strip().upper())
            .first()
        )
        if ticket is None:
            raise ToolExecutionError(
                f"Incident ticket '{args.ticket_number}' not found.",
                retryable=False,
            )

        if args.status is not None:
            ticket.status = args.status
        if args.assignee is not None:
            ticket.assignee = args.assignee.strip()
        if args.resolution_note is not None:
            ticket.resolution_note = args.resolution_note.strip()
        db.flush()

        return {
            "ticket_id": ticket.id,
            "ticket_number": ticket.ticket_number,
            "status": ticket.status,
            "assignee": ticket.assignee,
            "resolution_note": ticket.resolution_note,
        }


# --- 6. Notification Dispatch ---
class NotificationDispatchArgs(BaseModel):
    channel: Literal["slack", "pagerduty", "email"] = "slack"
    recipient: str = Field(..., min_length=2, max_length=150)
    subject: str = Field(..., min_length=3, max_length=200)
    message: str = Field(..., min_length=5, max_length=2000)
    severity: Literal["info", "warning", "critical"] = "info"

    @field_validator("recipient")
    @classmethod
    def validate_recipient(cls, v: str) -> str:
        return _strip_required(v, min_len=2, field_name="recipient")

    @field_validator("subject")
    @classmethod
    def validate_subject(cls, v: str) -> str:
        return _strip_required(v, min_len=3, field_name="subject")

    @field_validator("message")
    @classmethod
    def validate_message(cls, v: str) -> str:
        return _strip_required(v, min_len=5, field_name="message")


class NotificationDispatchTool(BaseTool):
    name = "notification_dispatch"
    description = "Dispatch an operational alert or status notification to Slack, PagerDuty, or Email."
    risk_level = ToolRiskLevel.WRITE
    args_schema = NotificationDispatchArgs
    requires_approval_in_workflow = True

    def run(self, args: NotificationDispatchArgs, db: Session) -> dict[str, Any]:
        adapter = get_operations_adapter()
        return adapter.send_notification(
            channel=args.channel,
            recipient=args.recipient,
            subject=args.subject,
            message=args.message,
            severity=args.severity,
        )
