"""Liveness, database readiness, and AI connectivity diagnostic endpoints."""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
import httpx
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import check_db_health, check_pgvector_status, get_db
from app.core.security import UserRole, get_current_user, require_roles
from app.models.user import User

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


@router.get("/ready", summary="Database and pgvector readiness check")
def readiness(db: Session = Depends(get_db)) -> dict:
    """Verify database connectivity and pgvector availability before serving traffic."""
    try:
        check_db_health(db)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database readiness check failed.",
        ) from exc

    dialect = db.bind.dialect.name if db.bind is not None else "unknown"
    return {
        "status": "ready",
        "database": "connected",
        "database_dialect": dialect,
        "pgvector_active": check_pgvector_status(db),
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@router.get("/ai", summary="Inspect AI & embedding runtime configuration")
def ai_status(_: User = Depends(get_current_user)) -> dict:
    """Return non-secret OpenAI configuration and runtime fallback mode."""
    settings = get_settings()
    configured = bool(settings.OPENAI_API_KEY.strip())
    return {
        "openai_configured": configured,
        "ai_mode": "openai_live" if configured else "deterministic_fallback",
        "strict_mode": settings.AI_STRICT_MODE,
        "chat_model": settings.OPENAI_CHAT_MODEL,
        "embedding_model": settings.OPENAI_EMBEDDING_MODEL,
        "base_url": settings.OPENAI_BASE_URL,
    }


@router.post("/ai/verify", summary="Verify live OpenAI LLM and embedding connectivity (Admin only)")
def verify_ai_connectivity(
    _: User = Depends(require_roles(UserRole.ADMIN)),
) -> dict:
    """Perform live OpenAI Chat + Embeddings check when OPENAI_API_KEY is configured."""
    settings = get_settings()
    api_key = settings.OPENAI_API_KEY.strip()
    if not api_key:
        return {
            "status": "not_configured",
            "llm_ok": False,
            "embeddings_ok": False,
            "detail": "OPENAI_API_KEY is not set in environment; running in deterministic_fallback mode.",
        }

    base_url = settings.OPENAI_BASE_URL.rstrip("/")
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }
    llm_ok = False
    embeddings_ok = False
    errors: list[str] = []

    try:
        with httpx.Client(timeout=settings.LLM_TIMEOUT_SECONDS) as client:
            chat_resp = client.post(
                f"{base_url}/chat/completions",
                headers=headers,
                json={
                    "model": settings.OPENAI_CHAT_MODEL,
                    "max_tokens": 12,
                    "messages": [{"role": "user", "content": "Reply with OK"}],
                },
            )
            chat_resp.raise_for_status()
            llm_ok = bool(chat_resp.json()["choices"][0]["message"]["content"])
    except Exception as exc:
        errors.append(f"LLM check failed: {type(exc).__name__}")

    try:
        with httpx.Client(timeout=settings.LLM_TIMEOUT_SECONDS) as client:
            emb_resp = client.post(
                f"{base_url}/embeddings",
                headers=headers,
                json={
                    "model": settings.OPENAI_EMBEDDING_MODEL,
                    "input": ["forgeops connectivity probe"],
                },
            )
            emb_resp.raise_for_status()
            embeddings_ok = len(emb_resp.json()["data"][0]["embedding"]) > 0
    except Exception as exc:
        errors.append(f"Embeddings check failed: {type(exc).__name__}")

    return {
        "status": "connected" if (llm_ok and embeddings_ok) else "failed",
        "llm_ok": llm_ok,
        "embeddings_ok": embeddings_ok,
        "chat_model": settings.OPENAI_CHAT_MODEL,
        "embedding_model": settings.OPENAI_EMBEDDING_MODEL,
        "errors": errors,
    }
