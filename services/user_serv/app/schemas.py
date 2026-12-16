from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models import Severity

# Номера зубов по FDI: постоянные 11–18 … 41–48, молочные 51–55 … 81–85
FDI_TEETH = {q * 10 + n for q in (1, 2, 3, 4) for n in range(1, 9)} | {q * 10 + n for q in (5, 6, 7, 8)
                                                                       for n in range(1, 6)}


class _Out(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---------- визиты ----------

class VisitCreate(BaseModel):
    appointment_id: int = Field(gt=0)
    complaints: str | None = None
    diagnosis: str | None = None
    summary: str | None = None
    recommendations: str | None = None


class VisitUpdate(BaseModel):
    """PATCH: передаются только изменяемые поля."""
    complaints: str | None = None
    diagnosis: str | None = None
    summary: str | None = None
    recommendations: str | None = None
    finished: bool | None = Field(default=None, description="true — завершить приём (finished_at = сейчас)")


class PerformedServiceCreate(BaseModel):
    service_id: int = Field(gt=0)
    quantity: int = Field(default=1, ge=1, le=100)
    tooth_number: int | None = None
    price: Decimal | None = Field(default=None, ge=0, max_digits=10, decimal_places=2,
                                  description="Если не передать — берётся текущая цена услуги из recp_serv")

    @field_validator("tooth_number")
    @classmethod
    def _fdi(cls, v: int | None) -> int | None:
        if v is not None and v not in FDI_TEETH:
            raise ValueError("tooth_number must be a valid FDI tooth number")
        return v


class PerformedServiceOut(_Out):
    id: int
    service_id: int
    service_name: str
    tooth_number: int | None
    quantity: int
    price: Decimal


class VisitOut(_Out):
    id: int
    appointment_id: int
    patient_id: int
    doctor_user_id: int
    service_id: int
    service_name: str
    start_at: datetime
    started_at: datetime | None
    finished_at: datetime | None
    complaints: str | None
    diagnosis: str | None
    summary: str | None
    recommendations: str | None
    created_at: datetime | None
    performed_services: list[PerformedServiceOut]
    total: Decimal


# ---------- аллергии ----------

class AllergyCreate(BaseModel):
    allergen: str = Field(min_length=1, max_length=150)
    reaction: str | None = Field(default=None, max_length=255)
    severity: Severity = Severity.MODERATE
    notes: str | None = None

    @field_validator("allergen")
    @classmethod
    def _strip(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("allergen must not be blank")
        return v


class AllergyOut(_Out):
    id: int
    patient_id: int
    allergen: str
    reaction: str | None
    severity: Severity
    notes: str | None
    created_by: int
    created_at: datetime | None


# ---------- выручка ----------

class RevenueDay(BaseModel):
    date: date
    total: Decimal


class RevenueService(BaseModel):
    service_id: int
    service_name: str
    quantity: int
    total: Decimal


class RevenueOut(BaseModel):
    date_from: date
    date_to: date
    total: Decimal
    visits: int
    by_day: list[RevenueDay]
    by_service: list[RevenueService]
