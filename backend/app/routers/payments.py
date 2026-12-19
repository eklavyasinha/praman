from __future__ import annotations

import json
import random
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.config import Settings, get_settings
from app.db import db_session, utc_now_iso
from app.schemas import NoteCreateRequest, NoteUpdateRequest, PaymentFlagRequest, SimulatePaymentRequest
from app.services.audit import log_audit
from app.services.evidence import compute_payment_evidence_checklist
from app.services.flagging import parse_iso_utc, recompute_single_payment_flag
from app.services.seed import DEMO_MERCHANT_ID

router = APIRouter(prefix="/api", tags=["payments"])

IST = timezone(timedelta(hours=5, minutes=30))


def _format_payment_row(row: Dict[str, Any]) -> Dict[str, Any]:
    out = dict(row)
    out["flagged"] = bool(out.get("flagged", 0))
    out["manual_flag"] = bool(out.get("manual_flag", 0))
    out["flag_reasons"] = json.loads(out.pop("flag_reasons_json", "[]") or "[]")
    out["amount_inr"] = round(int(out["amount_paise"]) / 100.0, 2)
    return out


def _format_note_row(row: Dict[str, Any]) -> Dict[str, Any]:
    out = dict(row)
    out["chips"] = json.loads(out.pop("chips_json", "[]") or "[]")
    out["is_late"] = bool(out.get("is_late", 0))
    return out


