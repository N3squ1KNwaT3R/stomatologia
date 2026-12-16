"""Вызовы user_serv -> recp_serv (docs/contracts.md, «Внутренние вызовы»).

recp_serv (Java) отдаёт JSON в camelCase — здесь переводим в простые dataclass'ы.
В тестах клиент подменяется через app.dependency_overrides[get_recp_client].
"""
import logging
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal

import httpx

from app.config import settings
from app.errors import AppError

log = logging.getLogger(__name__)


@dataclass(frozen=True)
class RecpAppointment:
    id: int
    patient_id: int
    doctor_user_id: int
    service_id: int
    start_at: datetime
    status: str


@dataclass(frozen=True)
class RecpService:
    id: int
    name: str
    price: Decimal


@dataclass(frozen=True)
class RecpPatient:
    id: int
    user_id: int | None
    is_verified: bool


class RecpClient:
    def __init__(self, base_url: str, internal_token: str, timeout: float = 5.0):
        self.base_url = base_url.rstrip("/")
        self.headers = {"X-Internal-Token": internal_token}
        self.timeout = timeout

    def _request(self, method: str, path: str) -> httpx.Response | None:
        """None — если recp ответил 404. Остальные ошибки -> 502/503 с нашим форматом."""
        try:
            r = httpx.request(method, f"{self.base_url}{path}", headers=self.headers, timeout=self.timeout)
        except httpx.HTTPError as exc:
            log.error("recp_serv недоступен: %s %s: %s", method, path, exc)
            raise AppError(503, "RECP_UNAVAILABLE", "Reception service is unavailable")
        if r.status_code == 404:
            return None
        if r.status_code == 409:
            raise AppError(409, "RECP_CONFLICT", _detail(r) or "Conflict in reception service")
        if r.status_code >= 400:
            log.error("recp_serv %s %s -> %s %s", method, path, r.status_code, r.text[:300])
            raise AppError(502, "RECP_ERROR", "Reception service error")
        return r

    def get_appointment(self, appointment_id: int) -> RecpAppointment | None:
        r = self._request("GET", f"/internal/appointments/{appointment_id}")
        if r is None:
            return None
        d = r.json()
        return RecpAppointment(id=d["id"], patient_id=d["patientId"], doctor_user_id=d["doctorUserId"],
                               service_id=d["serviceId"], start_at=datetime.fromisoformat(d["startAt"]),
                               status=d["status"])

    def complete_appointment(self, appointment_id: int) -> None:
        if self._request("POST", f"/internal/appointments/{appointment_id}/complete") is None:
            raise AppError(404, "APPOINTMENT_NOT_FOUND", "Appointment not found")

    def get_service(self, service_id: int) -> RecpService | None:
        r = self._request("GET", f"/internal/services/{service_id}")
        if r is None:
            return None
        d = r.json()
        return RecpService(id=d["id"], name=d["name"], price=Decimal(str(d["price"])))

    def get_patient_by_user(self, user_id: int) -> RecpPatient | None:
        r = self._request("GET", f"/internal/patients/by-user/{user_id}")
        if r is None:
            return None
        d = r.json()
        verified = d.get("isVerified", d.get("verified", False))
        return RecpPatient(id=d["id"], user_id=d.get("userId"), is_verified=bool(verified))


def _detail(r: httpx.Response) -> str | None:
    try:
        return r.json().get("detail")
    except ValueError:
        return None


def get_recp_client() -> RecpClient:
    return RecpClient(settings.recp_url, settings.internal_token)
