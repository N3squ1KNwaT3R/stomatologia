"""Медкарта: аллергии и история визитов. Персонал — DOCTOR, RECEPTIONIST; пациент — /me/*, только после верификации."""
from fastapi import APIRouter, Depends, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import CurrentUser, require_role
from app.db import get_db
from app.errors import AppError
from app.models import PatientAllergy, Visit
from app.recp_client import RecpClient, get_recp_client
from app.schemas import AllergyCreate, AllergyOut, VisitOut

router = APIRouter(tags=["medical record"])

STAFF = ("DOCTOR", "RECEPTIONIST")


def _allergies(db: Session, patient_id: int) -> list[PatientAllergy]:
    # SEVERE сверху — врач должен увидеть сразу
    order = {"SEVERE": 0, "MODERATE": 1, "MILD": 2}
    rows = db.scalars(select(PatientAllergy).where(PatientAllergy.patient_id == patient_id)
                      .order_by(PatientAllergy.allergen)).all()
    return sorted(rows, key=lambda a: order.get(a.severity, 9))


def _history(db: Session, patient_id: int) -> list[Visit]:
    return list(db.scalars(select(Visit).where(Visit.patient_id == patient_id)
                           .order_by(Visit.start_at.desc(), Visit.id.desc())))


@router.get("/patients/{patient_id}/allergies", response_model=list[AllergyOut])
def list_allergies(
    patient_id: int,
    _: CurrentUser = Depends(require_role(*STAFF)),
    db: Session = Depends(get_db),
) -> list[PatientAllergy]:
    return _allergies(db, patient_id)


@router.post("/patients/{patient_id}/allergies", response_model=AllergyOut, status_code=status.HTTP_201_CREATED)
def add_allergy(
    patient_id: int,
    data: AllergyCreate,
    user: CurrentUser = Depends(require_role(*STAFF)),
    db: Session = Depends(get_db),
) -> PatientAllergy:
    duplicate = db.scalar(select(PatientAllergy.id).where(
        PatientAllergy.patient_id == patient_id,
        func.lower(PatientAllergy.allergen) == data.allergen.lower(),
    ))
    if duplicate:
        raise AppError(409, "ALLERGY_EXISTS", "This allergy is already recorded for the patient")
    allergy = PatientAllergy(patient_id=patient_id, allergen=data.allergen, reaction=data.reaction,
                             severity=data.severity, notes=data.notes, created_by=user.id)
    db.add(allergy)
    try:
        db.commit()
    except IntegrityError:
        # дубль поймали выше, значит не прошёл FK на patients
        db.rollback()
        raise AppError(404, "PATIENT_NOT_FOUND", "Patient not found")
    db.refresh(allergy)
    return allergy


@router.delete("/patients/{patient_id}/allergies/{allergy_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_allergy(
    patient_id: int,
    allergy_id: int,
    _: CurrentUser = Depends(require_role(*STAFF)),
    db: Session = Depends(get_db),
) -> None:
    allergy = db.get(PatientAllergy, allergy_id)
    if allergy is None or allergy.patient_id != patient_id:
        raise AppError(404, "ALLERGY_NOT_FOUND", "Allergy not found")
    db.delete(allergy)
    db.commit()


@router.get("/patients/{patient_id}/history", response_model=list[VisitOut])
def patient_history(
    patient_id: int,
    _: CurrentUser = Depends(require_role(*STAFF)),
    db: Session = Depends(get_db),
) -> list[Visit]:
    """Визиты от новых к старым, с выполненными услугами."""
    return _history(db, patient_id)


# ---------- пациент про себя ----------

def _verified_patient_id(user: CurrentUser, recp: RecpClient) -> int:
    patient = recp.get_patient_by_user(user.id)
    if patient is None:
        raise AppError(404, "PATIENT_NOT_FOUND", "No patient card for this account")
    if not patient.is_verified:
        raise AppError(403, "PATIENT_NOT_VERIFIED",
                       "Medical record is available after identity verification at the reception")
    return patient.id


@router.get("/me/visits", response_model=list[VisitOut])
def my_visits(
    user: CurrentUser = Depends(require_role("PATIENT")),
    db: Session = Depends(get_db),
    recp: RecpClient = Depends(get_recp_client),
) -> list[Visit]:
    return _history(db, _verified_patient_id(user, recp))


@router.get("/me/allergies", response_model=list[AllergyOut])
def my_allergies(
    user: CurrentUser = Depends(require_role("PATIENT")),
    db: Session = Depends(get_db),
    recp: RecpClient = Depends(get_recp_client),
) -> list[PatientAllergy]:
    return _allergies(db, _verified_patient_id(user, recp))
