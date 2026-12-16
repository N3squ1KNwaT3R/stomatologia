from datetime import UTC, datetime
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from app.errors import AppError
from app.models import Visit

CLINIC_TZ = ZoneInfo("Europe/Warsaw")


def get_visit_or_404(db: Session, visit_id: int) -> Visit:
    visit = db.get(Visit, visit_id)
    if visit is None:
        raise AppError(404, "VISIT_NOT_FOUND", "Visit not found")
    return visit


def as_utc(dt: datetime) -> datetime:
    """SQLite в тестах возвращает naive-время — считаем его UTC."""
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt.astimezone(UTC)
