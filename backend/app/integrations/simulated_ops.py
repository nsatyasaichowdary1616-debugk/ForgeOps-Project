"""Replaceable enterprise operations adapter interface and deterministic simulator."""

from abc import ABC, abstractmethod
from datetime import datetime, timedelta, timezone
from typing import Any
import uuid


class OperationsAdapter(ABC):
    """Abstract interface for enterprise observability, ticketing, and notification providers."""

    @abstractmethod
    def check_service_health(self, service_name: str) -> dict[str, Any]:
        """Return health status, latency, error rate, and dependencies for a service."""

    @abstractmethod
    def search_logs(
        self,
        *,
        service_name: str,
        query: str | None = None,
        level: str | None = None,
        limit: int = 20,
    ) -> list[dict[str, Any]]:
        """Search structured application logs for a given service."""

    @abstractmethod
    def get_operational_status(self, environment: str = "production") -> dict[str, Any]:
        """Return platform-wide operational status summary."""

    @abstractmethod
    def send_notification(
        self,
        *,
        channel: str,
        recipient: str,
        subject: str,
        message: str,
        severity: str = "info",
    ) -> dict[str, Any]:
        """Dispatch an operational notification to Slack, PagerDuty, or Email."""


_SIMULATED_SERVICES: dict[str, dict[str, Any]] = {
    "payments-api": {
        "status": "degraded",
        "region": "us-east-1",
        "uptime_pct": 99.42,
        "p95_latency_ms": 842,
        "error_rate_pct": 4.8,
        "active_instances": 6,
        "desired_instances": 6,
        "version": "v2.14.0",
        "dependencies": ["postgres-orders", "stripe-gateway", "redis-cache"],
        "notes": "Elevated 502 upstream timeouts observed from stripe-gateway pool.",
    },
    "auth-gateway": {
        "status": "healthy",
        "region": "us-east-1",
        "uptime_pct": 99.99,
        "p95_latency_ms": 38,
        "error_rate_pct": 0.02,
        "active_instances": 8,
        "desired_instances": 8,
        "version": "v4.3.1",
        "dependencies": ["redis-sessions", "postgres-identity"],
        "notes": "All health probes passing within SLO.",
    },
    "postgres-orders": {
        "status": "degraded",
        "region": "us-east-1",
        "uptime_pct": 99.91,
        "p95_latency_ms": 195,
        "error_rate_pct": 0.4,
        "active_instances": 3,
        "desired_instances": 3,
        "version": "pg16.4",
        "dependencies": ["ebs-gp3-volume"],
        "notes": "Connection pool utilization at 91% on read-replica-02.",
    },
    "edge-proxy": {
        "status": "healthy",
        "region": "eu-west-1",
        "uptime_pct": 99.98,
        "p95_latency_ms": 19,
        "error_rate_pct": 0.01,
        "active_instances": 12,
        "desired_instances": 12,
        "version": "v1.29.2",
        "dependencies": ["tls-cert-store"],
        "notes": "TLS certificate expires in 72 hours; renewal recommended.",
    },
    "billing-worker": {
        "status": "healthy",
        "region": "us-west-2",
        "uptime_pct": 99.95,
        "p95_latency_ms": 112,
        "error_rate_pct": 0.08,
        "active_instances": 4,
        "desired_instances": 4,
        "version": "v3.8.0",
        "dependencies": ["postgres-orders", "rabbitmq-billing"],
        "notes": "Queue depth nominal (14 messages).",
    },
}

_SIMULATED_LOGS: list[dict[str, Any]] = [
    {
        "service": "payments-api",
        "level": "ERROR",
        "code": "UPSTREAM_502",
        "message": "Upstream timeout calling stripe-gateway/v1/charges after 3000ms (attempt 2/2)",
        "trace_id": "tr-pay-9041a",
        "offset_minutes": 4,
    },
    {
        "service": "payments-api",
        "level": "WARN",
        "code": "POOL_SATURATION",
        "message": "HTTP keep-alive connection pool at 88% capacity on pod payments-api-7f8b",
        "trace_id": "tr-pay-9040c",
        "offset_minutes": 9,
    },
    {
        "service": "payments-api",
        "level": "INFO",
        "code": "DEPLOY_COMPLETE",
        "message": "Rolling deployment v2.14.0 completed across 6/6 pods",
        "trace_id": "tr-pay-8990z",
        "offset_minutes": 35,
    },
    {
        "service": "postgres-orders",
        "level": "WARN",
        "code": "CONN_POOL_HIGH",
        "message": "Active connections reached 182/200 on read-replica-02 during analytics batch",
        "trace_id": "tr-pg-4412b",
        "offset_minutes": 12,
    },
    {
        "service": "edge-proxy",
        "level": "WARN",
        "code": "CERT_EXPIRY_SOON",
        "message": "Leaf certificate *.forgeops.internal expires in 72h; automated ACME check queued",
        "trace_id": "tr-edge-1102a",
        "offset_minutes": 18,
    },
    {
        "service": "auth-gateway",
        "level": "INFO",
        "code": "JWKS_ROTATION",
        "message": "JWKS key cache refreshed cleanly from identity-kms",
        "trace_id": "tr-auth-7720f",
        "offset_minutes": 25,
    },
]


