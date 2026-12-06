"""ORM models for LangGraph workflow runs, HITL approvals, and checkpoints."""

from datetime import datetime, timezone
import uuid

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    JSON,
    LargeBinary,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class WorkflowRun(Base):
    """Persistent execution record for a LangGraph multi-agent workflow."""

    __tablename__ = "workflow_runs"

    id: Mapped[str] = mapped_column(
        String(36),
        primary_key=True,
        default=lambda: str(uuid.uuid4()),
    )
    request_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("operational_requests.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    thread_id: Mapped[str] = mapped_column(String(80), unique=True, nullable=False, index=True)
    current_node: Mapped[str] = mapped_column(String(48), nullable=False, default="intake")
    status: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default="running",
        index=True,
    )
    state_snapshot: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    final_report: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    step_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    retry_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False, index=True)
    started_by: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=_utcnow,
        nullable=False,
        index=True,
    )
    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )


class ApprovalRequest(Base):
    """Human-in-the-Loop authorization gate enforced on the backend."""

    __tablename__ = "approval_requests"

    id: Mapped[str] = mapped_column(
        String(36),
        primary_key=True,
        default=lambda: str(uuid.uuid4()),
    )
    workflow_run_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("workflow_runs.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    request_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("operational_requests.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    proposed_action: Mapped[str] = mapped_column(String(255), nullable=False)
    proposed_tools: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    evidence: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    policy_verdict: Mapped[str] = mapped_column(String(32), nullable=False, default="require_approval")
    risk_score: Mapped[float] = mapped_column(Float, nullable=False, default=0.7)
    status: Mapped[str] = mapped_column(
        String(24),
        nullable=False,
        default="pending",
        index=True,
    )
    decided_by: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    decided_by_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    decision_comment: Mapped[str | None] = mapped_column(Text, nullable=True)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=_utcnow,
        nullable=False,
        index=True,
    )


class LangGraphCheckpoint(Base):
    """Durable LangGraph checkpoint storage supporting SQLite and PostgreSQL."""

    __tablename__ = "langgraph_checkpoints"

    thread_id: Mapped[str] = mapped_column(String(80), primary_key=True)
    checkpoint_ns: Mapped[str] = mapped_column(String(120), primary_key=True, default="")
    checkpoint_id: Mapped[str] = mapped_column(String(80), primary_key=True)
    parent_checkpoint_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    checkpoint_type: Mapped[str] = mapped_column(String(32), nullable=False)
    checkpoint_blob: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    metadata_type: Mapped[str] = mapped_column(String(32), nullable=False)
    metadata_blob: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=_utcnow,
        nullable=False,
    )


class LangGraphBlob(Base):
    """Serialized channel value blobs referenced by LangGraph checkpoints."""

    __tablename__ = "langgraph_blobs"

    thread_id: Mapped[str] = mapped_column(String(80), primary_key=True)
    checkpoint_ns: Mapped[str] = mapped_column(String(120), primary_key=True, default="")
    channel: Mapped[str] = mapped_column(String(120), primary_key=True)
    version: Mapped[str] = mapped_column(String(80), primary_key=True)
    blob_type: Mapped[str] = mapped_column(String(32), nullable=False)
    blob_data: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)


class LangGraphWrite(Base):
    """Pending LangGraph writes associated with a checkpoint."""

    __tablename__ = "langgraph_writes"

    thread_id: Mapped[str] = mapped_column(String(80), primary_key=True)
    checkpoint_ns: Mapped[str] = mapped_column(String(120), primary_key=True, default="")
    checkpoint_id: Mapped[str] = mapped_column(String(80), primary_key=True)
    task_id: Mapped[str] = mapped_column(String(80), primary_key=True)
    idx: Mapped[int] = mapped_column(Integer, primary_key=True)
    channel: Mapped[str] = mapped_column(String(120), nullable=False)
    value_type: Mapped[str] = mapped_column(String(32), nullable=False)
    value_blob: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    task_path: Mapped[str] = mapped_column(String(255), nullable=False, default="")
