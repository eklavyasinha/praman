from __future__ import annotations

import uuid
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse

from app.config import Settings, get_settings
from app.db import db_session, utc_now_iso
from app.services.audit import log_audit
from app.services.seed import DEMO_MERCHANT_ID
from app.services.uploads import (
    UploadValidationError,
    check_record_file_limit,
    delete_upload_file_if_unreferenced,
    persist_upload_file,
    resolve_safe_upload_path,
    validate_upload_bytes,
)

router = APIRouter(prefix="/api", tags=["documents"])

VALID_DOC_KINDS = {"invoice", "bill", "receipt", "notice", "delivery", "pickup", "handover", "other"}


def _safe_doc_dict(row) -> dict:
    return {
        "id": row["id"],
        "payment_id": row["payment_id"],
        "case_id": row["case_id"],
        "kind": row["kind"],
        "original_name": row["original_name"],
        "mime": row["mime"],
        "size": row["size"],
        "sha256": row["sha256"],
        "is_sample": bool(row["is_sample"]),
        "uploaded_at": row["uploaded_at"],
    }


@router.post("/payments/{payment_id}/documents", status_code=status.HTTP_201_CREATED)
async def upload_payment_document(
    payment_id: str,
    file: UploadFile = File(...),
    kind: str = Form(default="invoice"),
    settings: Settings = Depends(get_settings),
):
    clean_kind = kind.strip().lower()
    if clean_kind not in VALID_DOC_KINDS:
        clean_kind = "other"

    data = await file.read(settings.max_upload_bytes + 1)
    try:
        safe_name, mime, ext, sha256_hex = validate_upload_bytes(
            data=data,
            original_filename=file.filename or "document",
            declared_mime=file.content_type,
            settings=settings,
        )
    except UploadValidationError as exc:
        code = 413 if "exceeds" in str(exc).lower() else 400
        raise HTTPException(status_code=code, detail=str(exc))

    with db_session(settings.db_path) as conn:
        payment = conn.execute(
            "SELECT id FROM payments WHERE id = ? AND merchant_id = ?",
            (payment_id, DEMO_MERCHANT_ID),
        ).fetchone()
        if payment is None:
            raise HTTPException(status_code=404, detail="Payment not found.")
        try:
            check_record_file_limit(conn, settings, payment_id=payment_id)
        except UploadValidationError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

        stored_name = persist_upload_file(data, ext, settings)
        doc_id = f"doc_{uuid.uuid4().hex[:10]}"
        now_iso = utc_now_iso()
        conn.execute(
            """
            INSERT INTO documents (
                id, payment_id, case_id, kind, original_name, stored_name,
                mime, size, sha256, is_sample, uploaded_at
            )
            VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, 0, ?)
            """,
            (doc_id, payment_id, clean_kind, safe_name, stored_name, mime, len(data), sha256_hex, now_iso),
        )
        log_audit(
            conn,
            "payment",
            payment_id,
            "document_uploaded",
            {"document_id": doc_id, "kind": clean_kind, "filename": safe_name, "sha256": sha256_hex},
        )
        row = conn.execute("SELECT * FROM documents WHERE id = ?", (doc_id,)).fetchone()
    return _safe_doc_dict(row)


