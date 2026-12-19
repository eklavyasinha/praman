from __future__ import annotations

import json
import sqlite3
from typing import Any, Dict, List, Optional

from app.services.timeline import calculate_case_timeline


def compute_payment_evidence_checklist(
    conn: sqlite3.Connection,
    payment_id: str,
    case_row: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """
    Build the 6-item evidence checklist using real persisted records.
    Returns count expressed strictly as "X of 6 items present" (never a legal validity score!).
    """
    notes = conn.execute(
        "SELECT id, text, chips_json FROM notes WHERE payment_id = ?",
        (payment_id,),
    ).fetchall()
    docs = conn.execute(
        "SELECT id, kind, original_name, case_id FROM documents WHERE payment_id = ?",
        (payment_id,),
    ).fetchall()

    case_docs = []
    if case_row:
        case_docs = conn.execute(
            "SELECT id, kind, original_name FROM documents WHERE case_id = ?",
            (case_row["id"],),
        ).fetchall()

    all_docs = list(docs) + [d for d in case_docs if d["id"] not in {x["id"] for x in docs}]

    has_invoice = any(d["kind"] in {"invoice", "bill", "receipt"} for d in all_docs)
    has_notice = any(d["kind"] == "notice" for d in all_docs) or bool(case_row and case_row.get("notice_document_id"))
    has_delivery_doc = any(d["kind"] in {"delivery", "pickup", "handover"} for d in all_docs)
    has_note = len(notes) > 0
    has_item_desc = any(
        bool((n["text"] or "").strip()) or len(json.loads(n["chips_json"] or "[]")) > 0
        for n in notes
    ) or has_invoice

    overrides = json.loads((case_row or {}).get("checklist_overrides_json") or "{}")
    delivery_applicable = bool((case_row or {}).get("delivery_applicable", 1))

    items: List[Dict[str, Any]] = [
        {
            "key": "payment_record",
            "label": "Payment record",
            "present": True,
            "applicable": True,
            "reviewed": bool(overrides.get("payment_record", False)),
            "detail": "Recorded UPI transaction in local ledger.",
        },
        {
            "key": "bill_invoice",
            "label": "Bill or invoice",
            "present": has_invoice,
            "applicable": True,
            "reviewed": bool(overrides.get("bill_invoice", False)),
            "detail": "Attach a sales bill, retail invoice, or receipt PDF/image."
            if not has_invoice
            else "Supporting bill or invoice attached.",
        },
        {
            "key": "item_description",
            "label": "Item or service description",
            "present": has_item_desc,
            "applicable": True,
            "reviewed": bool(overrides.get("item_description", False)),
            "detail": "Add a note chip/description or attach an itemized bill."
            if not has_item_desc
            else "Item or service details recorded.",
        },
        {
            "key": "merchant_note",
            "label": "Merchant note",
            "present": has_note,
            "applicable": True,
            "reviewed": bool(overrides.get("merchant_note", False)),
            "detail": "Add a brief note describing the counter sale or service."
            if not has_note
            else f"{len(notes)} merchant note(s) recorded.",
        },
        {
            "key": "notice_copy",
            "label": "Notice copy",
            "present": has_notice,
            "applicable": True,
            "reviewed": bool(overrides.get("notice_copy", False)),
            "detail": "Attach the bank or authority notice if one was received."
            if not has_notice
            else "Notice document copy on file.",
        },
        {
            "key": "delivery_record",
            "label": "Delivery or pickup record",
            "present": has_delivery_doc if delivery_applicable else False,
            "applicable": delivery_applicable,
            "reviewed": bool(overrides.get("delivery_record", False)),
            "detail": (
                "Marked not applicable for this transaction."
                if not delivery_applicable
                else (
                    "Handover, courier, or pickup document attached."
                    if has_delivery_doc
                    else "Upload delivery slip or pickup acknowledgement when applicable."
                )
            ),
        },
    ]

    applicable_items = [i for i in items if i["applicable"]]
    present_count = sum(1 for i in applicable_items if i["present"])
    total_count = len(applicable_items)

    return {
        "items": items,
        "present_count": present_count,
        "total_count": total_count,
        "summary_label": f"{present_count} of {total_count} items present",
        "disclaimer": (
            "This checklist tracks documentation completeness only. "
            "It is not a legal validity score and does not guarantee acceptance by any bank or authority."
        ),
    }


def compute_case_evidence_checklist(
    conn: sqlite3.Connection,
    case_row: Dict[str, Any],
) -> Dict[str, Any]:
    payment_id = case_row.get("payment_id")
    if payment_id:
        return compute_payment_evidence_checklist(conn, payment_id, case_row=case_row)

    # Unlinked case — compute from case-attached documents alone
    case_docs = conn.execute(
        "SELECT id, kind FROM documents WHERE case_id = ?",
        (case_row["id"],),
    ).fetchall()
    has_invoice = any(d["kind"] in {"invoice", "bill", "receipt"} for d in case_docs)
    has_notice = bool(case_row.get("notice_document_id")) or any(d["kind"] == "notice" for d in case_docs)
    has_delivery = any(d["kind"] in {"delivery", "pickup", "handover"} for d in case_docs)
    delivery_applicable = bool(case_row.get("delivery_applicable", 1))
    overrides = json.loads(case_row.get("checklist_overrides_json") or "{}")

    items = [
        {
            "key": "payment_record",
            "label": "Payment record",
            "present": False,
            "applicable": True,
            "reviewed": bool(overrides.get("payment_record", False)),
            "detail": "Confirm a matching payment to include the transaction record.",
        },
        {
            "key": "bill_invoice",
            "label": "Bill or invoice",
            "present": has_invoice,
            "applicable": True,
            "reviewed": bool(overrides.get("bill_invoice", False)),
            "detail": "Attach a bill or invoice." if not has_invoice else "Bill/invoice attached.",
        },
        {
            "key": "item_description",
            "label": "Item or service description",
            "present": has_invoice,
            "applicable": True,
            "reviewed": bool(overrides.get("item_description", False)),
            "detail": "Link a payment with a note or attach an itemized bill.",
        },
        {
            "key": "merchant_note",
            "label": "Merchant note",
            "present": False,
            "applicable": True,
            "reviewed": bool(overrides.get("merchant_note", False)),
            "detail": "Link a payment to pull merchant notes.",
        },
        {
            "key": "notice_copy",
            "label": "Notice copy",
            "present": has_notice,
            "applicable": True,
            "reviewed": bool(overrides.get("notice_copy", False)),
            "detail": "Notice document on file." if has_notice else "Upload the hold notice.",
        },
        {
            "key": "delivery_record",
            "label": "Delivery or pickup record",
            "present": has_delivery if delivery_applicable else False,
            "applicable": delivery_applicable,
            "reviewed": bool(overrides.get("delivery_record", False)),
            "detail": (
                "Marked not applicable."
                if not delivery_applicable
                else ("Delivery record attached." if has_delivery else "Attach when applicable.")
            ),
        },
    ]
    applicable_items = [i for i in items if i["applicable"]]
    present_count = sum(1 for i in applicable_items if i["present"])
    total_count = len(applicable_items)
    return {
        "items": items,
        "present_count": present_count,
        "total_count": total_count,
        "summary_label": f"{present_count} of {total_count} items present",
        "disclaimer": (
            "This checklist tracks documentation completeness only. "
            "It is not a legal validity score and does not guarantee acceptance by any bank or authority."
        ),
    }


def build_needs_attention(conn: sqlite3.Connection, merchant_id: str) -> Dict[str, Any]:
    """
    Aggregate actionable merchant record-keeping items without N+1 queries.
    """
    # 1. Flagged payments that have NO notes yet
    flagged_without_notes = conn.execute(
        """
        SELECT p.id, p.upi_ref, p.amount_paise, p.paid_at, p.flag_reasons_json
        FROM payments p
        LEFT JOIN notes n ON n.payment_id = p.id
        WHERE p.merchant_id = ? AND p.flagged = 1 AND n.id IS NULL
        ORDER BY p.paid_at DESC
        LIMIT 25
        """,
        (merchant_id,),
    ).fetchall()

    # 2. All open cases with batched extractions
    cases = conn.execute(
        """
        SELECT * FROM cases
        WHERE merchant_id = ? AND status != 'ARCHIVED'
        ORDER BY updated_at DESC
        """,
        (merchant_id,),
    ).fetchall()

    notice_doc_ids = [c["notice_document_id"] for c in cases if c["notice_document_id"]]
    extraction_by_doc: Dict[str, Dict[str, Any]] = {}
    if notice_doc_ids:
        ph = ",".join("?" for _ in notice_doc_ids)
        ext_rows = conn.execute(
            f"SELECT document_id, reviewed FROM extractions WHERE document_id IN ({ph}) ORDER BY updated_at DESC",
            notice_doc_ids,
        ).fetchall()
        for r in ext_rows:
            extraction_by_doc.setdefault(r["document_id"], dict(r))

    items: List[Dict[str, Any]] = []

    for c in cases:
        cd = dict(c)
        cid = cd["id"]
        if not cd["classification_confirmed"]:
            items.append(
                {
                    "id": f"attn_cls_{cid}",
                    "priority": "HIGH",
                    "category": "CLASSIFICATION",
                    "title": f"Confirm notice classification ({cid})",
                    "detail": "Review the suggested process route before relying on timeline guidance.",
                    "target_url": f"/cases/{cid}",
                    "action_label": "Review case",
                }
            )
        ext = extraction_by_doc.get(cd.get("notice_document_id") or "")
        if ext and not ext["reviewed"]:
            items.append(
                {
                    "id": f"attn_ext_{cid}",
                    "priority": "HIGH",
                    "category": "EXTRACTION_REVIEW",
                    "title": f"Review extracted notice fields ({cid})",
                    "detail": "Confirm or correct document fields before matching and report generation.",
                    "target_url": f"/cases/{cid}",
                    "action_label": "Review fields",
                }
            )
        if not cd["payment_id"]:
            items.append(
                {
                    "id": f"attn_match_{cid}",
                    "priority": "HIGH",
                    "category": "MATCH_PENDING",
                    "title": f"Match notice to a payment ({cid})",
                    "detail": "Confirm or reject candidate payments; possible matches are never auto-confirmed.",
                    "target_url": f"/cases/{cid}",
                    "action_label": "Match payment",
                }
            )

        checklist = compute_case_evidence_checklist(conn, cd)
        missing = [i["label"] for i in checklist["items"] if i["applicable"] and not i["present"]]
        if missing:
            items.append(
                {
                    "id": f"attn_ev_{cid}",
                    "priority": "MEDIUM",
                    "category": "MISSING_EVIDENCE",
                    "title": f"Missing evidence for {cid} ({checklist['summary_label']})",
                    "detail": "Missing: " + ", ".join(missing),
                    "target_url": f"/cases/{cid}",
                    "action_label": "Open checklist",
                }
            )

        timeline = calculate_case_timeline(cd)
        for m in timeline["milestones"]:
            if m["status"] in {"PASSED", "TODAY", "APPROACHING"} and not m["done_at"]:
                items.append(
                    {
                        "id": f"attn_tl_{cid}_{m['event_type']}",
                        "priority": "HIGH" if m["status"] in {"PASSED", "TODAY"} else "MEDIUM",
                        "category": "TIMELINE",
                        "title": f"{m['label']} ({cid})",
                        "detail": f"Status: {m['status']} — Target date: {m['due_at']}. Confirm with your bank.",
                        "target_url": f"/cases/{cid}",
                        "action_label": "View timeline",
                    }
                )

    for p in flagged_without_notes:
        reasons = json.loads(p["flag_reasons_json"] or "[]")
        first_reason = reasons[0]["code"] if reasons else "WORTH_A_NOTE"
        paise = int(p["amount_paise"])
        amt_str = f"₹{paise // 100:,}" if paise % 100 == 0 else f"₹{paise / 100:,.2f}"
        items.append(
            {
                "id": f"attn_pay_{p['id']}",
                "priority": "NORMAL",
                "category": "QUICK_NOTE",
                "title": f"Worth a quick note — {amt_str}",
                "detail": f"{p['upi_ref']} — {first_reason.replace('_', ' ').title()}",
                "target_url": f"/payments/{p['id']}",
                "action_label": "Add note",
            }
        )

    counts = {
        "total": len(items),
        "high": sum(1 for i in items if i["priority"] == "HIGH"),
        "medium": sum(1 for i in items if i["priority"] == "MEDIUM"),
        "normal": sum(1 for i in items if i["priority"] == "NORMAL"),
    }
    return {"items": items, "counts": counts}
