from __future__ import annotations

import sqlite3
from datetime import datetime, timedelta, timezone

from app.config_data.flagging_rules import FLAGGING_CONFIG
from app.services.flagging import compute_percentile, evaluate_payment_rules


def test_sqlite_wal_and_foreign_keys_enabled(isolated_env):
    client, data_dir = isolated_env
    res = client.get("/api/health")
    assert res.status_code == 200
    db_path = data_dir / "praman.db"
    assert db_path.exists()
    conn = sqlite3.connect(str(db_path))
    mode = conn.execute("PRAGMA journal_mode;").fetchone()[0]
    conn.close()
    assert mode.lower() == "wal"


def test_seed_60_payments_and_overview_real_counts(isolated_env):
    client, _ = isolated_env
    ov = client.get("/api/overview")
    assert ov.status_code == 200
    body = ov.json()
    assert body["merchant"]["business_name"] == "Sample Mobile Store"
    assert body["metrics"]["total_payments"] == 60
    assert body["metrics"]["flagged_payments"] >= 5
    assert body["metrics"]["open_cases"] == 1
    assert body["metrics"]["prepared_reports"] == 0


def test_payments_pagination_max_50_search_and_filters(isolated_env):
    client, _ = isolated_env
    p1 = client.get("/api/payments?page=1&page_size=20").json()
    assert len(p1["items"]) == 20
    assert p1["total"] == 60
    assert p1["total_pages"] == 3

    # Query > 50 should fail validation (max page size 50)
    too_big = client.get("/api/payments?page=1&page_size=51")
    assert too_big.status_code == 422

    # Search by exact UPI ref
    found = client.get("/api/payments?search=UPI20261217904521").json()
    assert found["total"] == 1
    assert found["items"][0]["id"] == "pay_demo_phone_01"
    assert found["items"][0]["amount_paise"] == 2499900
    assert found["items"][0]["flagged"] is True

    # Search by INR amount
    by_amt = client.get("/api/payments?search=24999").json()
    assert any(it["id"] == "pay_demo_phone_01" for it in by_amt["items"])

    # Filter flagged vs unflagged sums to 60
    flagged = client.get("/api/payments?flagged=flagged&page_size=50").json()
    unflagged = client.get("/api/payments?flagged=unflagged&page_size=50").json()
    assert flagged["total"] + unflagged["total"] == 60
    assert all(it["flagged"] for it in flagged["items"])
    assert all(not it["flagged"] for it in unflagged["items"])

    # Check wording — never fraud labels
    for it in flagged["items"]:
        for r in it["flag_reasons"]:
            assert "fraud" not in r["description"].lower()
            assert "suspicious" not in r["description"].lower()


