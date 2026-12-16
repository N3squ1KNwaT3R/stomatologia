"""Модели сервиса. Импортировать сюда все модели, чтобы их видел Alembic (alembic/env.py).

БД общая (`clinic`): ссылки на таблицы других сервисов (users, patients, appointments, services)
объявлены как FOREIGN KEY в миграции (alembic/versions), а не здесь — так тесты на SQLite
не требуют чужих таблиц. Писать в чужие таблицы нельзя (см. docs/contracts.md).
"""
from datetime import datetime
from decimal import Decimal
from enum import StrEnum

from sqlalchemy import (BigInteger, CheckConstraint, DateTime, ForeignKey, Integer, Numeric, SmallInteger, String,
                        Text, UniqueConstraint, func)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base

# bigserial в Postgres, обычный INTEGER PK в SQLite (для тестов)
BigIntPK = BigInteger().with_variant(Integer, "sqlite")


class Severity(StrEnum):
    MILD = "MILD"
    MODERATE = "MODERATE"
    SEVERE = "SEVERE"


class Visit(Base):
    """Приём у врача. Хранит снимок записи из recp_serv, чтобы история и выручка не ходили в recp."""

    __tablename__ = "visits"

    id: Mapped[int] = mapped_column(BigIntPK, primary_key=True)
    appointment_id: Mapped[int] = mapped_column(BigInteger, unique=True)  # FK -> appointments.id
    patient_id: Mapped[int] = mapped_column(BigInteger, index=True)  # FK -> patients.id
    doctor_user_id: Mapped[int] = mapped_column(BigInteger, index=True)  # FK -> users.id
    service_id: Mapped[int] = mapped_column(BigInteger)  # FK -> services.id (плановая услуга)
    service_name: Mapped[str] = mapped_column(String(150))
    start_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    complaints: Mapped[str | None] = mapped_column(Text)
    diagnosis: Mapped[str | None] = mapped_column(Text)
    summary: Mapped[str | None] = mapped_column(Text)
    recommendations: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    performed_services: Mapped[list["PerformedService"]] = relationship(
        back_populates="visit", cascade="all, delete-orphan", order_by="PerformedService.id", lazy="selectin")

    @property
    def total(self) -> Decimal:
        return sum((ps.price * ps.quantity for ps in self.performed_services), Decimal("0.00"))


class PerformedService(Base):
    """Что реально сделано на приёме. price — снимок цены на момент оказания."""

    __tablename__ = "performed_services"
    __table_args__ = (
        CheckConstraint("quantity >= 1", name="ck_performed_services_quantity"),
        CheckConstraint("price >= 0", name="ck_performed_services_price"),
    )

    id: Mapped[int] = mapped_column(BigIntPK, primary_key=True)
    visit_id: Mapped[int] = mapped_column(ForeignKey("visits.id", ondelete="CASCADE"), index=True)
    service_id: Mapped[int] = mapped_column(BigInteger)  # FK -> services.id
    service_name: Mapped[str] = mapped_column(String(150))
    tooth_number: Mapped[int | None] = mapped_column(SmallInteger)
    quantity: Mapped[int] = mapped_column(Integer, default=1)
    price: Mapped[Decimal] = mapped_column(Numeric(10, 2))

    visit: Mapped[Visit] = relationship(back_populates="performed_services")


class PatientAllergy(Base):
    __tablename__ = "patient_allergies"
    __table_args__ = (
        UniqueConstraint("patient_id", "allergen", name="uq_patient_allergies_patient_allergen"),
        CheckConstraint("severity IN ('MILD','MODERATE','SEVERE')", name="ck_patient_allergies_severity"),
    )

    id: Mapped[int] = mapped_column(BigIntPK, primary_key=True)
    patient_id: Mapped[int] = mapped_column(BigInteger, index=True)  # FK -> patients.id
    allergen: Mapped[str] = mapped_column(String(150))
    reaction: Mapped[str | None] = mapped_column(String(255))
    severity: Mapped[str] = mapped_column(String(20), default=Severity.MODERATE)
    notes: Mapped[str | None] = mapped_column(Text)
    created_by: Mapped[int] = mapped_column(BigInteger)  # FK -> users.id
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
