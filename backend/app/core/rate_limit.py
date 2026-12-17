"""Distributed Redis-backed sliding-window rate limiting with safe in-memory fallback."""

from collections import defaultdict, deque
import hashlib
import logging
import threading
import time
from typing import Any, Callable
import uuid

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.database import get_db
from app.services import audit_service

logger = logging.getLogger("forgeops.rate_limit")

try:
    import redis  # type: ignore[import-untyped]
    from redis.exceptions import RedisError  # type: ignore[import-untyped]
except Exception:  # pragma: no cover - defensive fallback if package missing
    redis = None  # type: ignore[assignment]

    class RedisError(Exception):
        """Fallback exception type when redis package is absent."""


_SLIDING_WINDOW_LUA = """
local key = KEYS[1]
local now_ms = tonumber(ARGV[1])
local window_ms = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local member = ARGV[4]
local cutoff = now_ms - window_ms

redis.call('ZREMRANGEBYSCORE', key, '-inf', cutoff)
local count = redis.call('ZCARD', key)
if count >= limit then
    local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
    local retry_after = 1
    if oldest[2] then
        local reset_ms = tonumber(oldest[2]) + window_ms - now_ms
        retry_after = math.max(1, math.ceil(reset_ms / 1000))
    end
    return {0, retry_after}
end

redis.call('ZADD', key, now_ms, member)
redis.call('PEXPIRE', key, window_ms + 1000)
return {1, 0}
"""


class InMemorySlidingWindowLimiter:
    """Thread-safe per-process sliding window limiter used as safe fallback."""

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


class DistributedRateLimiter:
    """Redis-backed multi-worker sliding-window limiter with automatic fallback."""

    def __init__(
        self,
        *,
        redis_client: Any | None = None,
        fallback_cooldown_seconds: float = 30.0,
        key_prefix: str = "forgeops:rl:",
    ) -> None:
        self._lock = threading.Lock()
        self._fallback = InMemorySlidingWindowLimiter()
        self._injected_client = redis_client
        self._cached_url: str | None = None
        self._cached_client: Any | None = None
        self._cached_script: Any | None = None
        self._cooldown_until: float = 0.0
        self._fallback_cooldown_seconds = fallback_cooldown_seconds
        self._key_prefix = key_prefix
        self.last_backend: str = "memory"

    def _get_redis_script(self, redis_url: str) -> Any | None:
        if self._injected_client is not None:
            if self._cached_script is None:
                self._cached_script = self._injected_client.register_script(_SLIDING_WINDOW_LUA)
            return self._cached_script

        cleaned = (redis_url or "").strip()
        if redis is None or not cleaned.startswith(("redis://", "rediss://")):
            return None

        now = time.monotonic()
        with self._lock:
            if now < self._cooldown_until:
                return None
            if self._cached_client is None or self._cached_url != cleaned:
                self._cached_client = redis.Redis.from_url(
                    cleaned,
                    socket_connect_timeout=0.25,
                    socket_timeout=0.5,
                    decode_responses=True,
                )
                self._cached_script = self._cached_client.register_script(_SLIDING_WINDOW_LUA)
                self._cached_url = cleaned
            return self._cached_script

    def reset(self, *, clear_redis: bool = False) -> None:
        """Clear local buckets and optionally remove prefixed Redis keys."""
        self._fallback.reset()
        with self._lock:
            self._cooldown_until = 0.0
            client = self._injected_client or self._cached_client
        if clear_redis and client is not None:
            try:
                keys = list(client.scan_iter(match=f"{self._key_prefix}*"))
                if keys:
                    client.delete(*keys)
            except Exception as exc:
                logger.warning("Failed to clear Redis rate-limit keys: %s", exc)

    def check(
        self,
        key: str,
        *,
        limit: int,
        window_seconds: int = 60,
        redis_url: str | None = None,
    ) -> tuple[bool, int]:
        """Enforce limit across workers via Redis when available, else local fallback."""
        target_url = redis_url if redis_url is not None else get_settings().REDIS_URL
        script = self._get_redis_script(target_url)
        if script is not None:
            now_ms = int(time.time() * 1000)
            window_ms = int(window_seconds * 1000)
            member = f"{now_ms}-{uuid.uuid4().hex[:8]}"
            redis_key = f"{self._key_prefix}{key}"
            try:
                res = script(
                    keys=[redis_key],
                    args=[now_ms, window_ms, limit, member],
                )
                allowed = int(res[0]) == 1
                retry_after = int(res[1])
                self.last_backend = "redis"
                return allowed, retry_after
            except (RedisError, OSError, ValueError, TypeError) as exc:
                with self._lock:
                    if time.monotonic() >= self._cooldown_until:
                        logger.warning(
                            "Redis rate limiter unavailable (%s); using in-memory fallback for %.0fs.",
                            exc,
                            self._fallback_cooldown_seconds,
                        )
                    self._cooldown_until = time.monotonic() + self._fallback_cooldown_seconds

        self.last_backend = "memory"
        return self._fallback.check(key, limit=limit, window_seconds=window_seconds)


# Backwards-compatible alias plus shared global singleton
SlidingWindowRateLimiter = DistributedRateLimiter
rate_limiter = DistributedRateLimiter()


def resolve_rate_limit_identity(request: Request, *, scope: str) -> tuple[str, str]:
    """Return `(identity_key, client_ip)` enforcing IP-only keying for auth and unverified callers.

    For authenticated non-auth scopes, only valid JWT subjects bucket per-user so
    forged or random `Authorization: Bearer ...` headers can never bypass IP limits.
    """
    forwarded = request.headers.get("X-Forwarded-For", "").split(",")[0].strip()
    real_ip = request.headers.get("X-Real-IP", "").strip()
    client_host = forwarded or real_ip or (request.client.host if request.client else "unknown")
    auth_header = request.headers.get("Authorization", "")
    if scope != "auth" and auth_header.startswith("Bearer "):
        token = auth_header[7:].strip()
        if token:
            try:
                from app.core.security import decode_access_token

                payload = decode_access_token(token)
                subject = payload.get("sub")
                if subject:
                    digest = hashlib.sha256(str(subject).encode("utf-8")).hexdigest()[:16]
                    return f"user:{digest}", client_host
            except Exception:
                pass
    return f"ip:{client_host}", client_host


def rate_limit(
    scope: str,
    limit_getter: Callable[[Settings], int],
    *,
    window_seconds: int = 60,
) -> Callable:
    """FastAPI dependency enforcing distributed per-client rate limits on endpoints."""

    def _limiter(request: Request, db: Session = Depends(get_db)) -> None:
        settings = get_settings()
        if not settings.RATE_LIMIT_ENABLED:
            return

        limit = limit_getter(settings)
        if limit <= 0:
            return

        identity, client_host = resolve_rate_limit_identity(request, scope=scope)
        bucket_key = f"{scope}:{identity}"
        allowed, retry_after = rate_limiter.check(
            bucket_key,
            limit=limit,
            window_seconds=window_seconds,
            redis_url=settings.REDIS_URL,
        )
        if not allowed:
            logger.warning(
                "Rate limit exceeded scope=%s key=%s backend=%s",
                scope,
                identity,
                rate_limiter.last_backend,
            )
            audit_service.record_event(
                db,
                event_type="security.rate_limited",
                resource_type="api",
                resource_id=scope,
                actor_type="system",
                status="denied",
                details={
                    "path": request.url.path,
                    "client_ip": client_host,
                    "limit": limit,
                    "backend": rate_limiter.last_backend,
                },
            )
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many requests. Please slow down and try again shortly.",
                headers={"Retry-After": str(retry_after)},
            )

    return _limiter