class SimulatedOperationsAdapter(OperationsAdapter):
    """Deterministic in-process simulator replaceable with real monitoring/ITSM APIs."""

    def check_service_health(self, service_name: str) -> dict[str, Any]:
        normalized = service_name.strip().lower()
        now = datetime.now(timezone.utc).isoformat()
        if normalized in _SIMULATED_SERVICES:
            data = dict(_SIMULATED_SERVICES[normalized])
            return {
                "service": normalized,
                "known_service": True,
                "checked_at": now,
                "adapter": "simulated",
                **data,
            }

        return {
            "service": normalized,
            "known_service": False,
            "status": "unknown",
            "region": "us-east-1",
            "uptime_pct": None,
            "p95_latency_ms": None,
            "error_rate_pct": None,
            "notes": f"Service '{normalized}' is not registered in the service catalog.",
            "checked_at": now,
            "adapter": "simulated",
        }

    def search_logs(
        self,
        *,
        service_name: str,
        query: str | None = None,
        level: str | None = None,
        limit: int = 20,
    ) -> list[dict[str, Any]]:
        normalized = service_name.strip().lower()
        now = datetime.now(timezone.utc)
        q_lower = query.strip().lower() if query else None
        level_upper = level.strip().upper() if level else None

        results: list[dict[str, Any]] = []
        for row in _SIMULATED_LOGS:
            if row["service"] != normalized:
                continue
            if level_upper and row["level"] != level_upper:
                continue
            if q_lower and q_lower not in row["message"].lower() and q_lower not in row["code"].lower():
                continue
            ts = (now - timedelta(minutes=row["offset_minutes"])).isoformat()
            results.append(
                {
                    "timestamp": ts,
                    "service": row["service"],
                    "level": row["level"],
                    "code": row["code"],
                    "message": row["message"],
                    "trace_id": row["trace_id"],
                }
            )
            if len(results) >= limit:
                break
        return results

    def get_operational_status(self, environment: str = "production") -> dict[str, Any]:
        healthy = sum(1 for svc in _SIMULATED_SERVICES.values() if svc["status"] == "healthy")
        degraded = sum(1 for svc in _SIMULATED_SERVICES.values() if svc["status"] == "degraded")
        down = sum(1 for svc in _SIMULATED_SERVICES.values() if svc["status"] == "down")
        overall = "degraded" if degraded > 0 or down > 0 else "operational"
        return {
            "environment": environment.strip().lower(),
            "overall_status": overall,
            "services_total": len(_SIMULATED_SERVICES),
            "healthy_count": healthy,
            "degraded_count": degraded,
            "down_count": down,
            "services": [
                {"name": name, "status": meta["status"], "p95_latency_ms": meta["p95_latency_ms"]}
                for name, meta in _SIMULATED_SERVICES.items()
            ],
            "checked_at": datetime.now(timezone.utc).isoformat(),
            "adapter": "simulated",
        }

    def send_notification(
        self,
        *,
        channel: str,
        recipient: str,
        subject: str,
        message: str,
        severity: str = "info",
    ) -> dict[str, Any]:
        return {
            "delivery_id": f"ntf-{uuid.uuid4().hex[:10]}",
            "channel": channel.strip().lower(),
            "recipient": recipient.strip(),
            "subject": subject.strip(),
            "severity": severity.strip().lower(),
            "delivered": True,
            "simulated": True,
            "dispatched_at": datetime.now(timezone.utc).isoformat(),
        }


def get_operations_adapter() -> OperationsAdapter:
    """Factory returning the active operations adapter (swappable via config in future)."""
    return SimulatedOperationsAdapter()
