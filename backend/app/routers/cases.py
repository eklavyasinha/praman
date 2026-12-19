from __future__ import annotations

import json
import logging
import uuid
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse

from app.config import Settings, get_settings
from app.db import db_session, utc_now_iso
from app.schemas import (
    AnalyzeCaseRequest,
    CaseUpdateRequest,
    ChecklistToggleRequest,
    ClassifyCaseRequest,
    ExtractionReviewRequest,
    MatchActionRequest,
    SampleIntakeRequest,
)
from app.services.ai_extractor import analyze_document
from app.services.audit import log_audit
from app.services.classifier import classify_notice_text
from app.services.evidence import compute_case_evidence_checklist
from app.services.matching import detect_mismatches, find_match_candidates, parse_rupees_to_paise
from app.services.pdf_generator import generate_evidence_pack_pdf, resolve_safe_report_path
from app.services.sample_docs import find_sample_by_id
from app.services.seed import DEMO_MERCHANT_ID
from app.services.timeline import calculate_case_timeline, sync_case_events
from app.services.uploads import (
    UploadValidationError,
    delete_upload_file_if_unreferenced,
    extract_pdf_text_safely,
    persist_upload_file,
    resolve_safe_upload_path,
    validate_upload_bytes,
)

router = APIRouter(prefix="/api", tags=["cases"])
logger = logging.getLogger("praman.cases")


def _read_ai_consent(conn) -> tuple[bool, Optional[str]]:
    rows = conn.execute(
        "SELECT key, value_json FROM app_settings WHERE key IN ('ai_external_consent', 'ai_consent_provider')"
    ).fetchall()
    data = {r["key"]: json.loads(r["value_json"]) for r in rows}
    return bool(data.get("ai_external_consent", False)), data.get("ai_consent_provider")


def _serialize_case_summary(row, checklist_summary: str = "") -> Dict[str, Any]:
    d = dict(row)
    d["classification_confirmed"] = bool(d["classification_confirmed"])
    d["classification_phrases"] = json.loads(d.pop("classification_phrases_json", "[]") or "[]")
    d["rejected_payment_ids"] = json.loads(d.pop("rejected_payment_ids_json", "[]") or "[]")
    d["checklist_overrides"] = json.loads(d.pop("checklist_overrides_json", "{}") or "{}")
    d["delivery_applicable"] = bool(d.get("delivery_applicable", 1))
    if checklist_summary:
        d["checklist_summary"] = checklist_summary
    return d


def _run_analysis_and_store(
    conn,
    settings: Settings,
    case_id: str,
    doc_row,
    use_external_ai: bool = False,
) -> Dict[str, Any]:
    file_path = resolve_safe_upload_path(doc_row["stored_name"], settings)
    extracted_text = extract_pdf_text_safely(file_path) if doc_row["mime"] == "application/pdf" else ""
    consent_ok, consent_provider = _read_ai_consent(conn)

    provider, is_sample_analysis, fields, warnings = analyze_document(
        settings=settings,
        file_path=file_path,
        mime=doc_row["mime"],
        sha256_hex=doc_row["sha256"],
        extracted_text=extracted_text,
        external_consent_granted=consent_ok,
        consent_provider=consent_provider,
        use_external_ai=use_external_ai,
    )

    now_iso = utc_now_iso()
    ext_id = f"ext_{uuid.uuid4().hex[:10]}"
    conf_summary = {k: v.get("confidence", 0.0) for k, v in fields.items()}

    conn.execute(
        """
        INSERT INTO extractions (
            id, document_id, provider, is_sample_analysis, fields_json,
            confidence_json, reviewed_fields_json, reviewed, warnings_json,
            created_at, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, '{}', 0, ?, ?, ?)
        """,
        (
            ext_id,
            doc_row["id"],
            provider,
            1 if is_sample_analysis else 0,
            json.dumps(fields, ensure_ascii=False),
            json.dumps(conf_summary),
            json.dumps(warnings, ensure_ascii=False),
            now_iso,
            now_iso,
        ),
    )

    # Pre-populate blank case metadata ONLY from extracted sample/AI values — still unconfirmed!
    updates: Dict[str, Any] = {"updated_at": now_iso}
    case_cur = conn.execute("SELECT * FROM cases WHERE id = ?", (case_id,)).fetchone()
    if case_cur:
        if not case_cur["holding_entity"] and fields["issuing_entity"]["value"]:
            updates["holding_entity"] = fields["issuing_entity"]["value"]
        if not case_cur["notice_reference"] and fields["notice_reference"]["value"]:
            updates["notice_reference"] = fields["notice_reference"]["value"]
        if not case_cur["hold_date"] and fields["hold_date"]["value"]:
            updates["hold_date"] = fields["hold_date"]["value"][:10]
        if not case_cur["notice_date"] and fields["notice_date"]["value"]:
            updates["notice_date"] = fields["notice_date"]["value"][:10]
        if not case_cur["disputed_amount_paise"] and fields["amount"]["value"]:
            paise = parse_rupees_to_paise(fields["amount"]["value"])
            if paise:
                updates["disputed_amount_paise"] = paise

    set_clause = ", ".join(f"{k} = ?" for k in updates.keys())
    conn.execute(f"UPDATE cases SET {set_clause} WHERE id = ?", list(updates.values()) + [case_id])
    sync_case_events(conn, case_id)

    log_audit(
        conn,
        "case",
        case_id,
        "document_analyzed",
        {
            "document_id": doc_row["id"],
            "provider": provider,
            "is_sample_analysis": is_sample_analysis,
        },
    )

    return {
        "id": ext_id,
        "document_id": doc_row["id"],
        "provider": provider,
        "is_sample_analysis": is_sample_analysis,
        "fields": fields,
        "reviewed_fields": {},
        "reviewed": False,
        "warnings": warnings,
        "created_at": now_iso,
        "updated_at": now_iso,
    }


