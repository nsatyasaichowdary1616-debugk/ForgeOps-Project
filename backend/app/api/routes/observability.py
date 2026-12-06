"""Command Center dashboard, Observability telemetry, and Demo data endpoints."""

from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import UserRole, get_current_user, require_roles
from app.models.user import User
from app.schemas.observability import (
    DashboardSummaryResponse,
    DemoSeedResponse,
    ObservabilityMetricsResponse,
)
from app.services import demo_service, observability_service

router = APIRouter(tags=["Command Center & Observability"])


@router.get(
    "/dashboard/summary",
    response_model=DashboardSummaryResponse,
    summary="Get Command Center KPIs, workflow timeline, incidents, and activity",
)
def dashboard_summary(
    data_scope: Literal["all", "live", "demo"] = Query(default="all"),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> DashboardSummaryResponse:
    """Return aggregated Command Center metrics scoped to all, live, or demo data."""
    return observability_service.get_dashboard_summary(db, data_scope=data_scope)


@router.get(
    "/observability/metrics",
    response_model=ObservabilityMetricsResponse,
    summary="Get granular tool execution, error, and latency observability metrics",
)
def observability_metrics(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> ObservabilityMetricsResponse:
    """Return tool-level performance, failure tracking, and event breakdowns."""
    return observability_service.get_observability_metrics(db)


@router.post(
    "/demo/seed",
    response_model=DemoSeedResponse,
    summary="Seed realistic synthetic enterprise demo data (Admin only)",
)
def seed_demo(
    db: Session = Depends(get_db),
    acting_user: User = Depends(require_roles(UserRole.ADMIN)),
) -> DemoSeedResponse:
    """Populate realistic demo requests, workflows, approvals, incidents, and runbooks."""
    return demo_service.seed_demo_data(db, acting_user=acting_user)


@router.delete(
    "/demo/clear",
    summary="Clear synthetic demo data while preserving live execution records (Admin only)",
)
def clear_demo(
    db: Session = Depends(get_db),
    acting_user: User = Depends(require_roles(UserRole.ADMIN)),
) -> dict[str, int]:
    """Delete only `is_demo=True` records without affecting real operational data."""
    return demo_service.clear_demo_data(db, acting_user=acting_user)
