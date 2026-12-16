from datetime import UTC, datetime

from app.recp_client import RecpPatient

DOC = (10, "DOCTOR")
RECP = (20, "RECEPTIONIST")


def test_allergies_crud_and_duplicate(client, as_user):
    r = client.post("/patients/100/allergies", json={"allergen": "Lidokaina", "severity": "SEVERE"},
                    headers=as_user(*RECP))
    assert r.status_code == 201, r.text
    assert r.json()["created_by"] == 20
    client.post("/patients/100/allergies", json={"allergen": "Lateks", "severity": "MILD"}, headers=as_user(*DOC))

    r = client.post("/patients/100/allergies", json={"allergen": "lidokaina"}, headers=as_user(*DOC))
    assert r.status_code == 409 and r.json()["code"] == "ALLERGY_EXISTS"

    lst = client.get("/patients/100/allergies", headers=as_user(*DOC)).json()
    assert [a["allergen"] for a in lst] == ["Lidokaina", "Lateks"]  # SEVERE первой

    r = client.post("/patients/100/allergies", json={"allergen": "X", "severity": "DEADLY"}, headers=as_user(*DOC))
    assert r.status_code == 422

    aid = lst[1]["id"]
    assert client.delete(f"/patients/999/allergies/{aid}", headers=as_user(*DOC)).status_code == 404
    assert client.delete(f"/patients/100/allergies/{aid}", headers=as_user(*DOC)).status_code == 204
    assert len(client.get("/patients/100/allergies", headers=as_user(*RECP)).json()) == 1


def test_allergies_forbidden_for_patient_and_admin(client, as_user):
    for who in ((1, "PATIENT"), (2, "ADMIN")):
        assert client.get("/patients/100/allergies", headers=as_user(*who)).status_code == 403
        assert client.post("/patients/100/allergies", json={"allergen": "X"}, headers=as_user(*who)).status_code == 403


def _visit(client, recp, as_user, appt_id, patient_id, start_at):
    recp.add_appointment(appt_id, patient_id=patient_id, start_at=start_at)
    return client.post("/visits", json={"appointment_id": appt_id}, headers=as_user(*DOC)).json()["id"]


def test_history_newest_first(client, recp, as_user):
    old = _visit(client, recp, as_user, 1, 100, datetime(2026, 1, 5, 9, tzinfo=UTC))
    new = _visit(client, recp, as_user, 2, 100, datetime(2026, 6, 5, 9, tzinfo=UTC))
    _visit(client, recp, as_user, 3, 200, datetime(2026, 7, 5, 9, tzinfo=UTC))
    r = client.get("/patients/100/history", headers=as_user(*RECP))
    assert [v["id"] for v in r.json()] == [new, old]


def test_patient_sees_only_own_and_only_verified(client, recp, as_user):
    _visit(client, recp, as_user, 1, 100, datetime(2026, 1, 5, 9, tzinfo=UTC))
    _visit(client, recp, as_user, 2, 200, datetime(2026, 1, 6, 9, tzinfo=UTC))
    client.post("/patients/200/allergies", json={"allergen": "Penicylina"}, headers=as_user(*DOC))

    recp.patients[5] = RecpPatient(id=100, user_id=5, is_verified=True)
    recp.patients[6] = RecpPatient(id=200, user_id=6, is_verified=False)

    r = client.get("/me/visits", headers=as_user(5, "PATIENT"))
    assert r.status_code == 200
    assert [v["patient_id"] for v in r.json()] == [100]
    assert client.get("/me/allergies", headers=as_user(5, "PATIENT")).json() == []

    r = client.get("/me/visits", headers=as_user(6, "PATIENT"))
    assert r.status_code == 403 and r.json()["code"] == "PATIENT_NOT_VERIFIED"
    assert client.get("/me/allergies", headers=as_user(6, "PATIENT")).status_code == 403

    assert client.get("/me/visits", headers=as_user(7, "PATIENT")).status_code == 404
    assert client.get("/me/visits", headers=as_user(*DOC)).status_code == 403
