from datetime import UTC, datetime, timedelta
from decimal import Decimal

import jwt
import pytest
from fastapi import Depends
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.auth import require_internal, require_role
from app.config import settings
from app.db import Base, get_db
from app.errors import AppError
from app.main import app
from app.recp_client import RecpAppointment, RecpPatient, RecpService, get_recp_client


@app.get("/_test/doctor-only")
def _doctor_only(user=Depends(require_role("DOCTOR"))):
    return {"id": user.id}


@app.get("/_test/internal", dependencies=[Depends(require_internal)])
def _internal():
    return {"ok": True}


class FakeRecp:
    """Вместо настоящего recp_serv: данные в словарях, вызовы complete запоминаются."""

    def __init__(self):
        self.appointments: dict[int, RecpAppointment] = {}
        self.services: dict[int, RecpService] = {
            1: RecpService(1, "Konsultacja", Decimal("150.00")),
            2: RecpService(2, "Wypełnienie", Decimal("350.00")),
        }
        self.patients: dict[int, RecpPatient] = {}  # по user_id
        self.completed: list[int] = []

    def add_appointment(self, id, doctor_user_id=10, patient_id=100, status="SCHEDULED", service_id=1,
                        start_at=datetime(2026, 12, 1, 9, 0, tzinfo=UTC)):
        self.appointments[id] = RecpAppointment(id, patient_id, doctor_user_id, service_id, start_at, status)

    def get_appointment(self, appointment_id):
        return self.appointments.get(appointment_id)

    def complete_appointment(self, appointment_id):
        if appointment_id not in self.appointments:
            raise AppError(404, "APPOINTMENT_NOT_FOUND", "Appointment not found")
        self.completed.append(appointment_id)

    def get_service(self, service_id):
        return self.services.get(service_id)

    def get_patient_by_user(self, user_id):
        return self.patients.get(user_id)


@pytest.fixture
def db():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    TestingSession = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    with TestingSession() as session:
        yield session


@pytest.fixture
def recp():
    return FakeRecp()


@pytest.fixture
def client(db, recp):
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[get_recp_client] = lambda: recp
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


@pytest.fixture
def token():
    """Выпускает JWT так же, как auth_serv — для тестов без поднятого auth."""
    def _make(user_id=1, role="PATIENT", ttl=timedelta(hours=1), secret=None):
        now = datetime.now(UTC)
        return jwt.encode({"sub": str(user_id), "role": role, "iat": now, "exp": now + ttl},
                          secret or settings.jwt_secret, algorithm=settings.jwt_algorithm)
    return _make


@pytest.fixture
def as_user(token):
    """Заголовки для запроса от имени пользователя: as_user(10, "DOCTOR")."""
    def _h(user_id, role):
        return {"Authorization": f"Bearer {token(user_id, role)}"}
    return _h
