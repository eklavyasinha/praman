from __future__ import annotations

import json
import random
import shutil
import sqlite3
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List

from app.config import Settings
from app.db import init_schema, utc_now_iso
from app.services.audit import log_audit
from app.services.flagging import recompute_all_merchant_flags
from app.services.sample_docs import find_sample_by_id

DEMO_MERCHANT_ID = "mer_sample_mobile_01"
DEMO_MERCHANT_NAME = "Sample Mobile Store"
DEMO_MERCHANT_CATEGORY = "Mobile & Electronics Retail"

IST = timezone(timedelta(hours=5, minutes=30))


def _ist_to_utc_iso(y: int, m: int, d: int, hour: int, minute: int) -> str:
    dt = datetime(y, m, d, hour, minute, tzinfo=IST).astimezone(timezone.utc)
    return dt.replace(microsecond=0).isoformat().replace("+00:00", "Z")


def seed_database(conn: sqlite3.Connection, settings: Settings, force_reset: bool = False) -> Dict[str, Any]:
    """
    Seed Sample Mobile Store + 60 fictional transactions + realistic notes + 1 existing demo case.
    When `force_reset=True`, clears all tables and wipes generated uploads/reports first.
    """
    if not force_reset:
        existing = conn.execute(
            "SELECT id FROM merchants WHERE id = ?",
            (DEMO_MERCHANT_ID,),
        ).fetchone()
        if existing is not None:
            return {"seeded": False, "reason": "already_seeded"}

    if force_reset:
        # Clear runtime files safely inside configured directories
        for target_dir in (settings.uploads_dir, settings.reports_dir):
            if target_dir.exists():
                for child in target_dir.iterdir():
                    if child.is_file():
                        child.unlink(missing_ok=True)
                    elif child.is_dir():
                        shutil.rmtree(child, ignore_errors=True)
        # Wipe all rows while honoring foreign keys
        for table in (
            "reports",
            "case_events",
            "extractions",
            "cases",
            "documents",
            "notes",
            "payments",
            "audit_log",
            "app_settings",
            "merchants",
        ):
            conn.execute(f"DELETE FROM {table}")

    now_iso = utc_now_iso()
    conn.execute(
        """
        INSERT INTO merchants (id, business_name, business_category, created_at)
        VALUES (?, ?, ?, ?)
        """,
        (DEMO_MERCHANT_ID, DEMO_MERCHANT_NAME, DEMO_MERCHANT_CATEGORY, now_iso),
    )

    # Default honest app settings: external AI consent is OFF until explicitly enabled.
    default_settings = {
        "ai_external_consent": False,
        "ai_consent_provider": None,
        "ai_consent_updated_at": None,
        "language": "en",
    }
    for k, v in default_settings.items():
        conn.execute(
            """
            INSERT INTO app_settings (key, value_json, updated_at)
            VALUES (?, ?, ?)
            """,
            (k, json.dumps(v), now_iso),
        )

    # Build 60 deterministic fictional payments anchored to 2026-10-22 .. 2026-12-19
    # so they match the bundled sample notice dates cleanly and provide >=30 prior txns for rolling 60d p95.
    rng = random.Random(20261219)
    anchor_date = datetime(2026, 12, 19, tzinfo=IST)

    payer_pool = [
        "an•••••@okicici",
        "vi•••••@ybl",
        "pr•••••@okhdfcbank",
        "su•••••@oksbi",
        "me•••••@okicici",
        "ka•••••@ibl",
        "de•••••@okaxis",
        "ni•••••@ybl",
        "ro•••••@okicici",
        "sa•••••@okhdfcbank",
        "ar•••••@okhdfcbank",
        "po•••••@oksbi",
    ]
    typical_amounts_paise = [
        19900, 24900, 29900, 34900, 49900, 59900, 69900, 79900, 89900,
        99900, 119900, 149900, 179900, 199900, 249900, 299900, 349900,
        429900, 499900, 649900, 899900, 1299900, 1599900,
    ]

    payments: List[Dict[str, Any]] = []

    # 50 background historical transactions (days -58 to -3)
    for idx in range(50):
        day_offset = 58 - int((idx / 50.0) * 55)
        dt_day = anchor_date - timedelta(days=day_offset)
        hour = rng.randint(10, 20)
        minute = rng.randint(3, 56)
        amt = rng.choice(typical_amounts_paise)
        # Include 2 realistic bigger phone sales earlier so p95 lands around Rs 15,999-19,999
        if idx == 12:
            amt = 1699900
        elif idx == 30:
            amt = 1899900
        paid_at = _ist_to_utc_iso(dt_day.year, dt_day.month, dt_day.day, hour, minute)
        upi_ref = f"UPI{dt_day.strftime('%Y%m%d')}{100100 + idx * 17}"
        payments.append(
            {
                "id": f"pay_hist_{idx + 1:02d}",
                "upi_ref": upi_ref,
                "amount_paise": amt,
                "paid_at": paid_at,
                "payer_hint_masked": rng.choice(payer_pool),
                "payment_status": "COMPLETED",
                "manual_flag": 0,
                "source": "seeded_demo",
            }
        )

    # 10 curated scenario transactions (total = 60)
    curated = [
        # Repeated payer burst (3 within 90 mins on Dec 10)
        {
            "id": "pay_repeat_payer_01",
            "upi_ref": "UPI20261210301101",
            "amount_paise": 79900,
            "paid_at": _ist_to_utc_iso(2026, 12, 10, 14, 10),
            "payer_hint_masked": "ku•••••@ybl",
            "payment_status": "COMPLETED",
            "manual_flag": 0,
            "source": "seeded_demo",
        },
        {
            "id": "pay_repeat_payer_02",
            "upi_ref": "UPI20261210301148",
            "amount_paise": 49900,
            "paid_at": _ist_to_utc_iso(2026, 12, 10, 14, 42),
            "payer_hint_masked": "ku•••••@ybl",
            "payment_status": "COMPLETED",
            "manual_flag": 0,
            "source": "seeded_demo",
        },
        {
            "id": "pay_repeat_payer_03",
            "upi_ref": "UPI20261210301199",
            "amount_paise": 99900,
            "paid_at": _ist_to_utc_iso(2026, 12, 10, 15, 25),
            "payer_hint_masked": "ku•••••@ybl",
            "payment_status": "COMPLETED",
            "manual_flag": 0,
            "source": "seeded_demo",
        },
        # Repeated identical amount burst (3 x INR 1,499 within 45 mins on Dec 12)
        {
            "id": "pay_repeat_amt_01",
            "upi_ref": "UPI20261212550011",
            "amount_paise": 149900,
            "paid_at": _ist_to_utc_iso(2026, 12, 12, 17, 5),
            "payer_hint_masked": "ra•••••@oksbi",
            "payment_status": "COMPLETED",
            "manual_flag": 0,
            "source": "seeded_demo",
        },
        {
            "id": "pay_repeat_amt_02",
            "upi_ref": "UPI20261212550029",
            "amount_paise": 149900,
            "paid_at": _ist_to_utc_iso(2026, 12, 12, 17, 26),
            "payer_hint_masked": "sh•••••@okicici",
            "payment_status": "COMPLETED",
            "manual_flag": 0,
            "source": "seeded_demo",
        },
        {
            "id": "pay_repeat_amt_03",
            "upi_ref": "UPI20261212550044",
            "amount_paise": 149900,
            "paid_at": _ist_to_utc_iso(2026, 12, 12, 17, 48),
            "payer_hint_masked": "ta•••••@oksbi",
            "payment_status": "COMPLETED",
            "manual_flag": 0,
            "source": "seeded_demo",
        },
        # Pre-existing open demo case payment (Dec 5, INR 21,999 — above p95)
        {
            "id": "pay_case_existing_01",
            "upi_ref": "UPI20261205441802",
            "amount_paise": 2199900,
            "paid_at": _ist_to_utc_iso(2026, 12, 5, 16, 15),
            "payer_hint_masked": "mo•••••@okhdfcbank",
            "payment_status": "COMPLETED",
            "manual_flag": 0,
            "source": "seeded_demo",
        },
        # Two possible-match candidates for the RBI sample notice (INR 18,500 on Dec 15 within 24h)
        {
            "id": "pay_demo_rbi_01",
            "upi_ref": "UPI20261215880214",
            "amount_paise": 1850000,
            "paid_at": _ist_to_utc_iso(2026, 12, 15, 12, 40),
            "payer_hint_masked": "ha•••••@okicici",
            "payment_status": "COMPLETED",
            "manual_flag": 0,
            "source": "seeded_demo",
        },
        {
            "id": "pay_demo_rbi_02",
            "upi_ref": "UPI20261215880971",
            "amount_paise": 1850000,
            "paid_at": _ist_to_utc_iso(2026, 12, 15, 19, 12),
            "payer_hint_masked": "ja•••••@ybl",
            "payment_status": "COMPLETED",
            "manual_flag": 0,
            "source": "seeded_demo",
        },
        # Star golden-path payment (Dec 17, INR 24,999, matches sample_police_hold_notice.pdf & sample_invoice_phone.pdf)
        {
            "id": "pay_demo_phone_01",
            "upi_ref": "UPI20261217904521",
            "amount_paise": 2499900,
            "paid_at": _ist_to_utc_iso(2026, 12, 17, 15, 32),
            "payer_hint_masked": "ra•••••@okaxis",
            "payment_status": "COMPLETED",
            "manual_flag": 0,
            "source": "seeded_demo",
        },
    ]
    payments.extend(curated)

    # Also tweak one background txn to be outside operating hours (late evening 23:28 IST)
    payments[46]["paid_at"] = _ist_to_utc_iso(2026, 12, 13, 23, 28)
    payments[46]["upi_ref"] = "UPI20261213998811"
    payments[46]["amount_paise"] = 349900

    # Insert payments
    conn.executemany(
        """
        INSERT INTO payments (
            id, merchant_id, upi_ref, amount_paise, paid_at,
            payer_hint_masked, payment_status, flagged, manual_flag,
            flag_reasons_json, source, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, '[]', ?, ?)
        """,
        [
            (
                p["id"],
                DEMO_MERCHANT_ID,
                p["upi_ref"],
                p["amount_paise"],
                p["paid_at"],
                p["payer_hint_masked"],
                p["payment_status"],
                p["manual_flag"],
                p["source"],
                p["paid_at"],
            )
            for p in payments
        ],
    )

    # Run deterministic flagging across all 60 payments
    flagged_count = recompute_all_merchant_flags(conn, DEMO_MERCHANT_ID)

    # Seed realistic merchant notes (leave pay_demo_phone_01 un-noted for the live golden path!)
    seeded_notes = [
        ("pay_hist_05", ["Recharge"], "Prepaid annual pack recharge.", False, _ist_to_utc_iso(2026, 10, 28, 12, 10)),
        ("pay_hist_13", ["Phone"], "Mid-range handset sold with box bill.", False, _ist_to_utc_iso(2026, 11, 5, 16, 40)),
        ("pay_hist_22", ["Repair"], "Screen replacement + temper glass.", False, _ist_to_utc_iso(2026, 11, 15, 18, 5)),
        ("pay_hist_31", ["Phone"], "Smartphone sale, warranty card handed over.", True, _ist_to_utc_iso(2026, 11, 26, 11, 20)),
        ("pay_hist_40", ["Accessory"], "Wireless earbuds and USB-C adapter.", False, _ist_to_utc_iso(2026, 12, 3, 13, 15)),
        ("pay_case_existing_01", ["Phone"], "Handset sold at counter; customer asked for bill on WhatsApp.", False, _ist_to_utc_iso(2026, 12, 5, 18, 0)),
        ("pay_repeat_payer_01", ["Accessory"], "Charger + cable for office phone.", False, _ist_to_utc_iso(2026, 12, 10, 16, 30)),
    ]
    for idx, (pid, chips, text, is_late, created_at) in enumerate(seeded_notes, start=1):
        conn.execute(
            """
            INSERT INTO notes (id, payment_id, text, chips_json, is_late, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (f"note_seed_{idx:02d}", pid, text, json.dumps(chips), 1 if is_late else 0, created_at),
        )

    # Seed 1 pre-existing open Route A case so Cases, Dashboard, and Needs Attention start alive
    # Copy the sample police PDF under a UUID name into uploads? No — keep a distinct seeded notice copy
    # inside uploads so deleting/resetting works consistently, and mark it clearly as sample demo data.
    existing_case_id = "case_demo_01"
    existing_notice_id = "doc_seed_notice_01"
    police_sample = find_sample_by_id(settings.sample_docs_dir, "sample_police_hold")
    if police_sample is not None:
        src = settings.sample_docs_dir / police_sample["filename"]
        stored_name = f"seed_{uuid.uuid4().hex}.pdf"
        dst = settings.uploads_dir / stored_name
        settings.uploads_dir.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dst)
        conn.execute(
            """
            INSERT INTO cases (
                id, merchant_id, route, suggested_route, classification_confirmed,
                classification_confidence, classification_phrases_json, classification_reason,
                notice_document_id, holding_entity, hold_date, notice_date,
                grievance_submitted_date, rbi_early_adopted, edd_satisfied,
                continuation_direction_received, disputed_amount_paise, notice_reference,
                payment_id, match_status, rejected_payment_ids_json, checklist_overrides_json,
                delivery_applicable, status, created_at, updated_at
            )
            VALUES (?, ?, 'ROUTE_A_MHA_NCRP', 'ROUTE_A_MHA_NCRP', 1, 'HIGH', ?, ?,
                    NULL, 'Sample Cyber Crime Cell — Demo Unit', '2026-12-06', '2026-12-07',
                    '2026-12-10', 'unknown', 'unknown', 'unknown', 2199900, 'DEMO-NCRP-2026-0388',
                    'pay_case_existing_01', 'CONFIRMED', '[]', '{}',
                    1, 'GATHERING_EVIDENCE', ?, ?)
            """,
            (
                existing_case_id,
                DEMO_MERCHANT_ID,
                json.dumps(["NCRP-CFCFRMS", "Cyber Crime Cell", "1930"]),
                "Pre-seeded fictional Route A example missing invoice and delivery record.",
                _ist_to_utc_iso(2026, 12, 8, 11, 15),
                _ist_to_utc_iso(2026, 12, 10, 14, 0),
            ),
        )
        conn.execute(
            """
            INSERT INTO documents (
                id, payment_id, case_id, kind, original_name, stored_name,
                mime, size, sha256, is_sample, uploaded_at
            )
            VALUES (?, ?, ?, 'notice', ?, ?, 'application/pdf', ?, ?, 1, ?)
            """,
            (
                existing_notice_id,
                "pay_case_existing_01",
                existing_case_id,
                "sample_existing_case_notice_demo.pdf",
                stored_name,
                police_sample["size"],
                police_sample["sha256"],
                _ist_to_utc_iso(2026, 12, 8, 11, 15),
            ),
        )
        conn.execute(
            "UPDATE cases SET notice_document_id = ? WHERE id = ?",
            (existing_notice_id, existing_case_id),
        )
        conn.execute(
            """
            INSERT INTO extractions (
                id, document_id, provider, is_sample_analysis, fields_json,
                confidence_json, reviewed_fields_json, reviewed, warnings_json,
                created_at, updated_at
            )
            VALUES (?, ?, 'sample_prerecorded', 1, ?, ?, ?, 1, ?, ?, ?)
            """,
            (
                "ext_seed_01",
                existing_notice_id,
                json.dumps(
                    {
                        "document_type": {"value": "Police / investigating-authority-linked hold notice", "confidence": 0.94, "source_ref": "Page 1, Header"},
                        "notice_date": {"value": "2026-12-07", "confidence": 0.95, "source_ref": "Demo seed"},
                        "hold_date": {"value": "2026-12-06", "confidence": 0.95, "source_ref": "Demo seed"},
                        "amount": {"value": "21999.00", "confidence": 0.98, "source_ref": "Demo seed"},
                        "upi_ref": {"value": "UPI20261205441802", "confidence": 0.97, "source_ref": "Demo seed"},
                        "merchant_name": {"value": "Sample Mobile Store", "confidence": 0.96, "source_ref": "Demo seed"},
                        "issuing_entity": {"value": "Sample Cyber Crime Cell — Demo Unit", "confidence": 0.92, "source_ref": "Demo seed"},
                        "notice_reference": {"value": "DEMO-NCRP-2026-0388", "confidence": 0.95, "source_ref": "Demo seed"},
                    }
                ),
                json.dumps({"overall": 0.95}),
                json.dumps(
                    {
                        "document_type": "Police / investigating-authority-linked hold notice",
                        "notice_date": "2026-12-07",
                        "hold_date": "2026-12-06",
                        "amount": "21999.00",
                        "upi_ref": "UPI20261205441802",
                        "merchant_name": "Sample Mobile Store",
                        "issuing_entity": "Sample Cyber Crime Cell — Demo Unit",
                        "notice_reference": "DEMO-NCRP-2026-0388",
                    }
                ),
                json.dumps(["Pre-recorded sample analysis — not processed by an AI model."]),
                _ist_to_utc_iso(2026, 12, 8, 11, 16),
                _ist_to_utc_iso(2026, 12, 8, 11, 20),
            ),
        )
        # Recompute timeline events for the seeded case (lazy import to avoid cycle)
        from app.services.timeline import sync_case_events
        sync_case_events(conn, existing_case_id)

    log_audit(
        conn,
        "system",
        DEMO_MERCHANT_ID,
        "demo_reset" if force_reset else "demo_seeded",
        {"payments_seeded": len(payments), "flagged_count": flagged_count},
    )

    return {
        "seeded": True,
        "reset": force_reset,
        "merchant_id": DEMO_MERCHANT_ID,
        "payments_seeded": len(payments),
        "flagged_count": flagged_count,
    }