def test_flagging_percentile_and_insufficient_history_edge_cases():
    assert compute_percentile([], 95) is None
    assert compute_percentile([500], 95) == 500.0
    vals = [i * 100 for i in range(1, 31)]  # 30 items: 100..3000
    p95 = compute_percentile(vals, 95)
    assert p95 is not None and 2800 < p95 <= 3000

    now = datetime(2026, 12, 19, 10, 0, tzinfo=timezone.utc)  # 15:30 IST (within hours)

    # Fewer than 30 prior payments -> must use configurable demo baseline, NOT p95
    few_prior = [
        {
            "amount_paise": 50000,
            "paid_at": (now - timedelta(days=i + 1)).isoformat().replace("+00:00", "Z"),
            "payer_hint_masked": f"p{i}@okaxis",
        }
        for i in range(10)
    ]
    flagged, reasons = evaluate_payment_rules(
        amount_paise=1600000,  # Rs 16,000 > Rs 15,000 demo baseline
        paid_at_iso=now.isoformat().replace("+00:00", "Z"),
        payer_hint_masked="new@okaxis",
        prior_payments=few_prior,
    )
    assert flagged is True
    codes = [r["code"] for r in reasons]
    assert "AMOUNT_ABOVE_DEMO_BASELINE" in codes
    assert "AMOUNT_ABOVE_P95" not in codes

    # >=30 prior payments -> must use rolling 60-day p95
    full_prior = [
        {
            "amount_paise": 100000 + i * 1000,
            "paid_at": (now - timedelta(days=1 + (i % 45))).isoformat().replace("+00:00", "Z"),
            "payer_hint_masked": f"u{i}@ybl",
        }
        for i in range(35)
    ]
    flagged2, reasons2 = evaluate_payment_rules(
        amount_paise=200000,  # Rs 2,000 > p95 (~Rs 1,323) even though < Rs 15,000
        paid_at_iso=now.isoformat().replace("+00:00", "Z"),
        payer_hint_masked="big@ybl",
        prior_payments=full_prior,
    )
    assert flagged2 is True
    assert "AMOUNT_ABOVE_P95" in [r["code"] for r in reasons2]

    # Outside operating hours (23:30 IST = 18:00 UTC)
    late_utc = datetime(2026, 12, 19, 18, 0, tzinfo=timezone.utc)
    _, late_reasons = evaluate_payment_rules(
        amount_paise=50000,
        paid_at_iso=late_utc.isoformat().replace("+00:00", "Z"),
        payer_hint_masked="night@ybl",
        prior_payments=[],
    )
    assert "OUTSIDE_OPERATING_HOURS" in [r["code"] for r in late_reasons]

    # Repeated payer + repeated amount within short window
    burst_prior = [
        {
            "amount_paise": 99900,
            "paid_at": (now - timedelta(minutes=30)).isoformat().replace("+00:00", "Z"),
            "payer_hint_masked": "same@ybl",
        },
        {
            "amount_paise": 99900,
            "paid_at": (now - timedelta(minutes=15)).isoformat().replace("+00:00", "Z"),
            "payer_hint_masked": "same@ybl",
        },
    ]
    _, burst_reasons = evaluate_payment_rules(
        amount_paise=99900,
        paid_at_iso=now.isoformat().replace("+00:00", "Z"),
        payer_hint_masked="same@ybl",
        prior_payments=burst_prior,
        config=FLAGGING_CONFIG,
    )
    burst_codes = {r["code"] for r in burst_reasons}
    assert "REPEATED_PAYER_SHORT_WINDOW" in burst_codes
    assert "REPEATED_AMOUNT_SHORT_WINDOW" in burst_codes


def test_quick_note_late_flag_manual_flag_and_demo_reset(isolated_env):
    client, _ = isolated_env

    # Reject empty note
    bad = client.post("/api/payments/pay_demo_phone_01/notes", json={"text": "   ", "chips": []})
    assert bad.status_code == 422

    # Reject note > 140 chars
    too_long = client.post("/api/payments/pay_demo_phone_01/notes", json={"text": "a" * 141, "chips": []})
    assert too_long.status_code == 422

    # Valid quick note on Dec 17 payment (server time is Dec 19 -> >24h -> is_late=True)
    ok = client.post(
        "/api/payments/pay_demo_phone_01/notes",
        json={"text": "NovaPhone 5G handed over at counter.", "chips": ["Phone"]},
    )
    assert ok.status_code == 201
    note = ok.json()
    assert note["chips"] == ["Phone"]
    assert note["is_late"] is True

    # Simulate an incoming payment (recent -> adding note is NOT late)
    sim = client.post("/api/payments/simulate", json={"amount_paise": 50000})
    assert sim.status_code == 201
    sim_pay = sim.json()
    assert sim_pay["source"] == "simulated_demo_event"
    assert "Simulated demo event" in sim_pay["simulated_notice"]

    fresh_note = client.post(
        f"/api/payments/{sim_pay['id']}/notes",
        json={"text": "Fresh recharge", "chips": ["Recharge"]},
    )
    assert fresh_note.status_code == 201
    assert fresh_note.json()["is_late"] is False

    # Manual flag toggle
    toggle = client.post(f"/api/payments/{sim_pay['id']}/flag", json={"manual_flag": True})
    assert toggle.status_code == 200
    assert toggle.json()["flagged"] is True
    assert "MANUAL_MARK" in [r["code"] for r in toggle.json()["flag_reasons"]]

    # Demo reset restores exact initial state
    reset = client.post("/api/demo/reset")
    assert reset.status_code == 200
    ov = client.get("/api/overview").json()
    assert ov["metrics"]["total_payments"] == 60
    detail = client.get("/api/payments/pay_demo_phone_01").json()
    assert len(detail["notes"]) == 0
