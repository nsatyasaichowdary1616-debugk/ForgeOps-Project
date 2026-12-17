"""Tests for distributed Redis-backed rate limiting, multi-worker state, and safe fallback."""

from collections import defaultdict
import math
import threading

from fastapi.testclient import TestClient
from redis.exceptions import ConnectionError as RedisConnectionError

from app.core.config import get_settings
from app.core.rate_limit import DistributedRateLimiter, rate_limiter


class _SharedInMemoryRedisStore:
    """Thread-safe shared Redis ZSET simulator executing the sliding-window contract."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._zsets: dict[str, dict[str, float]] = defaultdict(dict)
        self.down = False

    def client(self) -> "_SharedRedisClient":
        return _SharedRedisClient(self)


class _SharedRedisClient:
    """Simulated redis.Redis client pointing to a shared Redis backend."""

    def __init__(self, store: _SharedInMemoryRedisStore) -> None:
        self._store = store

    def register_script(self, _lua: str):
        def _run(*, keys: list[str], args: list):
            if self._store.down:
                raise RedisConnectionError("Simulated Redis outage")
            key = keys[0]
            now_ms = int(args[0])
            window_ms = int(args[1])
            limit = int(args[2])
            member = str(args[3])
            cutoff = now_ms - window_ms

            with self._store._lock:
                zset = self._store._zsets[key]
                expired = [m for m, score in zset.items() if score <= cutoff]
                for m in expired:
                    del zset[m]

                if len(zset) >= limit:
                    oldest_score = min(zset.values())
                    retry_after = max(1, math.ceil((oldest_score + window_ms - now_ms) / 1000))
                    return [0, retry_after]

                zset[member] = float(now_ms)
                return [1, 0]

        return _run

    def scan_iter(self, match: str = "*"):
        prefix = match.rstrip("*")
        with self._store._lock:
            return [k for k in self._store._zsets if k.startswith(prefix)]

    def delete(self, *keys: str):
        with self._store._lock:
            for k in keys:
                self._store._zsets.pop(k, None)


def test_distributed_rate_limit_enforced_across_multiple_workers():
    """Two independent worker limiter instances share state via Redis and enforce global cap."""
    shared_store = _SharedInMemoryRedisStore()
    worker_a = DistributedRateLimiter(redis_client=shared_store.client())
    worker_b = DistributedRateLimiter(redis_client=shared_store.client())

    # Global limit = 3 across workers combined
    assert worker_a.check("auth:ip:10.0.0.5", limit=3, window_seconds=60)[0] is True
    assert worker_a.last_backend == "redis"

    assert worker_b.check("auth:ip:10.0.0.5", limit=3, window_seconds=60)[0] is True
    assert worker_b.last_backend == "redis"

    assert worker_a.check("auth:ip:10.0.0.5", limit=3, window_seconds=60)[0] is True

    # 4th request hits worker B and must be blocked because Redis count == 3
    allowed, retry_after = worker_b.check("auth:ip:10.0.0.5", limit=3, window_seconds=60)
    assert allowed is False
    assert retry_after >= 1

    # Different client IP remains unaffected
    assert worker_b.check("auth:ip:10.0.0.6", limit=3, window_seconds=60)[0] is True


def test_redis_unavailable_falls_back_safely_to_in_memory():
    """When Redis disconnects mid-flight, limiter degrades gracefully without failing open or 500."""
    shared_store = _SharedInMemoryRedisStore()
    limiter = DistributedRateLimiter(
        redis_client=shared_store.client(),
        fallback_cooldown_seconds=5.0,
    )

    assert limiter.check("auth:ip:192.168.1.10", limit=2, window_seconds=60)[0] is True
    assert limiter.last_backend == "redis"

    # Simulate Redis crash -> falls back to local in-memory window safely
    shared_store.down = True
    assert limiter.check("auth:ip:192.168.1.10", limit=2, window_seconds=60)[0] is True
    assert limiter.last_backend == "memory"
    assert limiter.check("auth:ip:192.168.1.10", limit=2, window_seconds=60)[0] is True
    assert limiter.check("auth:ip:192.168.1.10", limit=2, window_seconds=60)[0] is False


def test_endpoint_enforces_forwarded_ip_and_blocks_forged_bearer_via_redis(
    client: TestClient, monkeypatch
):
    """Auth endpoint uses X-Forwarded-For IP on Redis store and ignores forged Bearer headers."""
    shared_store = _SharedInMemoryRedisStore()
    redis_limiter = DistributedRateLimiter(redis_client=shared_store.client())
    monkeypatch.setattr("app.core.rate_limit.rate_limiter", redis_limiter)

    settings = get_settings()
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", True)
    monkeypatch.setattr(settings, "RATE_LIMIT_AUTH_PER_MINUTE", 2)

    try:
        for i in range(2):
            resp = client.post(
                "/api/v1/auth/login",
                headers={
                    "X-Forwarded-For": "203.0.113.99, 10.0.0.1",
                    "Authorization": f"Bearer forged-{i}",
                },
                json={"email": "missing@forgeops.io", "password": "BadPassword1!"},
            )
            assert resp.status_code == 401

        blocked = client.post(
            "/api/v1/auth/login",
            headers={
                "X-Forwarded-For": "203.0.113.99, 10.0.0.2",
                "Authorization": "Bearer forged-final",
            },
            json={"email": "missing@forgeops.io", "password": "BadPassword1!"},
        )
        assert blocked.status_code == 429
        assert redis_limiter.last_backend == "redis"

        # Another IP via proxy is not blocked
        other_ip = client.post(
            "/api/v1/auth/login",
            headers={"X-Forwarded-For": "198.51.100.77"},
            json={"email": "missing@forgeops.io", "password": "BadPassword1!"},
        )
        assert other_ip.status_code == 401
    finally:
        rate_limiter.reset()
