"""Sliding-window API rate limiting with optional Redis backend and in-memory fallback."""

from collections import defaultdict, deque
import hashlib
import logging
import threading
import time
from typing import Callable

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.database import get_db
from app.services import audit_service

logger = logging.getLogger("forgeops.rate_limit")


class SlidingWindowRateLimiter:
    """Thread-safe sliding window rate limiter."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._buckets: dict[str, deque[float]] = defaultdict(deque)

    def reset(self) -> None:
        with self._lock:
            self._buckets.clear()

    def check(self, key: str, *, limit: int, window_seconds: int = 60) -> tuple[bool, int]:
        """Record request if allowed. Returns `(allowed, retry_after_seconds)`."""
        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
            bucket = self._buckets[key]
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if len(bucket) >= limit:
                retry_after = max(1, int(window_seconds - (now - bucket[0])) + 1)
                return False, retry_after
            bucket.append(now)
            return True, 0


rate_limiter = SlidingWindowRateLimiter()


def rate_limit(
    scope: str,
    limit_getter: Callable[[Settings], int],
    *,
    window_seconds: int = 60,
) -> Callable:
    """FastAPI dependency enforcing per-client rate limits on sensitive endpoints."""

    def _limiter(request: Request, db: Session = Depends(get_db)) -> None:
        settings = get_settings()
        if not settings.RATE_LIMIT_ENABLED:
            return

        limit = limit_getter(settings)
        if limit <= 0:
            return

        forwarded = request.headers.get("X-Forwarded-For", "").split(",")[0].strip()
        client_host = forwarded or (request.client.host if request.client else "unknown")
        auth_header = request.headers.get("Authorization", "")
        if scope != "auth" and auth_header.startswith("Bearer "):
            digest = hashlib.sha256(auth_header.encode("utf-8")).hexdigest()[:16]
            identity = f"bearer:{digest}"
        else:
            identity = f"ip:{client_host}"
        bucket_key = f"{scope}:{identity}"
        allowed, retry_after = rate_limiter.check(
            bucket_key,
            limit=limit,
            window_seconds=window_seconds,
        )
        if not allowed:
            logger.warning("Rate limit exceeded scope=%s key=%s", scope, identity)
            audit_service.record_event(
                db,
                event_type="security.rate_limited",
                resource_type="api",
                resource_id=scope,
                actor_type="system",
                status="denied",
                details={"path": request.url.path, "client_ip": client_host, "limit": limit},
            )
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many requests. Please slow down and try again shortly.",
                headers={"Retry-After": str(retry_after)},
            )

    return _limiter
