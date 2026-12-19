from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation
from typing import Any, Dict, List, Optional

from app.services.flagging import parse_iso_utc

IST = timezone(timedelta(hours=5, minutes=30))


def parse_rupees_to_paise(raw: Optional[str]) -> Optional[int]:
    if not raw or not isinstance(raw, str):
        return None
    cleaned = raw.replace(",", "").replace("₹", "").replace("INR", "").strip()
    if not cleaned:
        return None
    try:
        dec = Decimal(cleaned)
        if dec <= 0:
            return None
        return int((dec * 100).quantize(Decimal("1")))
    except (InvalidOperation, ValueError):
        return None


def _get_effective_case_fields(conn: sqlite3.Connection, case_row: Dict[str, Any]) -> Dict[str, str]:
    """Combine merchant-reviewed fields over extracted fields, falling back to case columns."""
    out: Dict[str, str] = {}
    notice_doc_id = case_row.get("notice_document_id")
    if notice_doc_id:
        ext = conn.execute(
            """
            SELECT fields_json, reviewed_fields_json, reviewed
            FROM extractions
            WHERE document_id = ?
            ORDER BY updated_at DESC
            LIMIT 1
            """,
            (notice_doc_id,),
        ).fetchone()
        if ext:
            raw_fields = json.loads(ext["fields_json"] or "{}")
            rev_fields = json.loads(ext["reviewed_fields_json"] or "{}")
            for k, v in raw_fields.items():
                if isinstance(v, dict):
                    out[k] = str(v.get("value", "") or "").strip()
            for k, v in rev_fields.items():
                if v is not None and str(v).strip() != "":
                    out[k] = str(v).strip()
    # Case column overrides if populated
    if case_row.get("disputed_amount_paise"):
        out.setdefault("amount", f"{int(case_row['disputed_amount_paise']) / 100:.2f}")
    if case_row.get("hold_date"):
        out["hold_date"] = str(case_row["hold_date"])
    if case_row.get("notice_date"):
        out["notice_date"] = str(case_row["notice_date"])
    if case_row.get("notice_reference"):
        out["notice_reference"] = str(case_row["notice_reference"])
    if case_row.get("holding_entity"):
        out["issuing_entity"] = str(case_row["holding_entity"])
    return out


