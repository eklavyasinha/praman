from __future__ import annotations

import json
from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse

from app.config import Settings, get_settings
from app.config_data.flagging_rules import FLAG_REASON_DESCRIPTIONS, FLAGGING_CONFIG, NOTE_CHIPS_BY_CATEGORY
from app.config_data.procedures import GENERAL_LEGAL_DISCLAIMER, PROCEDURES
from app.db import db_session, utc_now_iso
from app.schemas import SettingsUpdateRequest
from app.services.audit import log_audit
from app.services.evidence import build_needs_attention
from app.services.sample_docs import find_sample_by_id, load_sample_manifest
from app.services.seed import DEMO_MERCHANT_ID, seed_database

router = APIRouter(prefix="/api", tags=["overview"])


def _read_settings_dict(conn) -> Dict[str, Any]:
    rows = conn.execute("SELECT key, value_json, updated_at FROM app_settings").fetchall()
    out: Dict[str, Any] = {}
    for r in rows:
        out[r["key"]] = json.loads(r["value_json"])
    return out


@router.get("/health")
def health_check(settings: Settings = Depends(get_settings)):
    return {
        "status": "ok",
        "mode": "demo",
        "storage_mode": (
            "turso+blob"
            if settings.use_turso and settings.use_blob
            else ("turso" if settings.use_turso else ("blob" if settings.use_blob else "local"))
        ),
        "timestamp": utc_now_iso(),
    }


@router.get("/config")
def get_public_config(settings: Settings = Depends(get_settings)):
    """Slow-changing static config safe to cache on the frontend."""
    with db_session(settings.db_path) as conn:
        merchant = conn.execute(
            "SELECT id, business_name, business_category, created_at FROM merchants WHERE id = ?",
            (DEMO_MERCHANT_ID,),
        ).fetchone()
        app_settings = _read_settings_dict(conn)

    category = merchant["business_category"] if merchant else "default"
    return {
        "merchant": dict(merchant) if merchant else None,
        "demo_mode": True,
        "demo_label": "Demo mode — sample data",
        "prototype_disclosure": (
            "Independent concept prototype created as a portfolio project. "
            "Demo data only — not affiliated with any bank, payment app, NPCI, or government authority."
        ),
        "legal_disclaimer": GENERAL_LEGAL_DISCLAIMER,
        "note_chips": NOTE_CHIPS_BY_CATEGORY.get(category, NOTE_CHIPS_BY_CATEGORY["default"]),
        "flagging_config": FLAGGING_CONFIG,
        "flag_reason_descriptions": FLAG_REASON_DESCRIPTIONS,
        "procedures": PROCEDURES,
        "upload_limits": {
            "max_bytes": settings.max_upload_bytes,
            "max_mb": settings.max_upload_bytes // (1024 * 1024),
            "max_files_per_record": settings.max_files_per_record,
            "allowed_types": ["application/pdf", "image/png", "image/jpeg"],
            "allowed_extensions": [".pdf", ".png", ".jpg", ".jpeg"],
        },
        "ai": {
            "configured": settings.ai_configured,
            "provider": settings.ai_provider if settings.ai_configured else "none",
            "provider_label": settings.ai_provider_label,
            "external_consent": bool(app_settings.get("ai_external_consent", False)),
            "consent_provider": app_settings.get("ai_consent_provider"),
            "consent_updated_at": app_settings.get("ai_consent_updated_at"),
        },
        "language": app_settings.get("language", "en"),
        "storage_note": (
            "Persistent cloud SQLite (Turso) with private Vercel Blob file storage."
            if settings.use_turso or settings.use_blob
            else "Local SQLite database with files stored outside public static directories."
        ),
    }


