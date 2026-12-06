"""Base tool definitions, risk tiers, and execution exceptions."""

from abc import ABC, abstractmethod
from enum import Enum
from typing import Any, Type

from pydantic import BaseModel
from sqlalchemy.orm import Session


class ToolRiskLevel(str, Enum):
    """Tool privilege tier for RBAC and HITL policy enforcement."""

    READ = "read"
    WRITE = "write"


class ToolExecutionError(Exception):
    """Raised when a tool adapter fails execution."""

    def __init__(self, message: str, *, retryable: bool = False) -> None:
        super().__init__(message)
        self.retryable = retryable


class BaseTool(ABC):
    """Contract implemented by every ForgeOps operational tool."""

    name: str
    description: str
    risk_level: ToolRiskLevel
    args_schema: Type[BaseModel]
    requires_approval_in_workflow: bool = False

    @abstractmethod
    def run(self, args: BaseModel, db: Session) -> dict[str, Any]:
        """Execute the tool with validated Pydantic arguments and return JSON-serializable output."""