def find_match_candidates(
    conn: sqlite3.Connection,
    case_row: Dict[str, Any],
) -> List[Dict[str, Any]]:
    """
    Deterministic matching order:
      1. Exact UPI reference
      2. Exact transaction ID / reference
      3. Same amount within a 24-hour window (possible match — never auto-confirmed!)
    Excludes merchant-rejected payments unless queried separately.
    """
    merchant_id = case_row["merchant_id"]
    rejected = set(json.loads(case_row.get("rejected_payment_ids_json") or "[]"))
    fields = _get_effective_case_fields(conn, case_row)

    notice_upi = fields.get("upi_ref", "").strip().upper()
    notice_amount_paise = (
        int(case_row["disputed_amount_paise"])
        if case_row.get("disputed_amount_paise")
        else parse_rupees_to_paise(fields.get("amount"))
    )
    anchor_date_str = (
        case_row.get("hold_date")
        or fields.get("hold_date")
        or case_row.get("notice_date")
        or fields.get("notice_date")
    )

    payments = conn.execute(
        """
        SELECT id, upi_ref, amount_paise, paid_at, payer_hint_masked, payment_status, flagged
        FROM payments
        WHERE merchant_id = ?
        ORDER BY paid_at DESC
        """,
        (merchant_id,),
    ).fetchall()

    candidates: List[Dict[str, Any]] = []
    seen_ids = set()

    # Tier 1: Exact UPI reference
    if notice_upi:
        for p in payments:
            if p["id"] in rejected:
                continue
            if p["upi_ref"].strip().upper() == notice_upi:
                candidates.append(
                    {
                        "payment": dict(p),
                        "match_type": "EXACT_UPI_REF",
                        "match_rank": 1,
                        "explanation": f"Exact UPI reference match ({notice_upi}). Merchant confirmation still required.",
                        "is_currently_linked": case_row.get("payment_id") == p["id"],
                    }
                )
                seen_ids.add(p["id"])

    # Tier 2: Exact transaction ID match (if merchant put txn ID inside notice upi_ref field)
    if notice_upi:
        for p in payments:
            if p["id"] in rejected or p["id"] in seen_ids:
                continue
            if p["id"].strip().upper() == notice_upi:
                candidates.append(
                    {
                        "payment": dict(p),
                        "match_type": "EXACT_TXN_REF",
                        "match_rank": 2,
                        "explanation": f"Exact transaction ID match ({p['id']}). Merchant confirmation still required.",
                        "is_currently_linked": case_row.get("payment_id") == p["id"],
                    }
                )
                seen_ids.add(p["id"])

    # Tier 3: Same amount within 24-hour window (possible match — never auto-confirmed!)
    if notice_amount_paise is not None:
        anchor_dt: Optional[datetime] = None
        if anchor_date_str and len(anchor_date_str.strip()) >= 10:
            try:
                y, m, d = (int(x) for x in anchor_date_str.strip()[:10].split("-"))
                # Cover full calendar day in IST ± 24h margin around midnight-to-midnight
                anchor_dt = datetime(y, m, d, 12, 0, tzinfo=IST).astimezone(timezone.utc)
            except ValueError:
                anchor_dt = None

        for p in payments:
            if p["id"] in rejected or p["id"] in seen_ids:
                continue
            if int(p["amount_paise"]) != notice_amount_paise:
                continue
            if anchor_dt is not None:
                p_dt = parse_iso_utc(p["paid_at"])
                diff_hours = abs((p_dt - anchor_dt).total_seconds()) / 3600.0
                # Allow 24h from hold/notice date day boundary (36h around noon covers full +/- 24h day window)
                if diff_hours > 36.0:
                    continue
                window_note = f"Same amount (INR {notice_amount_paise / 100:,.2f}) within 24 hours of {anchor_date_str[:10]}."
            else:
                window_note = f"Same amount (INR {notice_amount_paise / 100:,.2f}); notice date unavailable to narrow window."
            candidates.append(
                {
                    "payment": dict(p),
                    "match_type": "POSSIBLE_AMOUNT_24H",
                    "match_rank": 3,
                    "explanation": f"{window_note} Possible match only — please verify manually.",
                    "is_currently_linked": case_row.get("payment_id") == p["id"],
                }
            )
            seen_ids.add(p["id"])

    return candidates