@router.get("/overview")
def get_overview(settings: Settings = Depends(get_settings)):
    with db_session(settings.db_path) as conn:
        merchant = conn.execute(
            "SELECT id, business_name, business_category FROM merchants WHERE id = ?",
            (DEMO_MERCHANT_ID,),
        ).fetchone()
        if merchant is None:
            raise HTTPException(status_code=404, detail="Demo merchant not initialized.")

        # Aggregate counts cleanly in SQL
        pay_stats = conn.execute(
            """
            SELECT
                COUNT(*) AS total_payments,
                COALESCE(SUM(CASE WHEN flagged = 1 THEN 1 ELSE 0 END), 0) AS flagged_payments,
                COALESCE(SUM(amount_paise), 0) AS total_volume_paise
            FROM payments
            WHERE merchant_id = ?
            """,
            (DEMO_MERCHANT_ID,),
        ).fetchone()

        flagged_needing_note = conn.execute(
            """
            SELECT COUNT(DISTINCT p.id) AS cnt
            FROM payments p
            LEFT JOIN notes n ON n.payment_id = p.id
            WHERE p.merchant_id = ? AND p.flagged = 1 AND n.id IS NULL
            """,
            (DEMO_MERCHANT_ID,),
        ).fetchone()["cnt"]

        open_cases = conn.execute(
            "SELECT COUNT(*) AS cnt FROM cases WHERE merchant_id = ? AND status != 'ARCHIVED'",
            (DEMO_MERCHANT_ID,),
        ).fetchone()["cnt"]

        prepared_reports = conn.execute(
            """
            SELECT COUNT(*) AS cnt
            FROM reports r
            JOIN cases c ON c.id = r.case_id
            WHERE c.merchant_id = ?
            """,
            (DEMO_MERCHANT_ID,),
        ).fetchone()["cnt"]

        recent_payments_rows = conn.execute(
            """
            SELECT p.id, p.upi_ref, p.amount_paise, p.paid_at, p.payer_hint_masked,
                   p.payment_status, p.flagged, p.flag_reasons_json, p.source,
                   COUNT(DISTINCT n.id) AS note_count,
                   COUNT(DISTINCT d.id) AS doc_count
            FROM payments p
            LEFT JOIN notes n ON n.payment_id = p.id
            LEFT JOIN documents d ON d.payment_id = p.id
            WHERE p.merchant_id = ?
            GROUP BY p.id
            ORDER BY p.paid_at DESC
            LIMIT 6
            """,
            (DEMO_MERCHANT_ID,),
        ).fetchall()

        recent_payments: List[Dict[str, Any]] = []
        for r in recent_payments_rows:
            d = dict(r)
            d["flagged"] = bool(d["flagged"])
            d["flag_reasons"] = json.loads(d.pop("flag_reasons_json") or "[]")
            recent_payments.append(d)

        recent_cases_rows = conn.execute(
            """
            SELECT id, route, status, holding_entity, notice_reference,
                   disputed_amount_paise, payment_id, updated_at
            FROM cases
            WHERE merchant_id = ?
            ORDER BY updated_at DESC
            LIMIT 5
            """,
            (DEMO_MERCHANT_ID,),
        ).fetchall()

        recent_activity_rows = conn.execute(
            """
            SELECT id, entity_type, entity_id, action, details_json, created_at
            FROM audit_log
            ORDER BY created_at DESC
            LIMIT 8
            """
        ).fetchall()
        recent_activity = [
            {
                "id": r["id"],
                "entity_type": r["entity_type"],
                "entity_id": r["entity_id"],
                "action": r["action"],
                "details": json.loads(r["details_json"] or "{}"),
                "created_at": r["created_at"],
            }
            for r in recent_activity_rows
        ]

        attention = build_needs_attention(conn, DEMO_MERCHANT_ID)

    return {
        "merchant": dict(merchant),
        "metrics": {
            "total_payments": int(pay_stats["total_payments"]),
            "flagged_payments": int(pay_stats["flagged_payments"]),
            "flagged_needing_note": int(flagged_needing_note),
            "total_volume_paise": int(pay_stats["total_volume_paise"]),
            "open_cases": int(open_cases),
            "prepared_reports": int(prepared_reports),
            "attention_count": attention["counts"]["total"],
        },
        "recent_payments": recent_payments,
        "recent_cases": [dict(r) for r in recent_cases_rows],
        "recent_activity": recent_activity,
        "attention_preview": attention["items"][:6],
    }


@router.get("/needs-attention")
def get_needs_attention(settings: Settings = Depends(get_settings)):
    with db_session(settings.db_path) as conn:
        return build_needs_attention(conn, DEMO_MERCHANT_ID)


@router.get("/settings")
def get_app_settings(settings: Settings = Depends(get_settings)):
    with db_session(settings.db_path) as conn:
        data = _read_settings_dict(conn)
    return {
        "ai_external_consent": bool(data.get("ai_external_consent", False)),
        "ai_consent_provider": data.get("ai_consent_provider"),
        "ai_consent_updated_at": data.get("ai_consent_updated_at"),
        "language": data.get("language", "en"),
        "ai_configured": settings.ai_configured,
        "ai_provider": settings.ai_provider if settings.ai_configured else "none",
        "ai_provider_label": settings.ai_provider_label,
    }


