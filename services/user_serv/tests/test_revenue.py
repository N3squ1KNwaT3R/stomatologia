from datetime import UTC, datetime

DOC = (10, "DOCTOR")
ADMIN = (1, "ADMIN")


def _visit_with(client, recp, as_user, appt_id, start_at, items):
    recp.add_appointment(appt_id, start_at=start_at)
    vid = client.post("/visits", json={"appointment_id": appt_id}, headers=as_user(*DOC)).json()["id"]
    for item in items:
        client.post(f"/visits/{vid}/performed-services", json=item, headers=as_user(*DOC))


def test_revenue_total_by_day_and_service(client, recp, as_user):
    _visit_with(client, recp, as_user, 1, datetime(2026, 12, 1, 9, tzinfo=UTC),
                [{"service_id": 2, "quantity": 2}, {"service_id": 1}])           # 850
    _visit_with(client, recp, as_user, 2, datetime(2026, 12, 3, 12, tzinfo=UTC),
                [{"service_id": 1, "price": "100.00"}])                        # 100
    # 23:30 UTC 3 декабря = 00:30 4 декабря в Варшаве -> вне периода по времени клиники
    _visit_with(client, recp, as_user, 3, datetime(2026, 12, 3, 23, 30, tzinfo=UTC), [{"service_id": 1}])
    _visit_with(client, recp, as_user, 4, datetime(2026, 11, 30, 9, tzinfo=UTC), [{"service_id": 1}])

    r = client.get("/admin/revenue", params={"date_from": "2026-12-01", "date_to": "2026-12-03"},
                   headers=as_user(*ADMIN))
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["total"] == "950.00"
    assert body["visits"] == 2
    assert [(d["date"], d["total"]) for d in body["by_day"]] == [
        ("2026-12-01", "850.00"), ("2026-12-02", "0.00"), ("2026-12-03", "100.00")]
    assert [(s["service_name"], s["quantity"], s["total"]) for s in body["by_service"]] == [
        ("Wypełnienie", 2, "700.00"), ("Konsultacja", 2, "250.00")]


def test_revenue_admin_only_and_range_validation(client, as_user):
    for role in ("DOCTOR", "RECEPTIONIST", "PATIENT"):
        assert client.get("/admin/revenue", headers=as_user(1, role)).status_code == 403
    r = client.get("/admin/revenue", params={"date_from": "2026-12-05", "date_to": "2026-12-01"},
                   headers=as_user(*ADMIN))
    assert r.status_code == 422 and r.json()["code"] == "INVALID_RANGE"
    assert client.get("/admin/revenue", headers=as_user(*ADMIN)).json()["total"] == "0.00"