def _create_case_from_notice_bytes(
    conn,
    settings: Settings,
    data: bytes,
    original_name: str,
    mime: str,
    ext: str,
    sha256_hex: str,
    is_sample: bool,
) -> str:
    stored_name = persist_upload_file(data, ext, settings)
    case_id = f"case_{uuid.uuid4().hex[:8]}"
    doc_id = f"doc_{uuid.uuid4().hex[:10]}"
    now_iso = utc_now_iso()

    # Classify strictly from extracted PDF text (images return UNKNOWN honestly)
    raw_text = extract_pdf_text_safely(resolve_safe_upload_path(stored_name, settings)) if mime == "application/pdf" else ""
    cls = classify_notice_text(raw_text)

    # Create case first, then document (since documents.case_id references cases.id)
    conn.execute(
        """
        INSERT INTO cases (
            id, merchant_id, route, suggested_route, classification_confirmed,
            classification_confidence, classification_phrases_json, classification_reason,
            notice_document_id, status, created_at, updated_at
        )
        VALUES (?, ?, 'UNKNOWN', ?, 0, ?, ?, ?, NULL, 'INTAKE', ?, ?)
        """,
        (
            case_id,
            DEMO_MERCHANT_ID,
            cls["suggested_route"],
            cls["confidence"],
            json.dumps(cls["matched_phrases"], ensure_ascii=False),
            cls["reason"],
            now_iso,
            now_iso,
        ),
    )
    conn.execute(
        """
        INSERT INTO documents (
            id, payment_id, case_id, kind, original_name, stored_name,
            mime, size, sha256, is_sample, uploaded_at
        )
        VALUES (?, NULL, ?, 'notice', ?, ?, ?, ?, ?, ?, ?)
        """,
        (doc_id, case_id, original_name, stored_name, mime, len(data), sha256_hex, 1 if is_sample else 0, now_iso),
    )
    conn.execute("UPDATE cases SET notice_document_id = ? WHERE id = ?", (doc_id, case_id))
    sync_case_events(conn, case_id)

    log_audit(
        conn,
        "case",
        case_id,
        "notice_intake_created",
        {
            "document_id": doc_id,
            "filename": original_name,
            "is_sample": is_sample,
            "suggested_route": cls["suggested_route"],
            "confidence": cls["confidence"],
        },
    )

    doc_row = conn.execute("SELECT * FROM documents WHERE id = ?", (doc_id,)).fetchone()
    # Immediately run honest local analysis (SHA-256 sample lookup or blank manual form; NEVER sends externally without explicit trigger+consent)
    _run_analysis_and_store(conn, settings, case_id, doc_row, use_external_ai=False)
    return case_id