@router.put("/settings")
def update_app_settings(
    payload: SettingsUpdateRequest,
    settings: Settings = Depends(get_settings),
):
    now_iso = utc_now_iso()
    with db_session(settings.db_path) as conn:
        if payload.ai_external_consent is not None:
            conn.execute(
                """
                INSERT INTO app_settings (key, value_json, updated_at)
                VALUES ('ai_external_consent', ?, ?)
                ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at
                """,
                (json.dumps(bool(payload.ai_external_consent)), now_iso),
            )
            provider_val = (
                (payload.ai_consent_provider or (settings.ai_provider if settings.ai_configured else None))
                if payload.ai_external_consent
                else None
            )
            conn.execute(
                """
                INSERT INTO app_settings (key, value_json, updated_at)
                VALUES ('ai_consent_provider', ?, ?)
                ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at
                """,
                (json.dumps(provider_val), now_iso),
            )
            conn.execute(
                """
                INSERT INTO app_settings (key, value_json, updated_at)
                VALUES ('ai_consent_updated_at', ?, ?)
                ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at
                """,
                (json.dumps(now_iso), now_iso),
            )
            log_audit(
                conn,
                "settings",
                "ai_consent",
                "consent_updated",
                {"granted": bool(payload.ai_external_consent), "provider": provider_val},
            )
        if payload.language is not None:
            conn.execute(
                """
                INSERT INTO app_settings (key, value_json, updated_at)
                VALUES ('language', ?, ?)
                ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at
                """,
                (json.dumps(payload.language), now_iso),
            )
        updated = _read_settings_dict(conn)
    return {
        "ai_external_consent": bool(updated.get("ai_external_consent", False)),
        "ai_consent_provider": updated.get("ai_consent_provider"),
        "ai_consent_updated_at": updated.get("ai_consent_updated_at"),
        "language": updated.get("language", "en"),
        "ai_configured": settings.ai_configured,
        "ai_provider_label": settings.ai_provider_label,
    }


@router.get("/sample-docs")
def list_sample_docs(settings: Settings = Depends(get_settings)):
    samples = load_sample_manifest(settings.sample_docs_dir)
    # Return safe metadata without prerecorded payload dumping internal paths
    return {
        "samples": [
            {
                "sample_id": s["sample_id"],
                "kind": s["kind"],
                "title": s["title"],
                "filename": s["filename"],
                "mime": s["mime"],
                "size": s["size"],
                "sha256": s["sha256"],
                "description": s["description"],
            }
            for s in samples
        ]
    }


@router.get("/sample-docs/{sample_id}/download")
def download_sample_doc(
    sample_id: str,
    inline: bool = Query(default=True),
    settings: Settings = Depends(get_settings),
):
    sample = find_sample_by_id(settings.sample_docs_dir, sample_id)
    if sample is None:
        raise HTTPException(status_code=404, detail="Sample document not found.")
    path = (settings.sample_docs_dir / sample["filename"]).resolve()
    if settings.sample_docs_dir.resolve() not in path.parents or not path.exists():
        raise HTTPException(status_code=404, detail="Sample document file unavailable.")
    disp = "inline" if inline else "attachment"
    return FileResponse(
        path=str(path),
        media_type=sample["mime"],
        filename=sample["filename"],
        headers={
            "Content-Disposition": f'{disp}; filename="{sample["filename"]}"',
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get("/audit-log")
def get_audit_log(
    limit: int = Query(default=40, ge=1, le=200),
    settings: Settings = Depends(get_settings),
):
    with db_session(settings.db_path) as conn:
        rows = conn.execute(
            """
            SELECT id, entity_type, entity_id, action, details_json, created_at
            FROM audit_log
            ORDER BY created_at DESC
            LIMIT ?
            """,
            (limit,),
        ).fetchall()
    return {
        "items": [
            {
                "id": r["id"],
                "entity_type": r["entity_type"],
                "entity_id": r["entity_id"],
                "action": r["action"],
                "details": json.loads(r["details_json"] or "{}"),
                "created_at": r["created_at"],
            }
            for r in rows
        ]
    }


@router.post("/demo/reset")
def reset_demo(settings: Settings = Depends(get_settings)):
    with db_session(settings.db_path) as conn:
        result = seed_database(conn, settings, force_reset=True)
    return {
        "status": "reset_complete",
        "message": "Demo data restored to the initial Sample Mobile Store state.",
        **result,
    }
