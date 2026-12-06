"""Strict allowlist registry for ForgeOps operational tools."""

from fastapi import HTTPException, status

from app.tools.base import BaseTool
from app.tools.ops_tools import (
    ApplicationLogSearchTool,
    IncidentTicketCreateTool,
    IncidentTicketUpdateTool,
    NotificationDispatchTool,
    OperationalStatusCheckTool,
    ServiceHealthCheckTool,
)


class ToolRegistry:
    """Centralized allowlist registry preventing unauthorized or arbitrary tool calls."""

    def __init__(self, tools: list[BaseTool]) -> None:
        self._tools: dict[str, BaseTool] = {tool.name: tool for tool in tools}

    def list_tools(self) -> list[BaseTool]:
        return list(self._tools.values())

    def get(self, tool_name: str) -> BaseTool:
        tool = self._tools.get(tool_name)
        if tool is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Tool '{tool_name}' is not in the authorized tool allowlist.",
            )
        return tool

    def is_allowed(self, tool_name: str) -> bool:
        return tool_name in self._tools


tool_registry = ToolRegistry(
    [
        ServiceHealthCheckTool(),
        ApplicationLogSearchTool(),
        OperationalStatusCheckTool(),
        IncidentTicketCreateTool(),
        IncidentTicketUpdateTool(),
        NotificationDispatchTool(),
    ]
)
