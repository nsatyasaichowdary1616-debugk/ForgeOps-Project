"""Liveness and database readiness endpoints."""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import check_db_health, get_db

router = APIRouter(prefix="/health", tags=["Health"])


@router.get("", summary="Service liveness check")
def liveness() -> dict:
    """Return service liveness metadata without hitting downstream stores."""
    settings = get_settings()
    return {
        "status": "ok",
        "service": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "environment": settings.APP_ENV,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@router.get("/ready", summary="Database readiness check")
def readiness(db: Session = Depends(get_db)) -> dict:
    """Verify database connectivity before serving traffic."""
    try:
        check_db_health(db)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database readiness check failed.",
        ) from exc

    return {
        "status": "ready",
        "database": "connected",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
