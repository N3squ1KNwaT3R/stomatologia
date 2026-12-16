"""Визиты (приёмы) и выполненные услуги. Создаёт и правит только врач — и только свои."""
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import CurrentUser, require_role
from app.db import get_db
from app.errors import AppError
from app.models import PerformedService, Visit
from app.recp_client import RecpClient, get_recp_client
from app.routers.common import as_utc, get_visit_or_404
from app.schemas import PerformedServiceCreate, VisitCreate, VisitOut, VisitUpdate

router = APIRouter(prefix="/visits", tags=["visits"])

DOCTOR = "DOCTOR"
RECEPTIONIST = "RECEPTIONIST"


def _check_owner(visit: Visit, user: CurrentUser) -> None:
    if visit.doctor_user_id != user.id:
        raise AppError(403, "NOT_YOUR_VISIT", "Only the doctor of this visit can change it")


@router.post("", response_model=VisitOut, status_code=status.HTTP_201_CREATED)
def create_visit(
    data: VisitCreate,
    user: CurrentUser = Depends(require_role(DOCTOR)),
    db: Session = Depends(get_db),
    recp: RecpClient = Depends(get_recp_client),
) -> Visit:
    """Врач начинает приём по записи. Запись должна быть его и в статусе SCHEDULED; после — COMPLETED в recp."""
    if db.scalar(select(Visit.id).where(Visit.appointment_id == data.appointment_id)):
        raise AppError(409, "VISIT_EXISTS", "Visit for this appointment already exists")

    appt = recp.get_appointment(data.appointment_id)
    if appt is None:
        raise AppError(404, "APPOINTMENT_NOT_FOUND", "Appointment not found")
    if appt.doctor_user_id != user.id:
        raise AppError(403, "NOT_YOUR_APPOINTMENT", "Appointment belongs to another doctor")
    if appt.status != "SCHEDULED":
        raise AppError(409, "APPOINTMENT_NOT_SCHEDULED", f"Appointment status is {appt.status}, expected SCHEDULED")

    service = recp.get_service(appt.service_id)
    visit = Visit(
        appointment_id=appt.id,
        patient_id=appt.patient_id,
        doctor_user_id=appt.doctor_user_id,
        service_id=appt.service_id,
        service_name=service.name if service else f"#{appt.service_id}",
        start_at=as_utc(appt.start_at),
        started_at=datetime.now(UTC),
        complaints=data.complaints,
        diagnosis=data.diagnosis,
        summary=data.summary,
        recommendations=data.recommendations,
    )
    db.add(visit)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise AppError(409, "VISIT_EXISTS", "Visit for this appointment already exists")
    # Если recp не ответил — исключение, транзакция не закоммичена, визита не будет
    recp.complete_appointment(appt.id)
    db.commit()
    db.refresh(visit)
    return visit


@router.get("/by-appointment/{appointment_id}", response_model=VisitOut)
def get_visit_by_appointment(
    appointment_id: int,
    _: CurrentUser = Depends(require_role(DOCTOR, RECEPTIONIST)),
    db: Session = Depends(get_db),
) -> Visit:
    visit = db.scalar(select(Visit).where(Visit.appointment_id == appointment_id))
    if visit is None:
        raise AppError(404, "VISIT_NOT_FOUND", "No visit for this appointment")
    return visit


@router.get("/{visit_id}", response_model=VisitOut)
def get_visit(
    visit_id: int,
    _: CurrentUser = Depends(require_role(DOCTOR, RECEPTIONIST)),
    db: Session = Depends(get_db),
) -> Visit:
    return get_visit_or_404(db, visit_id)


@router.patch("/{visit_id}", response_model=VisitOut)
def update_visit(
    visit_id: int,
    data: VisitUpdate,
    user: CurrentUser = Depends(require_role(DOCTOR)),
    db: Session = Depends(get_db),
) -> Visit:
    visit = get_visit_or_404(db, visit_id)
    _check_owner(visit, user)
    fields = data.model_dump(exclude_unset=True)
    finished = fields.pop("finished", None)
    for name, value in fields.items():
        setattr(visit, name, value)
    if finished is True:
        visit.finished_at = datetime.now(UTC)
    elif finished is False:
        visit.finished_at = None
    db.commit()
    db.refresh(visit)
    return visit


@router.post("/{visit_id}/performed-services", response_model=VisitOut, status_code=status.HTTP_201_CREATED)
def add_performed_service(
    visit_id: int,
    data: PerformedServiceCreate,
    user: CurrentUser = Depends(require_role(DOCTOR)),
    db: Session = Depends(get_db),
    recp: RecpClient = Depends(get_recp_client),
) -> Visit:
    """Цена — снимок текущей цены услуги из recp (можно переопределить полем price)."""
    visit = get_visit_or_404(db, visit_id)
    _check_owner(visit, user)
    service = recp.get_service(data.service_id)
    if service is None:
        raise AppError(422, "SERVICE_NOT_FOUND", "Service not found")
    visit.performed_services.append(PerformedService(
        service_id=service.id,
        service_name=service.name,
        tooth_number=data.tooth_number,
        quantity=data.quantity,
        price=data.price if data.price is not None else service.price,
    ))
    db.commit()
    db.refresh(visit)
    return visit


@router.delete("/{visit_id}/performed-services/{ps_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_performed_service(
    visit_id: int,
    ps_id: int,
    user: CurrentUser = Depends(require_role(DOCTOR)),
    db: Session = Depends(get_db),
) -> None:
    visit = get_visit_or_404(db, visit_id)
    _check_owner(visit, user)
    ps = next((p for p in visit.performed_services if p.id == ps_id), None)
    if ps is None:
        raise AppError(404, "PERFORMED_SERVICE_NOT_FOUND", "Performed service not found")
    visit.performed_services.remove(ps)  # delete-orphan удалит строку
    db.commit()
