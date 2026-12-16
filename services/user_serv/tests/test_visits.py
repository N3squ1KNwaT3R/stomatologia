from datetime import UTC, datetime

DOC = (10, "DOCTOR")
OTHER_DOC = (11, "DOCTOR")


def create_visit(client, as_user, appointment_id=1, who=DOC, **extra):
    return client.post("/visits", json={"appointment_id": appointment_id, **extra}, headers=as_user(*who))


def test_doctor_creates_visit_and_completes_appointment(client, recp, as_user):
    recp.add_appointment(1)
    r = create_visit(client, as_user, complaints="Ból zęba")
    assert r.status_code == 201, r.text
    v = r.json()
    assert v["patient_id"] == 100 and v["doctor_user_id"] == 10
    assert v["service_name"] == "Konsultacja"
    assert v["complaints"] == "Ból zęba"
    assert v["performed_services"] == [] and v["total"] == "0.00"
    assert recp.completed == [1]


def test_second_visit_same_appointment_409(client, recp, as_user):
    recp.add_appointment(1)
    assert create_visit(client, as_user).status_code == 201
    r = create_visit(client, as_user)
    assert r.status_code == 409
    assert r.json()["code"] == "VISIT_EXISTS"


def test_doctor_cannot_create_visit_for_foreign_appointment(client, recp, as_user):
    recp.add_appointment(1, doctor_user_id=10)
    r = create_visit(client, as_user, who=OTHER_DOC)
    assert r.status_code == 403
    assert r.json()["code"] == "NOT_YOUR_APPOINTMENT"
    assert recp.completed == []


def test_visit_requires_scheduled_appointment(client, recp, as_user):
    recp.add_appointment(1, status="PENDING")
    r = create_visit(client, as_user)
    assert r.status_code == 409
    assert r.json()["code"] == "APPOINTMENT_NOT_SCHEDULED"


def test_unknown_appointment_404(client, as_user):
    assert create_visit(client, as_user, appointment_id=999).status_code == 404


def test_only_doctor_creates_visit(client, recp, as_user):
    recp.add_appointment(1)
    for role in ("PATIENT", "RECEPTIONIST", "ADMIN"):
        assert create_visit(client, as_user, who=(10, role)).status_code == 403


def test_update_visit_only_own(client, recp, as_user):
    recp.add_appointment(1)
    vid = create_visit(client, as_user).json()["id"]
    r = client.patch(f"/visits/{vid}", json={"diagnosis": "Próchnica", "finished": True}, headers=as_user(*DOC))
    assert r.status_code == 200
    assert r.json()["diagnosis"] == "Próchnica"
    assert r.json()["finished_at"] is not None
    r = client.patch(f"/visits/{vid}", json={"diagnosis": "x"}, headers=as_user(*OTHER_DOC))
    assert r.status_code == 403


def test_performed_services_price_snapshot_and_override(client, recp, as_user):
    recp.add_appointment(1)
    vid = create_visit(client, as_user).json()["id"]
    r = client.post(f"/visits/{vid}/performed-services", json={"service_id": 2, "quantity": 2, "tooth_number": 36},
                    headers=as_user(*DOC))
    assert r.status_code == 201, r.text
    r = client.post(f"/visits/{vid}/performed-services", json={"service_id": 1, "price": "99.50"},
                    headers=as_user(*DOC))
    v = r.json()
    assert [(p["service_name"], p["quantity"], p["price"]) for p in v["performed_services"]] == [
        ("Wypełnienie", 2, "350.00"), ("Konsultacja", 1, "99.50")]
    assert v["total"] == "799.50"

    # смена прайса в recp не меняет уже внесённое
    recp.services[2] = recp.services[2].__class__(2, "Wypełnienie", 999)
    assert client.get(f"/visits/{vid}", headers=as_user(*DOC)).json()["total"] == "799.50"

    ps_id = v["performed_services"][1]["id"]
    assert client.delete(f"/visits/{vid}/performed-services/{ps_id}", headers=as_user(*OTHER_DOC)).status_code == 403
    assert client.delete(f"/visits/{vid}/performed-services/{ps_id}", headers=as_user(*DOC)).status_code == 204
    assert client.get(f"/visits/{vid}", headers=as_user(*DOC)).json()["total"] == "700.00"


def test_performed_service_validation(client, recp, as_user):
    recp.add_appointment(1)
    vid = create_visit(client, as_user).json()["id"]
    url = f"/visits/{vid}/performed-services"
    r = client.post(url, json={"service_id": 1, "tooth_number": 19}, headers=as_user(*DOC))
    assert r.status_code == 422 and r.json()["code"] == "VALIDATION_ERROR"
    assert client.post(url, json={"service_id": 1, "quantity": 0}, headers=as_user(*DOC)).status_code == 422
    r = client.post(url, json={"service_id": 404}, headers=as_user(*DOC))
    assert r.status_code == 422 and r.json()["code"] == "SERVICE_NOT_FOUND"


def test_visit_by_appointment(client, recp, as_user):
    recp.add_appointment(1)
    vid = create_visit(client, as_user).json()["id"]
    r = client.get("/visits/by-appointment/1", headers=as_user(1, "RECEPTIONIST"))
    assert r.status_code == 200 and r.json()["id"] == vid
    assert client.get("/visits/by-appointment/2", headers=as_user(*DOC)).status_code == 404
    assert client.get(f"/visits/{vid}", headers=as_user(5, "PATIENT")).status_code == 403
