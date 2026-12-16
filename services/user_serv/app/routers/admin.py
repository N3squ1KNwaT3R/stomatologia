"""Аналитика для администратора."""
from collections import defaultdict
from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import CurrentUser, require_role
from app.db import get_db
from app.errors import AppError
from app.models import PerformedService, Visit
from app.routers.common import CLINIC_TZ, as_utc
from app.schemas import RevenueDay, RevenueOut, RevenueService

router = APIRouter(prefix="/admin", tags=["admin"])

MAX_RANGE_DAYS = 366


@router.get("/revenue", response_model=RevenueOut)
def revenue(
    date_from: date | None = Query(default=None, description="По умолчанию — 30 дней до date_to"),
    date_to: date | None = Query(default=None, description="По умолчанию — сегодня"),
    _: CurrentUser = Depends(require_role("ADMIN")),
    db: Session = Depends(get_db),
) -> RevenueOut:
    """Сумма price * quantity по выполненным услугам; день — дата приёма по времени клиники (Europe/Warsaw)."""
    date_to = date_to or datetime.now(CLINIC_TZ).date()
    date_from = date_from or date_to - timedelta(days=29)
    if date_from > date_to:
        raise AppError(422, "INVALID_RANGE", "date_from must not be after date_to")
    if (date_to - date_from).days >= MAX_RANGE_DAYS:
        raise AppError(422, "INVALID_RANGE", f"Range must be at most {MAX_RANGE_DAYS} days")

    start = datetime.combine(date_from, time.min, CLINIC_TZ).astimezone(UTC)
    end = datetime.combine(date_to + timedelta(days=1), time.min, CLINIC_TZ).astimezone(UTC)
    rows = db.execute(
        select(PerformedService, Visit.start_at)
        .join(Visit, Visit.id == PerformedService.visit_id)
        .where(Visit.start_at >= start, Visit.start_at < end)
    ).all()

    by_day: dict[date, Decimal] = defaultdict(lambda: Decimal("0.00"))
    by_service: dict[int, dict] = {}
    visits: set[int] = set()
    for ps, start_at in rows:
        amount = ps.price * ps.quantity
        by_day[as_utc(start_at).astimezone(CLINIC_TZ).date()] += amount
        item = by_service.setdefault(ps.service_id, {"name": ps.service_name, "qty": 0, "total": Decimal("0.00")})
        item["qty"] += ps.quantity
        item["total"] += amount
        visits.add(ps.visit_id)

    days = []
    d = date_from
    while d <= date_to:  # все дни периода, в т.ч. нулевые — удобно для графика
        days.append(RevenueDay(date=d, total=by_day.get(d, Decimal("0.00"))))
        d += timedelta(days=1)

    return RevenueOut(
        date_from=date_from,
        date_to=date_to,
        total=sum(by_day.values(), Decimal("0.00")),
        visits=len(visits),
        by_day=days,
        by_service=sorted(
            (RevenueService(service_id=sid, service_name=v["name"], quantity=v["qty"], total=v["total"])
             for sid, v in by_service.items()),
            key=lambda s: s.total, reverse=True),
    )