@router.get("/payments")
def list_payments(
    search: Optional[str] = Query(default=None, max_length=80),
    flagged: Optional[str] = Query(default="all", pattern="^(all|flagged|unflagged)$"),
    date_from: Optional[str] = Query(default=None, max_length=10),
    date_to: Optional[str] = Query(default=None, max_length=10),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=50),
    settings: Settings = Depends(get_settings),
):
    capped_size = min(page_size, settings.max_page_size)
    offset = (page - 1) * capped_size

    where = ["p.merchant_id = ?"]
    params: List[Any] = [DEMO_MERCHANT_ID]

    if flagged == "flagged":
        where.append("p.flagged = 1")
    elif flagged == "unflagged":
        where.append("p.flagged = 0")

    if date_from:
        where.append("substr(p.paid_at, 1, 10) >= ?")
        params.append(date_from)
    if date_to:
        where.append("substr(p.paid_at, 1, 10) <= ?")
        params.append(date_to)

    if search and search.strip():
        q = search.strip()
        clean_num = q.replace(",", "").replace("₹", "").strip()
        # Match UPI ref, payment ID, masked payer, or numeric amount
        sub = ["p.upi_ref LIKE ?", "p.id LIKE ?", "p.payer_hint_masked LIKE ?"]
        sub_params: List[Any] = [f"%{q}%", f"%{q}%", f"%{q}%"]
        try:
            rupees = float(clean_num)
            if rupees > 0:
                sub.append("p.amount_paise = ?")
                sub_params.append(int(round(rupees * 100)))
        except ValueError:
            pass
        where.append("(" + " OR ".join(sub) + ")")
        params.extend(sub_params)

    where_sql = " AND ".join(where)

    with db_session(settings.db_path) as conn:
        total = conn.execute(
            f"SELECT COUNT(*) AS cnt FROM payments p WHERE {where_sql}",
            params,
        ).fetchone()["cnt"]

        rows = conn.execute(
            f"""
            SELECT p.id, p.merchant_id, p.upi_ref, p.amount_paise, p.paid_at,
                   p.payer_hint_masked, p.payment_status, p.flagged, p.manual_flag,
                   p.flag_reasons_json, p.source, p.created_at,
                   COUNT(DISTINCT n.id) AS note_count,
                   COUNT(DISTINCT d.id) AS doc_count,
                   COUNT(DISTINCT c.id) AS case_count
            FROM payments p
            LEFT JOIN notes n ON n.payment_id = p.id
            LEFT JOIN documents d ON d.payment_id = p.id
            LEFT JOIN cases c ON c.payment_id = p.id
            WHERE {where_sql}
            GROUP BY p.id
            ORDER BY p.paid_at DESC, p.id DESC
            LIMIT ? OFFSET ?
            """,
            params + [capped_size, offset],
        ).fetchall()

        # Batch-load latest note preview without N+1 queries
        items = [_format_payment_row(dict(r)) for r in rows]
        if items:
            pids = [it["id"] for it in items]
            ph = ",".join("?" for _ in pids)
            note_rows = conn.execute(
                f"""
                SELECT id, payment_id, text, chips_json, is_late, created_at
                FROM notes
                WHERE payment_id IN ({ph})
                ORDER BY created_at DESC
                """,
                pids,
            ).fetchall()
            latest_note_by_pid: Dict[str, Dict[str, Any]] = {}
            for nr in note_rows:
                pid = nr["payment_id"]
                if pid not in latest_note_by_pid:
                    latest_note_by_pid[pid] = _format_note_row(dict(nr))
            for it in items:
                it["latest_note"] = latest_note_by_pid.get(it["id"])

    total_pages = max(1, (total + capped_size - 1) // capped_size)
    return {
        "items": items,
        "page": page,
        "page_size": capped_size,
        "total": int(total),
        "total_pages": total_pages,
    }


@router.post("/payments/simulate", status_code=status.HTTP_201_CREATED)
def simulate_incoming_payment(
    payload: SimulatePaymentRequest,
    settings: Settings = Depends(get_settings),
):
    """Create ONE fictional simulated incoming UPI payment for live demo purposes."""
    rng = random.SystemRandom()
    amount_paise = payload.amount_paise or rng.choice([29900, 79900, 149900, 299900, 2249900, 2899900])
    now_iso = utc_now_iso()
    date_tag = datetime.now(IST).strftime("%Y%m%d")
    upi_ref = f"UPISIM{date_tag}{rng.randint(100000, 999999)}"
    payment_id = f"pay_sim_{uuid.uuid4().hex[:10]}"
    payer_hint = rng.choice(["de•••••@okaxis", "si•••••@ybl", "ne•••••@oksbi", "ar•••••@okicici"])

    with db_session(settings.db_path) as conn:
        conn.execute(
            """
            INSERT INTO payments (
                id, merchant_id, upi_ref, amount_paise, paid_at,
                payer_hint_masked, payment_status, flagged, manual_flag,
                flag_reasons_json, source, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, 'COMPLETED', 0, 0, '[]', 'simulated_demo_event', ?)
            """,
            (payment_id, DEMO_MERCHANT_ID, upi_ref, amount_paise, now_iso, payer_hint, now_iso),
        )
        flag_result = recompute_single_payment_flag(conn, DEMO_MERCHANT_ID, payment_id)
        log_audit(
            conn,
            "payment",
            payment_id,
            "simulated_payment_created",
            {
                "upi_ref": upi_ref,
                "amount_paise": amount_paise,
                "flagged": flag_result["flagged"],
                "simulated": True,
            },
        )
        row = conn.execute("SELECT * FROM payments WHERE id = ?", (payment_id,)).fetchone()

    item = _format_payment_row(dict(row))
    item["simulated_notice"] = "Simulated demo event — not a real UPI payment."
    return item


@router.get("/payments/{payment_id}")
def get_payment_detail(payment_id: str, settings: Settings = Depends(get_settings)):
    with db_session(settings.db_path) as conn:
        row = conn.execute(
            "SELECT * FROM payments WHERE id = ? AND merchant_id = ?",
            (payment_id, DEMO_MERCHANT_ID),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Payment not found.")

        notes = [
            _format_note_row(dict(r))
            for r in conn.execute(
                "SELECT * FROM notes WHERE payment_id = ? ORDER BY created_at DESC",
                (payment_id,),
            ).fetchall()
        ]
        docs = [
            {
                "id": d["id"],
                "payment_id": d["payment_id"],
                "case_id": d["case_id"],
                "kind": d["kind"],
                "original_name": d["original_name"],
                "mime": d["mime"],
                "size": d["size"],
                "sha256": d["sha256"],
                "is_sample": bool(d["is_sample"]),
                "uploaded_at": d["uploaded_at"],
            }
            for d in conn.execute(
                """
                SELECT id, payment_id, case_id, kind, original_name, mime, size, sha256, is_sample, uploaded_at
                FROM documents
                WHERE payment_id = ?
                ORDER BY uploaded_at DESC
                """,
                (payment_id,),
            ).fetchall()
        ]
        cases = [
            dict(r)
            for r in conn.execute(
                """
                SELECT id, route, status, holding_entity, notice_reference,
                       disputed_amount_paise, match_status, updated_at
                FROM cases
                WHERE payment_id = ? AND merchant_id = ?
                ORDER BY updated_at DESC
                """,
                (payment_id, DEMO_MERCHANT_ID),
            ).fetchall()
        ]
        primary_case = cases[0] if cases else None
        full_case_row = None
        if primary_case:
            full_case_row = dict(
                conn.execute("SELECT * FROM cases WHERE id = ?", (primary_case["id"],)).fetchone()
            )
        checklist = compute_payment_evidence_checklist(conn, payment_id, case_row=full_case_row)
        audit_rows = [
            {
                "id": a["id"],
                "entity_type": a["entity_type"],
                "entity_id": a["entity_id"],
                "action": a["action"],
                "details": json.loads(a["details_json"] or "{}"),
                "created_at": a["created_at"],
            }
            for a in conn.execute(
                """
                SELECT id, entity_type, entity_id, action, details_json, created_at
                FROM audit_log
                WHERE entity_type = 'payment' AND entity_id = ?
                ORDER BY created_at DESC
                LIMIT 30
                """,
                (payment_id,),
            ).fetchall()
        ]

    return {
        "payment": _format_payment_row(dict(row)),
        "notes": notes,
        "documents": docs,
        "related_cases": cases,
        "checklist": checklist,
        "activity": audit_rows,
    }


@router.post("/payments/{payment_id}/flag")
def toggle_payment_manual_flag(
    payment_id: str,
    payload: PaymentFlagRequest,
    settings: Settings = Depends(get_settings),
):
    with db_session(settings.db_path) as conn:
        row = conn.execute(
            "SELECT id FROM payments WHERE id = ? AND merchant_id = ?",
            (payment_id, DEMO_MERCHANT_ID),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Payment not found.")
        conn.execute(
            "UPDATE payments SET manual_flag = ? WHERE id = ?",
            (1 if payload.manual_flag else 0, payment_id),
        )
        recompute_single_payment_flag(conn, DEMO_MERCHANT_ID, payment_id)
        log_audit(
            conn,
            "payment",
            payment_id,
            "manual_flag_updated",
            {"manual_flag": payload.manual_flag},
        )
        updated = conn.execute("SELECT * FROM payments WHERE id = ?", (payment_id,)).fetchone()
    return _format_payment_row(dict(updated))


@router.post("/payments/{payment_id}/notes", status_code=status.HTTP_201_CREATED)
def create_payment_note(
    payment_id: str,
    payload: NoteCreateRequest,
    settings: Settings = Depends(get_settings),
):
    clean_chips = [c.strip()[:32] for c in payload.chips if c.strip()]
    if not payload.text and not clean_chips:
        raise HTTPException(
            status_code=422,
            detail="Add at least one category chip or a short note (up to 140 characters).",
        )

    now_iso = utc_now_iso()
    note_id = f"note_{uuid.uuid4().hex[:10]}"

    with db_session(settings.db_path) as conn:
        payment = conn.execute(
            "SELECT id, paid_at FROM payments WHERE id = ? AND merchant_id = ?",
            (payment_id, DEMO_MERCHANT_ID),
        ).fetchone()
        if payment is None:
            raise HTTPException(status_code=404, detail="Payment not found.")

        # Server-derived late-note check (>24 hours after payment timestamp; never backdated)
        paid_dt = parse_iso_utc(payment["paid_at"])
        now_dt = parse_iso_utc(now_iso)
        is_late = (now_dt - paid_dt) > timedelta(hours=settings.late_note_hours)

        conn.execute(
            """
            INSERT INTO notes (id, payment_id, text, chips_json, is_late, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (note_id, payment_id, payload.text, json.dumps(clean_chips, ensure_ascii=False), 1 if is_late else 0, now_iso),
        )
        log_audit(
            conn,
            "payment",
            payment_id,
            "note_added",
            {"note_id": note_id, "chips": clean_chips, "is_late": is_late},
        )
        created = conn.execute("SELECT * FROM notes WHERE id = ?", (note_id,)).fetchone()
    return _format_note_row(dict(created))


@router.put("/notes/{note_id}")
def update_note(
    note_id: str,
    payload: NoteUpdateRequest,
    settings: Settings = Depends(get_settings),
):
    with db_session(settings.db_path) as conn:
        row = conn.execute(
            """
            SELECT n.* FROM notes n
            JOIN payments p ON p.id = n.payment_id
            WHERE n.id = ? AND p.merchant_id = ?
            """,
            (note_id, DEMO_MERCHANT_ID),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Note not found.")
        new_text = payload.text.strip() if payload.text is not None else row["text"]
        new_chips = (
            [c.strip()[:32] for c in payload.chips if c.strip()]
            if payload.chips is not None
            else json.loads(row["chips_json"] or "[]")
        )
        if not new_text and not new_chips:
            raise HTTPException(status_code=422, detail="Note cannot be completely empty.")
        conn.execute(
            "UPDATE notes SET text = ?, chips_json = ? WHERE id = ?",
            (new_text, json.dumps(new_chips, ensure_ascii=False), note_id),
        )
        log_audit(
            conn,
            "payment",
            row["payment_id"],
            "note_updated",
            {"note_id": note_id, "chips": new_chips},
        )
        updated = conn.execute("SELECT * FROM notes WHERE id = ?", (note_id,)).fetchone()
    return _format_note_row(dict(updated))


@router.delete("/notes/{note_id}")
def delete_note(note_id: str, settings: Settings = Depends(get_settings)):
    with db_session(settings.db_path) as conn:
        row = conn.execute(
            """
            SELECT n.id, n.payment_id FROM notes n
            JOIN payments p ON p.id = n.payment_id
            WHERE n.id = ? AND p.merchant_id = ?
            """,
            (note_id, DEMO_MERCHANT_ID),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Note not found.")
        conn.execute("DELETE FROM notes WHERE id = ?", (note_id,))
        log_audit(conn, "payment", row["payment_id"], "note_deleted", {"note_id": note_id})
    return {"deleted": True, "id": note_id}