def detect_mismatches(
    conn: sqlite3.Connection,
    case_row: Dict[str, Any],
    merchant_name: str,
) -> List[Dict[str, str]]:
    """
    Detect discrepancies across notice fields, linked payment, and merchant record.
    Every mismatch reports `expected_value`, `found_value`, `expected_source`, `found_source`.
    """
    mismatches: List[Dict[str, str]] = []
    fields = _get_effective_case_fields(conn, case_row)

    notice_upi = fields.get("upi_ref", "").strip()
    notice_merchant = fields.get("merchant_name", "").strip()
    notice_amt_paise = (
        int(case_row["disputed_amount_paise"])
        if case_row.get("disputed_amount_paise")
        else parse_rupees_to_paise(fields.get("amount"))
    )
    notice_hold_date = (case_row.get("hold_date") or fields.get("hold_date") or "").strip()[:10]
    payment_id = case_row.get("payment_id")

    if not notice_upi:
        mismatches.append(
            {
                "kind": "MISSING_REFERENCE",
                "title": "Missing transaction reference in notice",
                "expected_value": "UPI / transaction reference number",
                "found_value": "Not specified",
                "expected_source": "Payment record requirement",
                "found_source": "Notice document / reviewed fields",
            }
        )

    if notice_merchant and notice_merchant.lower() != merchant_name.lower():
        mismatches.append(
            {
                "kind": "DIFFERENT_BUSINESS_NAME",
                "title": "Business name does not match merchant profile",
                "expected_value": merchant_name,
                "found_value": notice_merchant,
                "expected_source": "Merchant profile",
                "found_source": "Notice document / reviewed fields",
            }
        )

    if not payment_id:
        mismatches.append(
            {
                "kind": "UNLINKED_DOCUMENT",
                "title": "Case is not yet linked to a confirmed payment",
                "expected_value": "Merchant-confirmed payment record",
                "found_value": "No payment confirmed",
                "expected_source": "Case matching workflow",
                "found_source": "Case record",
            }
        )
        return mismatches

    payment = conn.execute("SELECT * FROM payments WHERE id = ?", (payment_id,)).fetchone()
    if payment is None:
        mismatches.append(
            {
                "kind": "UNLINKED_DOCUMENT",
                "title": "Linked payment record could not be found",
                "expected_value": payment_id,
                "found_value": "Missing from payments table",
                "expected_source": "Case record",
                "found_source": "Payments database",
            }
        )
        return mismatches

    if notice_amt_paise is not None and int(payment["amount_paise"]) != notice_amt_paise:
        mismatches.append(
            {
                "kind": "DIFFERENT_AMOUNT",
                "title": "Disputed notice amount differs from linked payment",
                "expected_value": f"INR {int(payment['amount_paise']) / 100:,.2f}",
                "found_value": f"INR {notice_amt_paise / 100:,.2f}",
                "expected_source": f"Payment {payment['upi_ref']}",
                "found_source": "Notice document / reviewed fields",
            }
        )

    if notice_upi and notice_upi.upper() != payment["upi_ref"].upper():
        mismatches.append(
            {
                "kind": "DIFFERENT_REFERENCE",
                "title": "Notice UPI reference differs from linked payment",
                "expected_value": payment["upi_ref"],
                "found_value": notice_upi,
                "expected_source": f"Payment {payment['id']}",
                "found_source": "Notice document / reviewed fields",
            }
        )

    # Check if invoice/hold date is more than 3 days away from payment date (note: holds commonly trail payment by 0-2 days)
    if notice_hold_date and len(notice_hold_date) == 10:
        try:
            hold_d = datetime.fromisoformat(notice_hold_date).date()
            pay_d = parse_iso_utc(payment["paid_at"]).astimezone(IST).date()
            if hold_d < pay_d:
                mismatches.append(
                    {
                        "kind": "DIFFERENT_DATE",
                        "title": "Hold date appears earlier than the payment date",
                        "expected_value": f"On or after {pay_d.isoformat()}",
                        "found_value": hold_d.isoformat(),
                        "expected_source": f"Payment {payment['upi_ref']} timestamp",
                        "found_source": "Notice document / reviewed fields",
                    }
                )
        except ValueError:
            pass

    # Check any unlinked documents attached to this payment vs notice fields (e.g., invoice amount/ref)
    docs = conn.execute(
        "SELECT id, original_name, kind FROM documents WHERE payment_id = ? AND kind != 'notice'",
        (payment_id,),
    ).fetchall()
    if docs:
        doc_ids = [d["id"] for d in docs]
        placeholders = ",".join("?" for _ in doc_ids)
        exts = conn.execute(
            f"SELECT document_id, fields_json, reviewed_fields_json FROM extractions WHERE document_id IN ({placeholders})",
            doc_ids,
        ).fetchall()
        name_map = {d["id"]: d["original_name"] for d in docs}
        for ex in exts:
            ef = json.loads(ex["fields_json"] or "{}")
            rf = json.loads(ex["reviewed_fields_json"] or "{}")
            doc_amt_raw = str(rf.get("amount") or (ef.get("amount") or {}).get("value") or "")
            doc_amt_paise = parse_rupees_to_paise(doc_amt_raw)
            if doc_amt_paise and doc_amt_paise != int(payment["amount_paise"]):
                mismatches.append(
                    {
                        "kind": "DIFFERENT_AMOUNT",
                        "title": "Supporting document amount differs from linked payment",
                        "expected_value": f"INR {int(payment['amount_paise']) / 100:,.2f}",
                        "found_value": f"INR {doc_amt_paise / 100:,.2f}",
                        "expected_source": f"Payment {payment['upi_ref']}",
                        "found_source": f"Document {name_map.get(ex['document_id'], ex['document_id'])}",
                    }
                )

    return mismatches
