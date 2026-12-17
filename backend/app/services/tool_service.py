"""Service layer governing allowlisted tool execution, retries, idempotency, and audit."""

import logging
import time
from typing import Any

from fastapi import HTTPException, status
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import UserRole
from app.models.tool import IncidentTicket, ToolExecution
from app.models.user import User
from app.schemas.tool import ToolCatalogItem
from app.services import audit_service
from app.tools.base import ToolExecutionError, ToolRiskLevel
from app.tools.registry import tool_registry

logger = logging.getLogger("forgeops.tools")


def list_available_tools() -> list[ToolCatalogItem]:
    """Return catalog metadata for all allowlisted tools."""
    return [
        ToolCatalogItem(
            name=tool.name,
            description=tool.description,
            risk_level=tool.risk_level.value,
            requires_approval_in_workflow=tool.requires_approval_in_workflow,
            input_schema=tool.args_schema.model_json_schema(),
        )
        for tool in tool_registry.list_tools()
    ]


def execute_tool(
    db: Session,
    *,
    tool_name: str,
    arguments: dict[str, Any],
    acting_user: User | None = None,
    bypass_direct_write_rbac: bool = False,
    workflow_run_id: str | None = None,
    request_id: str | None = None,
    idempotency_key: str | None = None,
) -> tuple[ToolExecution, bool]:
    """Validate, authorize, and execute an allowlisted tool with retry & telemetry.

    `bypass_direct_write_rbac=True` is reserved strictly for internal workflow execution
    after Policy + Human Approval gates have authorized the action.
    Returns `(ToolExecution, is_idempotent_replay)`.
    """
    tool = tool_registry.get(tool_name)

    # Server-side RBAC check on direct API calls
    if acting_user is not None and not bypass_direct_write_rbac:
        if acting_user.role == UserRole.VIEWER.value:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Viewers have read-only portal access and cannot execute tools.",
            )
        if tool.risk_level == ToolRiskLevel.WRITE and acting_user.role not in {
            UserRole.APPROVER.value,
            UserRole.ADMIN.value,
        }:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=(
                    f"Tool '{tool.name}' performs state-changing operations and requires "
                    "approver/admin authorization or an approved workflow."
                ),
            )

    # Idempotency check
    cleaned_idem = idempotency_key.strip() if idempotency_key else None
    if cleaned_idem:
        existing = (
            db.query(ToolExecution)
            .filter(ToolExecution.idempotency_key == cleaned_idem)
            .first()
        )
        if existing is not None:
            if existing.tool_name != tool.name:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Idempotency key already used for a different tool.",
                )
            audit_service.record_event(
                db,
                event_type="tool.idempotent_replay",
                resource_type="tool",
                resource_id=existing.id,
                actor_id=acting_user.id if acting_user else None,
                actor_email=acting_user.email if acting_user else "system",
                actor_type="user" if acting_user else "agent",
                details={"tool_name": tool.name, "idempotency_key": cleaned_idem},
            )
            return existing, True

    # Validate arguments against the tool's Pydantic schema
    try:
        parsed_args = tool.args_schema.model_validate(arguments)
    except ValidationError as exc:
        formatted_errors = [
            {
                "field": ".".join(str(part) for part in err.get("loc", [])),
                "message": err.get("msg", "Invalid tool argument."),
            }
            for err in exc.errors()
        ]
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=formatted_errors,
        ) from exc

    settings = get_settings()
    max_retries = settings.MAX_AGENT_RETRIES
    start_time = time.perf_counter()
    last_error: str | None = None
    result_payload: dict[str, Any] | None = None
    exec_status = "failed"
    attempts_used = 0

    for attempt in range(max_retries + 1):
        attempts_used = attempt
        try:
            result_payload = tool.run(parsed_args, db)
            exec_status = "success"
            last_error = None
            break
        except ToolExecutionError as exc:
            db.rollback()
            last_error = str(exc)
            if not exc.retryable or attempt >= max_retries:
                break
        except Exception as exc:
            db.rollback()
            last_error = f"Unexpected tool execution error: {exc}"
            logger.exception("Tool '%s' failed on attempt %d", tool.name, attempt)
            break

    duration_ms = round((time.perf_counter() - start_time) * 1000, 2)

    execution = ToolExecution(
        workflow_run_id=workflow_run_id,
        request_id=request_id,
        tool_name=tool.name,
        risk_level=tool.risk_level.value,
        arguments=parsed_args.model_dump(mode="json"),
        result=result_payload,
        status=exec_status,
        error_message=last_error,
        duration_ms=duration_ms,
        retry_attempt=attempts_used,
        idempotency_key=cleaned_idem,
        executed_by=acting_user.id if acting_user else None,
    )
    db.add(execution)
    db.flush()

    audit_service.record_event(
        db,
        event_type=f"tool.{tool.name}",
        resource_type="tool",
        resource_id=execution.id,
        actor_id=acting_user.id if acting_user else None,
        actor_email=acting_user.email if acting_user else "execution-agent",
        actor_type="user" if acting_user else "agent",
        status="success" if exec_status == "success" else "failure",
        details={
            "tool_name": tool.name,
            "risk_level": tool.risk_level.value,
            "duration_ms": duration_ms,
            "retry_attempt": attempts_used,
            "error_message": last_error,
        },
        commit=False,
    )
    db.commit()
    db.refresh(execution)
    return execution, False


def list_tool_executions(
    db: Session,
    *,
    tool_name: str | None = None,
    status_filter: str | None = None,
    skip: int = 0,
    limit: int = 50,
) -> tuple[list[ToolExecution], int]:
    """Query paginated tool execution history."""
    query = db.query(ToolExecution)
    if tool_name:
        query = query.filter(ToolExecution.tool_name == tool_name)
    if status_filter:
        query = query.filter(ToolExecution.status == status_filter)

    total = query.count()
    items = (
        query.order_by(ToolExecution.executed_at.desc())
        .offset(skip)
        .limit(limit)
        .all()
    )
    return items, total


def list_incident_tickets(
    db: Session,
    *,
    status_filter: str | None = None,
    service_name: str | None = None,
    skip: int = 0,
    limit: int = 50,
) -> list[IncidentTicket]:
    """List incident tickets managed by the incident ticketing tools."""
    query = db.query(IncidentTicket)
    if status_filter:
        query = query.filter(IncidentTicket.status == status_filter)
    if service_name:
        query = query.filter(IncidentTicket.service_name == service_name.strip().lower())
    return (
        query.order_by(IncidentTicket.created_at.desc())
        .offset(skip)
        .limit(limit)
        .all()
    )