@router.post("/cases/{case_id}/documents", status_code=status.HTTP_201_CREATED)
async def upload_case_document(
    case_id: str,
    file: UploadFile = File(...),
    kind: str = Form(default="invoice"),
    settings: Settings = Depends(get_settings),
):
    clean_kind = kind.strip().lower()
    if clean_kind not in VALID_DOC_KINDS:
        clean_kind = "other"

    data = await file.read(settings.max_upload_bytes + 1)
    try:
        safe_name, mime, ext, sha256_hex = validate_upload_bytes(
            data=data,
            original_filename=file.filename or "document",
            declared_mime=file.content_type,
            settings=settings,
        )
    except UploadValidationError as exc:
        code = 413 if "exceeds" in str(exc).lower() else 400
        raise HTTPException(status_code=code, detail=str(exc))

    with db_session(settings.db_path) as conn:
        case_row = conn.execute(
            "SELECT id, payment_id FROM cases WHERE id = ? AND merchant_id = ?",
            (case_id, DEMO_MERCHANT_ID),
        ).fetchone()
        if case_row is None:
            raise HTTPException(status_code=404, detail="Case not found.")
        try:
            check_record_file_limit(conn, settings, case_id=case_id)
        except UploadValidationError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

        stored_name = persist_upload_file(data, ext, settings)
        doc_id = f"doc_{uuid.uuid4().hex[:10]}"
        now_iso = utc_now_iso()
        conn.execute(
            """
            INSERT INTO documents (
                id, payment_id, case_id, kind, original_name, stored_name,
                mime, size, sha256, is_sample, uploaded_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
            """,
            (
                doc_id,
                case_row["payment_id"],
                case_id,
                clean_kind,
                safe_name,
                stored_name,
                mime,
                len(data),
                sha256_hex,
                now_iso,
            ),
        )
        conn.execute("UPDATE cases SET updated_at = ? WHERE id = ?", (now_iso, case_id))
        log_audit(
            conn,
            "case",
            case_id,
            "document_uploaded",
            {"document_id": doc_id, "kind": clean_kind, "filename": safe_name, "sha256": sha256_hex},
        )
        row = conn.execute("SELECT * FROM documents WHERE id = ?", (doc_id,)).fetchone()
    return _safe_doc_dict(row)


@router.get("/documents/{doc_id}/download")
def download_document(
    doc_id: str,
    inline: bool = Query(default=False),
    settings: Settings = Depends(get_settings),
):
    with db_session(settings.db_path) as conn:
        row = conn.execute(
            """
            SELECT d.* FROM documents d
            LEFT JOIN payments p ON p.id = d.payment_id
            LEFT JOIN cases c ON c.id = d.case_id
            WHERE d.id = ?
              AND (p.merchant_id = ? OR c.merchant_id = ? OR (d.payment_id IS NULL AND d.case_id IS NULL))
            """,
            (doc_id, DEMO_MERCHANT_ID, DEMO_MERCHANT_ID),
        ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Document not found.")

    try:
        file_path = resolve_safe_upload_path(row["stored_name"], settings)
    except UploadValidationError:
        raise HTTPException(status_code=400, detail="Invalid file reference.")
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="Document file not found on disk.")

    disp = "inline" if inline else "attachment"
    safe_dl_name = row["original_name"].replace('"', "_")
    return FileResponse(
        path=str(file_path),
        media_type=row["mime"],
        filename=safe_dl_name,
        headers={
            "Content-Disposition": f'{disp}; filename="{safe_dl_name}"',
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.delete("/documents/{doc_id}")
def delete_document(doc_id: str, settings: Settings = Depends(get_settings)):
    with db_session(settings.db_path) as conn:
        row = conn.execute(
            """
            SELECT d.* FROM documents d
            LEFT JOIN payments p ON p.id = d.payment_id
            LEFT JOIN cases c ON c.id = d.case_id
            WHERE d.id = ?
              AND (p.merchant_id = ? OR c.merchant_id = ? OR (d.payment_id IS NULL AND d.case_id IS NULL))
            """,
            (doc_id, DEMO_MERCHANT_ID, DEMO_MERCHANT_ID),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Document not found.")

        stored_name = row["stored_name"]
        pid: Optional[str] = row["payment_id"]
        cid: Optional[str] = row["case_id"]
        orig = row["original_name"]

        conn.execute("DELETE FROM documents WHERE id = ?", (doc_id,))
        file_deleted = delete_upload_file_if_unreferenced(conn, stored_name, settings)
        if pid:
            log_audit(conn, "payment", pid, "document_deleted", {"document_id": doc_id, "filename": orig})
        if cid:
            conn.execute("UPDATE cases SET updated_at = ? WHERE id = ?", (utc_now_iso(), cid))
            log_audit(conn, "case", cid, "document_deleted", {"document_id": doc_id, "filename": orig})

    return {"deleted": True, "id": doc_id, "file_removed": file_deleted}
