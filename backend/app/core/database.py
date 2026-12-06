"""SQLAlchemy database engine, session factory, and initialization."""

from collections.abc import Generator
import logging

from sqlalchemy import create_engine, event, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import get_settings

logger = logging.getLogger("forgeops.database")


class Base(DeclarativeBase):
    """Base class for all SQLAlchemy ORM models."""


def build_engine(database_url: str) -> Engine:
    """Create a SQLAlchemy engine configured for PostgreSQL or SQLite."""
    if database_url.startswith("sqlite"):
        connect_args = {"check_same_thread": False}
        if ":memory:" in database_url:
            sqlite_engine = create_engine(
                database_url,
                connect_args=connect_args,
                poolclass=StaticPool,
                future=True,
            )
        else:
            sqlite_engine = create_engine(
                database_url,
                connect_args=connect_args,
                future=True,
            )

        @event.listens_for(sqlite_engine, "connect")
        def _set_sqlite_pragma(dbapi_connection, _connection_record):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

        return sqlite_engine

    return create_engine(
        database_url,
        pool_pre_ping=True,
        pool_size=10,
        max_overflow=20,
        future=True,
    )


settings = get_settings()
engine = build_engine(settings.DATABASE_URL)
SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine,
    expire_on_commit=False,
)


def get_db() -> Generator[Session, None, None]:
    """Yield a database session per request and ensure cleanup."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db(target_engine: Engine | None = None) -> None:
    """Initialize database extensions (pgvector on PostgreSQL) and tables."""
    active_engine = target_engine or engine
    # Import models so metadata registers all tables before create_all.
    from app import models  # noqa: F401

    if active_engine.dialect.name == "postgresql":
        with active_engine.begin() as conn:
            conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
        logger.info("Verified PostgreSQL pgvector extension.")

    Base.metadata.create_all(bind=active_engine)
    logger.info("Database schema initialized (dialect=%s).", active_engine.dialect.name)


def check_db_health(db: Session) -> bool:
    """Execute lightweight query to confirm database connectivity."""
    db.execute(text("SELECT 1"))
    return True
