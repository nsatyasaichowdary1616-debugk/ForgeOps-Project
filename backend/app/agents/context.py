"""Execution context utilities providing isolated SQLAlchemy sessions to LangGraph."""

from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
import threading

from sqlalchemy.orm import Session, sessionmaker

from app.core.database import SessionLocal

current_session_factory_ctx: ContextVar[sessionmaker | None] = ContextVar(
    "current_session_factory_ctx", default=None
)

# Serializes SQLite StaticPool access when LangGraph executes checkpointing and nodes
_db_session_lock = threading.RLock()


@contextmanager
def open_agent_session() -> Iterator[Session]:
    """Yield an isolated SQLAlchemy Session bound to the active engine."""
    factory = current_session_factory_ctx.get() or SessionLocal
    with _db_session_lock:
        session = factory()
        try:
            yield session
        finally:
            session.close()