@router.get("/cases")
def list_cases(settings: Settings = Depends(get_settings)):
    with db_session(settings.db_path) as conn:
        rows = conn.execute(
            """
            SELECT c.*, p.upi_ref AS payment_upi_ref, p.amount_paise AS payment_amount_paise
            FROM cases c
            LEFT JOIN payments p ON p.id = c.payment_id
            WHERE c.merchant_id = ?
            ORDER BY c.updated_at DESC
            """,
            (DEMO_MERCHANT_ID,),
        ).fetchall()
        items = []
        for r in rows:
            checklist = compute_case_evidence_checklist(conn, dict(r))
            items.append(_serialize_case_summary(r, checklist["summary_label"]))
    return {"items": items}


@router.post("/cases/intake/sample", status_code=status.HTTP_201_CREATED)
def intake_sample_notice(
    payload: SampleIntakeRequest,
    settings: Settings = Depends(get_settings),
):
    sample = find_sample_by_id(settings.sample_docs_dir, payload.sample_id)
    if sample is None or sample.get("kind") != "notice":
        raise HTTPException(status_code=404, detail="Sample notice not found.")
    path = (settings.sample_docs_dir / sample["filename"]).resolve()
    if settings.sample_docs_dir.resolve() not in path.parents or not path.exists():
        raise HTTPException(status_code=404, detail="Sample notice file unavailable.")
    data = path.read_bytes()
    with db_session(settings.db_path) as conn:
        case_id = _create_case_from_notice_bytes(
            conn=conn,
            settings=settings,
            data=data,
            original_name=sample["filename"],
            mime=sample["mime"],
            ext=".pdf",
            sha256_hex=sample["sha256"],
            is_sample=True,
        )
    return get_case_detail(case_id, settings)


@router.post("/cases/intake/upload", status_code=status.HTTP_201_CREATED)
async def intake_uploaded_notice(
    file: UploadFile = File(...),
    settings: Settings = Depends(get_settings),
):
    data = await file.read(settings.max_upload_bytes + 1)
    try:
        safe_name, mime, ext, sha256_hex = validate_upload_bytes(
            data=data,
            original_filename=file.filename or "notice",
            declared_mime=file.content_type,
            settings=settings,
        )
    except UploadValidationError as exc:
        code = 413 if "exceeds" in str(exc).lower() else 400
        raise HTTPException(status_code=code, detail=str(exc))

    with db_session(settings.db_path) as conn:
        case_id = _create_case_from_notice_bytes(
            conn=conn,
            settings=settings,
            data=data,
            original_name=safe_name,
            mime=mime,
            ext=ext,
            sha256_hex=sha256_hex,
            is_sample=False,
        )
    return get_case_detail(case_id, settings)


