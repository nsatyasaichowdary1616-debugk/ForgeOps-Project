"""Tool Execution Center and Incident Ticket REST endpoints."""

from fastapi import APIRouter, Depends, Header, Query, Response
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.rate_limit import rate_limit
from app.core.security import get_current_user
from app.models.tool import IncidentTicket, ToolExecution
from app.models.user import User
from app.schemas.tool import (
    IncidentTicketResponse,
    PaginatedToolExecutionsResponse,
    ToolCatalogItem,
    ToolExecuteRequest,
    ToolExecutionResponse,
)
from app.services import tool_service

router = APIRouter(prefix="/tools", tags=["Tool Execution Center"])
_tool_rate_limit = rate_limit("tool_execute", lambda s: s.RATE_LIMIT_EXECUTION_PER_MINUTE)


@router.get(
    "",
    response_model=list[ToolCatalogItem],
    summary="List allowlisted operational tools and input schemas",
)
def list_tools(_: User = Depends(get_current_user)) -> list[ToolCatalogItem]:
    """Return catalog metadata for all allowlisted ForgeOps tools."""
    return tool_service.list_available_tools()


@router.get(
    "/executions",
    response_model=PaginatedToolExecutionsResponse,
    summary="Query tool execution telemetry history",
)
def list_executions(
    tool_name: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> PaginatedToolExecutionsResponse:
    """Return paginated tool execution records."""
    items, total = tool_service.list_tool_executions(
        db,
        tool_name=tool_name,
        status_filter=status_filter,
        skip=skip,
        limit=limit,
    )
    return PaginatedToolExecutionsResponse(
        items=[ToolExecutionResponse.model_validate(item) for item in items],
        total=total,
        skip=skip,
        limit=limit,
    )


@router.get(
    "/incidents",
    response_model=list[IncidentTicketResponse],
    summary="List incident tickets created via tool adapters",
)
def list_incidents(
    status_filter: str | None = Query(default=None, alias="status"),
    service_name: str | None = Query(default=None),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> list[IncidentTicket]:
    """Return incident tickets sorted by creation time."""
    return tool_service.list_incident_tickets(
        db,
        status_filter=status_filter,
        service_name=service_name,
        skip=skip,
        limit=limit,
    )


@router.post(
    "/{tool_name}/execute",
    response_model=ToolExecutionResponse,
    summary="Execute an allowlisted operational tool",
    dependencies=[Depends(_tool_rate_limit)],
)
def execute_tool(
    tool_name: str,
    payload: ToolExecuteRequest,
    response: Response,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ToolExecution:
    """Validate RBAC, allowlist, and inputs, then execute tool and record telemetry."""
    execution, is_replay = tool_service.execute_tool(
        db,
        tool_name=tool_name,
        arguments=payload.arguments,
        acting_user=current_user,
        request_id=payload.request_id,
        idempotency_key=idempotency_key or payload.idempotency_key,
    )
    if is_replay:
        response.headers["X-Idempotent-Replay"] = "true"
    return execution