@router.get("/cases/{case_id}")
def get_case_detail(case_id: str, settings: Settings = Depends(get_settings)):
    with db_session(settings.db_path) as conn:
        row = conn.execute(
            "SELECT * FROM cases WHERE id = ? AND merchant_id = ?",
            (case_id, DEMO_MERCHANT_ID),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Case not found.")
        cd = dict(row)

        merchant = conn.execute(
            "SELECT id, business_name, business_category FROM merchants WHERE id = ?",
            (DEMO_MERCHANT_ID,),
        ).fetchone()
        merchant_name = merchant["business_name"] if merchant else "Sample Mobile Store"

        linked_payment = None
        linked_notes = []
        if cd.get("payment_id"):
            pr = conn.execute("SELECT * FROM payments WHERE id = ?", (cd["payment_id"],)).fetchone()
            if pr:
                lp = dict(pr)
                lp["flagged"] = bool(lp["flagged"])
                lp["flag_reasons"] = json.loads(lp.pop("flag_reasons_json", "[]") or "[]")
                linked_payment = lp
                linked_notes = [
                    {
                        "id": n["id"],
                        "text": n["text"],
                        "chips": json.loads(n["chips_json"] or "[]"),
                        "is_late": bool(n["is_late"]),
                        "created_at": n["created_at"],
                    }
                    for n in conn.execute(
                        "SELECT * FROM notes WHERE payment_id = ? ORDER BY created_at DESC",
                        (lp["id"],),
                    ).fetchall()
                ]

        # Collect case + linked payment documents cleanly
        doc_map: Dict[str, Dict[str, Any]] = {}
        for d in conn.execute(
            "SELECT id, payment_id, case_id, kind, original_name, mime, size, sha256, is_sample, uploaded_at "
            "FROM documents WHERE case_id = ? ORDER BY uploaded_at DESC",
            (case_id,),
        ).fetchall():
            doc_map[d["id"]] = {**dict(d), "is_sample": bool(d["is_sample"])}
        if linked_payment:
            for d in conn.execute(
                "SELECT id, payment_id, case_id, kind, original_name, mime, size, sha256, is_sample, uploaded_at "
                "FROM documents WHERE payment_id = ? ORDER BY uploaded_at DESC",
                (linked_payment["id"],),
            ).fetchall():
                doc_map.setdefault(d["id"], {**dict(d), "is_sample": bool(d["is_sample"])})
        docs = list(doc_map.values())

        # Latest extraction per document (batched)
        extractions: List[Dict[str, Any]] = []
        if docs:
            ph = ",".join("?" for _ in docs)
            ext_rows = conn.execute(
                f"SELECT * FROM extractions WHERE document_id IN ({ph}) ORDER BY updated_at DESC",
                [d["id"] for d in docs],
            ).fetchall()
            seen_docs = set()
            for ex in ext_rows:
                if ex["document_id"] in seen_docs:
                    continue
                seen_docs.add(ex["document_id"])
                extractions.append(
                    {
                        "id": ex["id"],
                        "document_id": ex["document_id"],
                        "provider": ex["provider"],
                        "is_sample_analysis": bool(ex["is_sample_analysis"]),
                        "fields": json.loads(ex["fields_json"] or "{}"),
                        "confidence": json.loads(ex["confidence_json"] or "{}"),
                        "reviewed_fields": json.loads(ex["reviewed_fields_json"] or "{}"),
                        "reviewed": bool(ex["reviewed"]),
                        "warnings": json.loads(ex["warnings_json"] or "[]"),
                        "created_at": ex["created_at"],
                        "updated_at": ex["updated_at"],
                    }
                )

        candidates = find_match_candidates(conn, cd)
        mismatches = detect_mismatches(conn, cd, merchant_name)
        checklist = compute_case_evidence_checklist(conn, cd)
        timeline = calculate_case_timeline(cd)
        reports = [
            dict(r)
            for r in conn.execute(
                "SELECT id, case_id, file_reference, generated_at, sha256, size "
                "FROM reports WHERE case_id = ? ORDER BY generated_at DESC",
                (case_id,),
            ).fetchall()
        ]
        activity = [
            {
                "id": a["id"],
                "entity_type": a["entity_type"],
                "entity_id": a["entity_id"],
                "action": a["action"],
                "details": json.loads(a["details_json"] or "{}"),
                "created_at": a["created_at"],
            }
            for a in conn.execute(
                "SELECT id, entity_type, entity_id, action, details_json, created_at "
                "FROM audit_log WHERE entity_type = 'case' AND entity_id = ? "
                "ORDER BY created_at DESC LIMIT 40",
                (case_id,),
            ).fetchall()
        ]

    return {
        "case": _serialize_case_summary(row, checklist["summary_label"]),
        "linked_payment": linked_payment,
        "linked_notes": linked_notes,
        "documents": docs,
        "extractions": extractions,
        "match_candidates": candidates,
        "mismatches": mismatches,
        "checklist": checklist,
        "timeline": timeline,
        "reports": reports,
        "activity": activity,
    }


@router.post("/cases/{case_id}/classify")
def confirm_case_classification(
    case_id: str,
    payload: ClassifyCaseRequest,
    settings: Settings = Depends(get_settings),
):
    now_iso = utc_now_iso()
    with db_session(settings.db_path) as conn:
        row = conn.execute(
            "SELECT * FROM cases WHERE id = ? AND merchant_id = ?",
            (case_id, DEMO_MERCHANT_ID),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Case not found.")
        next_status = "REVIEWING" if row["status"] == "INTAKE" else row["status"]
        conn.execute(
            """
            UPDATE cases
            SET route = ?, classification_confirmed = ?, status = ?, updated_at = ?
            WHERE id = ?
            """,
            (payload.route, 1 if payload.confirm else 0, next_status, now_iso, case_id),
        )
        sync_case_events(conn, case_id)
        log_audit(
            conn,
            "case",
            case_id,
            "classification_confirmed",
            {"route": payload.route, "confirmed": payload.confirm},
        )
    return get_case_detail(case_id, settings)


@router.post("/cases/{case_id}/analyze")
def reanalyze_case_notice(
    case_id: str,
    payload: AnalyzeCaseRequest,
    settings: Settings = Depends(get_settings),
):
    with db_session(settings.db_path) as conn:
        row = conn.execute(
            "SELECT * FROM cases WHERE id = ? AND merchant_id = ?",
            (case_id, DEMO_MERCHANT_ID),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Case not found.")
        if not row["notice_document_id"]:
            raise HTTPException(status_code=400, detail="No notice document attached to this case.")
        doc_row = conn.execute(
            "SELECT * FROM documents WHERE id = ?", (row["notice_document_id"],)
        ).fetchone()
        if doc_row is None:
            raise HTTPException(status_code=404, detail="Notice document record missing.")
        if payload.use_external_ai and settings.ai_configured:
            consent_ok, _ = _read_ai_consent(conn)
            if not consent_ok:
                raise HTTPException(
                    status_code=403,
                    detail="Explicit consent is required before sending documents to an external AI provider.",
                )
        extraction = _run_analysis_and_store(conn, settings, case_id, doc_row, use_external_ai=payload.use_external_ai)
    return {"extraction": extraction, "case_detail": get_case_detail(case_id, settings)}


@router.put("/cases/{case_id}/extraction")
def save_extraction_review(
    case_id: str,
    payload: ExtractionReviewRequest,
    settings: Settings = Depends(get_settings),
):
    now_iso = utc_now_iso()
    with db_session(settings.db_path) as conn:
        row = conn.execute(
            "SELECT * FROM cases WHERE id = ? AND merchant_id = ?",
            (case_id, DEMO_MERCHANT_ID),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Case not found.")
        ext_row = conn.execute(
            "SELECT * FROM extractions WHERE document_id = ? ORDER BY updated_at DESC LIMIT 1",
            (payload.document_id,),
        ).fetchone()
        if ext_row is None:
            raise HTTPException(status_code=404, detail="Extraction record not found.")

        clean_reviewed = {
            str(k)[:40]: str(v or "").strip()[:240] for k, v in payload.reviewed_fields.items()
        }
        conn.execute(
            """
            UPDATE extractions
            SET reviewed_fields_json = ?, reviewed = ?, updated_at = ?
            WHERE id = ?
            """,
            (json.dumps(clean_reviewed, ensure_ascii=False), 1 if payload.mark_reviewed else 0, now_iso, ext_row["id"]),
        )

        # Mirror confirmed fields into case record columns cleanly
        updates: Dict[str, Any] = {"updated_at": now_iso}
        if "issuing_entity" in clean_reviewed:
            updates["holding_entity"] = clean_reviewed["issuing_entity"] or None
        if "notice_reference" in clean_reviewed:
            updates["notice_reference"] = clean_reviewed["notice_reference"] or None
        if "hold_date" in clean_reviewed:
            updates["hold_date"] = clean_reviewed["hold_date"][:10] or None
        if "notice_date" in clean_reviewed:
            updates["notice_date"] = clean_reviewed["notice_date"][:10] or None
        if "amount" in clean_reviewed:
            paise = parse_rupees_to_paise(clean_reviewed["amount"])
            updates["disputed_amount_paise"] = paise

        if row["status"] == "INTAKE":
            updates["status"] = "REVIEWING"

        set_clause = ", ".join(f"{k} = ?" for k in updates.keys())
        conn.execute(f"UPDATE cases SET {set_clause} WHERE id = ?", list(updates.values()) + [case_id])
        sync_case_events(conn, case_id)
        log_audit(
            conn,
            "case",
            case_id,
            "extraction_reviewed",
            {"document_id": payload.document_id, "reviewed": payload.mark_reviewed},
        )
    return get_case_detail(case_id, settings)


@router.get("/cases/{case_id}/matches")
def get_case_matches(case_id: str, settings: Settings = Depends(get_settings)):
    with db_session(settings.db_path) as conn:
        row = conn.execute(
            "SELECT * FROM cases WHERE id = ? AND merchant_id = ?",
            (case_id, DEMO_MERCHANT_ID),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Case not found.")
        return {"candidates": find_match_candidates(conn, dict(row))}


@router.post("/cases/{case_id}/match")
def act_on_case_match(
    case_id: str,
    payload: MatchActionRequest,
    settings: Settings = Depends(get_settings),
):
    now_iso = utc_now_iso()
    with db_session(settings.db_path) as conn:
        row = conn.execute(
            "SELECT * FROM cases WHERE id = ? AND merchant_id = ?",
            (case_id, DEMO_MERCHANT_ID),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Case not found.")
        pay = conn.execute(
            "SELECT id, upi_ref FROM payments WHERE id = ? AND merchant_id = ?",
            (payload.payment_id, DEMO_MERCHANT_ID),
        ).fetchone()
        if pay is None:
            raise HTTPException(status_code=404, detail="Payment not found.")

        rejected = json.loads(row["rejected_payment_ids_json"] or "[]")

        if payload.action == "confirm":
            rejected = [x for x in rejected if x != payload.payment_id]
            next_status = "GATHERING_EVIDENCE" if row["status"] in {"INTAKE", "REVIEWING"} else row["status"]
            conn.execute(
                """
                UPDATE cases
                SET payment_id = ?, match_status = 'CONFIRMED',
                    rejected_payment_ids_json = ?, status = ?, updated_at = ?
                WHERE id = ?
                """,
                (payload.payment_id, json.dumps(rejected), next_status, now_iso, case_id),
            )
            log_audit(
                conn,
                "case",
                case_id,
                "payment_match_confirmed",
                {"payment_id": payload.payment_id, "upi_ref": pay["upi_ref"]},
            )
        else:
            if payload.payment_id not in rejected:
                rejected.append(payload.payment_id)
            unlink_current = row["payment_id"] == payload.payment_id
            conn.execute(
                """
                UPDATE cases
                SET payment_id = ?, match_status = ?,
                    rejected_payment_ids_json = ?, updated_at = ?
                WHERE id = ?
                """,
                (
                    None if unlink_current else row["payment_id"],
                    "UNMATCHED" if unlink_current else row["match_status"],
                    json.dumps(rejected),
                    now_iso,
                    case_id,
                ),
            )
            log_audit(
                conn,
                "case",
                case_id,
                "payment_match_rejected",
                {"payment_id": payload.payment_id, "upi_ref": pay["upi_ref"]},
            )
    return get_case_detail(case_id, settings)


@router.patch("/cases/{case_id}")
def update_case(
    case_id: str,
    payload: CaseUpdateRequest,
    settings: Settings = Depends(get_settings),
):
    data = payload.model_dump(exclude_unset=True)
    if not data:
        return get_case_detail(case_id, settings)

    now_iso = utc_now_iso()
    with db_session(settings.db_path) as conn:
        row = conn.execute(
            "SELECT * FROM cases WHERE id = ? AND merchant_id = ?",
            (case_id, DEMO_MERCHANT_ID),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Case not found.")

        if "delivery_applicable" in data:
            data["delivery_applicable"] = 1 if data["delivery_applicable"] else 0
        # Normalize empty date strings to NULL
        for date_key in ("hold_date", "notice_date", "explanation_submitted_date", "police_reference_date", "grievance_submitted_date"):
            if date_key in data and (data[date_key] is None or str(data[date_key]).strip() == ""):
                data[date_key] = None
            elif date_key in data:
                data[date_key] = str(data[date_key]).strip()[:10]
        data["updated_at"] = now_iso

        set_clause = ", ".join(f"{k} = ?" for k in data.keys())
        conn.execute(f"UPDATE cases SET {set_clause} WHERE id = ?", list(data.values()) + [case_id])
        sync_case_events(conn, case_id)
        log_audit(conn, "case", case_id, "case_updated", {"fields": [k for k in data.keys() if k != "updated_at"]})
    return get_case_detail(case_id, settings)


@router.post("/cases/{case_id}/checklist/{item_key}")
def toggle_checklist_item_reviewed(
    case_id: str,
    item_key: str,
    payload: ChecklistToggleRequest,
    settings: Settings = Depends(get_settings),
):
    allowed = {
        "payment_record",
        "bill_invoice",
        "item_description",
        "merchant_note",
        "notice_copy",
        "delivery_record",
    }
    if item_key not in allowed:
        raise HTTPException(status_code=400, detail="Unknown checklist item.")

    with db_session(settings.db_path) as conn:
        row = conn.execute(
            "SELECT checklist_overrides_json FROM cases WHERE id = ? AND merchant_id = ?",
            (case_id, DEMO_MERCHANT_ID),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Case not found.")
        overrides = json.loads(row["checklist_overrides_json"] or "{}")
        overrides[item_key] = bool(payload.reviewed)
        conn.execute(
            "UPDATE cases SET checklist_overrides_json = ?, updated_at = ? WHERE id = ?",
            (json.dumps(overrides), utc_now_iso(), case_id),
        )
    return {"item_key": item_key, "reviewed": bool(payload.reviewed)}


@router.delete("/cases/{case_id}")
def delete_case(case_id: str, settings: Settings = Depends(get_settings)):
    with db_session(settings.db_path) as conn:
        row = conn.execute(
            "SELECT id FROM cases WHERE id = ? AND merchant_id = ?",
            (case_id, DEMO_MERCHANT_ID),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Case not found.")

        docs = conn.execute(
            "SELECT id, stored_name FROM documents WHERE case_id = ?",
            (case_id,),
        ).fetchall()
        reps = conn.execute(
            "SELECT file_reference FROM reports WHERE case_id = ?",
            (case_id,),
        ).fetchall()

        conn.execute("DELETE FROM documents WHERE case_id = ?", (case_id,))
        conn.execute("DELETE FROM cases WHERE id = ?", (case_id,))
        for d in docs:
            delete_upload_file_if_unreferenced(conn, d["stored_name"], settings)
        for rep in reps:
            try:
                p = resolve_safe_report_path(rep["file_reference"], settings)
                if p.exists():
                    p.unlink()
            except Exception:
                pass
        log_audit(conn, "system", DEMO_MERCHANT_ID, "case_deleted", {"case_id": case_id})
    return {"deleted": True, "id": case_id}


@router.post("/cases/{case_id}/reports", status_code=status.HTTP_201_CREATED)
def generate_case_report(case_id: str, settings: Settings = Depends(get_settings)):
    with db_session(settings.db_path) as conn:
        row = conn.execute(
            "SELECT id FROM cases WHERE id = ? AND merchant_id = ?",
            (case_id, DEMO_MERCHANT_ID),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Case not found.")
        try:
            report = generate_evidence_pack_pdf(conn, case_id, settings)
        except Exception as exc:
            logger.exception("Failed to generate evidence pack PDF for case %s", case_id)
            raise HTTPException(
                status_code=500,
                detail="Failed to generate evidence pack PDF. Check server logs for details.",
            ) from exc
        log_audit(
            conn,
            "case",
            case_id,
            "report_generated",
            {"report_id": report["id"], "sha256": report["sha256"]},
        )
    return report


@router.get("/cases/{case_id}/reports")
def list_case_reports(case_id: str, settings: Settings = Depends(get_settings)):
    with db_session(settings.db_path) as conn:
        rows = conn.execute(
            """
            SELECT r.id, r.case_id, r.file_reference, r.generated_at, r.sha256, r.size
            FROM reports r
            JOIN cases c ON c.id = r.case_id
            WHERE r.case_id = ? AND c.merchant_id = ?
            ORDER BY r.generated_at DESC
            """,
            (case_id, DEMO_MERCHANT_ID),
        ).fetchall()
    return {"items": [dict(r) for r in rows]}


@router.get("/reports/{report_id}/download")
def download_report(
    report_id: str,
    inline: bool = Query(default=False),
    settings: Settings = Depends(get_settings),
):
    with db_session(settings.db_path) as conn:
        row = conn.execute(
            """
            SELECT r.* FROM reports r
            JOIN cases c ON c.id = r.case_id
            WHERE r.id = ? AND c.merchant_id = ?
            """,
            (report_id, DEMO_MERCHANT_ID),
        ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Report not found.")

    try:
        file_path = resolve_safe_report_path(row["file_reference"], settings)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid report reference.")
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="Report PDF file not found.")

    disp = "inline" if inline else "attachment"
    dl_name = f"praman-evidence-pack-{row['case_id']}.pdf"
    return FileResponse(
        path=str(file_path),
        media_type="application/pdf",
        filename=dl_name,
        headers={
            "Content-Disposition": f'{disp}; filename="{dl_name}"',
            "X-Content-Type-Options": "nosniff",
        },
    )
