from __future__ import annotations

import hashlib
import json
import sqlite3
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    HRFlowable,
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from app.config import Settings
from app.config_data.procedures import GENERAL_LEGAL_DISCLAIMER, get_procedure
from app.db import utc_now_iso
from app.services.evidence import compute_case_evidence_checklist
from app.services.matching import detect_mismatches
from app.services.timeline import calculate_case_timeline

NAVY = colors.HexColor("#0F2329")
SLATE = colors.HexColor("#0F2329")
MUTED = colors.HexColor("#4B5D60")
CYAN = colors.HexColor("#BCEBF2")
BLUE = colors.HexColor("#1769FF")
BORDER = colors.HexColor("#E1E6E6")
SURFACE = colors.HexColor("#F3F5F5")
WARN_BG = colors.HexColor("#FEF9E3")
WARN_TEXT = colors.HexColor("#7A5908")


FIELD_LABEL_MAP = {
    "document_type": "Document Type",
    "notice_date": "Notice Date",
    "hold_date": "Hold / Lien Date",
    "amount": "Disputed Amount",
    "upi_ref": "UPI Reference",
    "invoice_number": "Invoice Number",
    "merchant_name": "Merchant / Business Name",
    "issuing_entity": "Issuing Entity / Bank",
    "notice_reference": "Notice Reference",
    "stated_deadline": "Stated Deadline",
}


def _esc(value: Any) -> str:
    return escape(str(value if value is not None else ""))


def _styles() -> Dict[str, ParagraphStyle]:
    base = getSampleStyleSheet()
    return {
        "cover_kicker": ParagraphStyle(
            "CoverKicker", parent=base["Normal"], fontSize=9.5, textColor=CYAN, spaceAfter=8
        ),
        "cover_title": ParagraphStyle(
            "CoverTitle", parent=base["Heading1"], fontSize=24, leading=30, textColor=colors.white, spaceAfter=8
        ),
        "cover_sub": ParagraphStyle(
            "CoverSub", parent=base["Normal"], fontSize=11, leading=16, textColor=colors.HexColor("#CBD5E1")
        ),
        "section": ParagraphStyle(
            "Section",
            parent=base["Heading2"],
            fontSize=12.5,
            leading=16,
            textColor=NAVY,
            spaceBefore=12,
            spaceAfter=5,
        ),
        "body": ParagraphStyle(
            "Body", parent=base["Normal"], fontSize=9, leading=13, textColor=SLATE, spaceAfter=4
        ),
        "small": ParagraphStyle(
            "Small", parent=base["Normal"], fontSize=7.8, leading=10.5, textColor=MUTED
        ),
        "mono": ParagraphStyle(
            "Mono", parent=base["Normal"], fontName="Courier", fontSize=7.5, leading=10, textColor=SLATE
        ),
        "warn": ParagraphStyle(
            "Warn",
            parent=base["Normal"],
            fontSize=8.5,
            leading=12,
            textColor=WARN_TEXT,
            backColor=WARN_BG,
            borderPadding=7,
            spaceBefore=4,
            spaceAfter=8,
        ),
        "tag": ParagraphStyle(
            "Tag", parent=base["Normal"], fontSize=8, leading=10, textColor=BLUE
        ),
    }


def _styled_table(rows: List[List[Any]], col_widths: List[float], header: bool = True) -> Table:
    tbl = Table(rows, colWidths=col_widths, repeatRows=1 if header else 0)
    cmds = [
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ("GRID", (0, 0), (-1, -1), 0.4, BORDER),
        ("FONTSIZE", (0, 0), (-1, -1), 8.2),
    ]
    if header:
        cmds.extend(
            [
                ("BACKGROUND", (0, 0), (-1, 0), NAVY),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, SURFACE]),
            ]
        )
    else:
        cmds.extend(
            [
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("BACKGROUND", (0, 0), (0, -1), SURFACE),
                ("TEXTCOLOR", (0, 0), (0, -1), SLATE),
            ]
        )
    tbl.setStyle(TableStyle(cmds))
    return tbl


def _draw_footer(canvas, doc):
    canvas.saveState()
    width, _ = A4
    canvas.setStrokeColor(BORDER)
    canvas.setLineWidth(0.4)
    canvas.line(18 * mm, 12 * mm, width - 18 * mm, 12 * mm)
    canvas.setFont("Helvetica", 7.2)
    canvas.setFillColor(MUTED)
    canvas.drawString(
        18 * mm,
        8 * mm,
        "Praman (Independent Concept Prototype — Demo Data)  |  Documentation pack for merchant review, not legal advice.",
    )
    canvas.drawRightString(width - 18 * mm, 8 * mm, f"Page {canvas.getPageNumber()}")
    canvas.restoreState()


def generate_evidence_pack_pdf(
    conn: sqlite3.Connection,
    case_id: str,
    settings: Settings,
) -> Dict[str, Any]:
    case_row = conn.execute("SELECT * FROM cases WHERE id = ?", (case_id,)).fetchone()
    if case_row is None:
        raise ValueError("Case not found")
    cd = dict(case_row)

    merchant = conn.execute(
        "SELECT * FROM merchants WHERE id = ?", (cd["merchant_id"],)
    ).fetchone()
    merchant_name = merchant["business_name"] if merchant else "Sample Mobile Store"
    merchant_category = merchant["business_category"] if merchant else ""

    payment = None
    notes = []
    if cd.get("payment_id"):
        p_row = conn.execute("SELECT * FROM payments WHERE id = ?", (cd["payment_id"],)).fetchone()
        if p_row:
            payment = dict(p_row)
            notes = [
                dict(r)
                for r in conn.execute(
                    "SELECT * FROM notes WHERE payment_id = ? ORDER BY created_at ASC",
                    (payment["id"],),
                ).fetchall()
            ]

    # Collect documents linked to either the case OR the confirmed payment
    doc_map: Dict[str, Dict[str, Any]] = {}
    for r in conn.execute(
        "SELECT * FROM documents WHERE case_id = ? ORDER BY uploaded_at ASC", (case_id,)
    ).fetchall():
        doc_map[r["id"]] = dict(r)
    if payment:
        for r in conn.execute(
            "SELECT * FROM documents WHERE payment_id = ? ORDER BY uploaded_at ASC", (payment["id"],)
        ).fetchall():
            doc_map.setdefault(r["id"], dict(r))
    if cd.get("notice_document_id") and cd["notice_document_id"] not in doc_map:
        nr = conn.execute("SELECT * FROM documents WHERE id = ?", (cd["notice_document_id"],)).fetchone()
        if nr:
            doc_map[nr["id"]] = dict(nr)
    docs = list(doc_map.values())

    # Batch extractions for those documents
    extractions: List[Dict[str, Any]] = []
    if docs:
        ph = ",".join("?" for _ in docs)
        extractions = [
            dict(r)
            for r in conn.execute(
                f"SELECT * FROM extractions WHERE document_id IN ({ph}) ORDER BY updated_at DESC",
                [d["id"] for d in docs],
            ).fetchall()
        ]

    mismatches = detect_mismatches(conn, cd, merchant_name)
    checklist = compute_case_evidence_checklist(conn, cd)
    timeline = calculate_case_timeline(cd)
    proc = get_procedure(cd["route"])

    # Activity history (case + linked payment)
    if payment:
        audit_rows = [
            dict(r)
            for r in conn.execute(
                """
                SELECT * FROM audit_log
                WHERE (entity_type = 'case' AND entity_id = ?)
                   OR (entity_type = 'payment' AND entity_id = ?)
                ORDER BY created_at ASC
                """,
                (case_id, payment["id"]),
            ).fetchall()
        ]
    else:
        audit_rows = [
            dict(r)
            for r in conn.execute(
                """
                SELECT * FROM audit_log
                WHERE entity_type = 'case' AND entity_id = ?
                ORDER BY created_at ASC
                """,
                (case_id,),
            ).fetchall()
        ]

    generated_at = utc_now_iso()
    report_id = f"rpt_{uuid.uuid4().hex[:12]}"
    file_ref = f"praman_evidence_pack_{case_id}_{uuid.uuid4().hex[:8]}.pdf"
    settings.reports_dir.mkdir(parents=True, exist_ok=True)
    out_path = (settings.reports_dir / file_ref).resolve()
    if settings.reports_dir.resolve() not in out_path.parents:
        raise ValueError("Invalid report output path")

    st = _styles()
    doc = SimpleDocTemplate(
        str(out_path),
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=18 * mm,
        bottomMargin=18 * mm,
        title=f"Praman Evidence Pack — {case_id}",
        author="Praman (Independent Concept Prototype)",
    )

    story: List[Any] = []

    # --- PAGE 1: COVER PAGE ---
    cover_box = Table(
        [
            [
                Paragraph("PRAMAN  |  MERCHANT DOCUMENTATION PACK", st["cover_kicker"]),
            ],
            [
                Paragraph("Structured Evidence Pack<br/>for Merchant Review", st["cover_title"]),
            ],
            [
                Paragraph(
                    f"Organised transaction record, supporting document inventory, mismatch summary, "
                    f"and source-backed process timeline prepared for <b>{_esc(merchant_name)}</b>.",
                    st["cover_sub"],
                ),
            ],
        ],
        colWidths=[174 * mm],
    )
    cover_box.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), NAVY),
                ("TOPPADDING", (0, 0), (0, 0), 22),
                ("BOTTOMPADDING", (0, -1), (0, -1), 24),
                ("LEFTPADDING", (0, 0), (-1, -1), 16),
                ("RIGHTPADDING", (0, 0), (-1, -1), 16),
                ("LINEABOVE", (0, 0), (-1, 0), 3, CYAN),
            ]
        )
    )
    story.append(cover_box)
    story.append(Spacer(1, 14))

    story.append(
        _styled_table(
            [
                ["Case Reference", Paragraph(_esc(case_id), st["body"])],
                ["Report Reference", Paragraph(_esc(report_id), st["body"])],
                ["Merchant / Business Name", Paragraph(f"{_esc(merchant_name)} ({_esc(merchant_category)})", st["body"])],
                ["Generation Date (UTC)", Paragraph(_esc(generated_at), st["body"])],
                ["Process Classification", Paragraph(_esc(proc["process_name"]), st["body"])],
                ["Case Status", Paragraph(_esc(cd["status"].replace("_", " ")), st["body"])],
                ["Notice Reference", Paragraph(_esc(cd.get("notice_reference") or "Not provided"), st["body"])],
                ["Holding Entity", Paragraph(_esc(cd.get("holding_entity") or "Not provided"), st["body"])],
                ["Checklist Summary", Paragraph(_esc(checklist["summary_label"]), st["body"])],
                ["Data Mode", Paragraph("Demo mode — sample fictional records", st["body"])],
            ],
            col_widths=[62 * mm, 112 * mm],
            header=False,
        )
    )
    story.append(Spacer(1, 14))

    story.append(
        Paragraph(
            "<b>Important Disclaimer:</b> "
            + _esc(GENERAL_LEGAL_DISCLAIMER)
            + " This report is an organisational summary prepared for merchant review only. "
            "It does NOT guarantee acceptance by any bank, police authority, or court, does NOT "
            "unfreeze bank accounts or release held funds, and does NOT decide whether a payment is lawful or fraudulent.",
            st["warn"],
        )
    )
    story.append(
        Paragraph(
            "<b>Prototype Disclosure:</b> Independent concept prototype created as a portfolio project. "
            "Demo data only — not affiliated with any bank, payment app, NPCI, or government authority.",
            st["small"],
        )
    )
    story.append(Spacer(1, 10))
    story.append(
        Paragraph(
            "<b>Origin Labels Used Throughout This Pack:</b> "
            "<i>[Merchant-provided]</i> entered or uploaded by the merchant; "
            "<i>[AI-extracted]</i> parsed by a configured external AI model; "
            "<i>[Pre-recorded sample analysis]</i> deterministic sample fixture matched by SHA-256 (not processed by AI); "
            "<i>[System-calculated]</i> derived deterministically from stored records and configured official rules.",
            st["body"],
        )
    )

    story.append(PageBreak())

    # --- SECTION 1: PAYMENT DETAILS ---
    story.append(Paragraph("1. Payment Details", st["section"]))
    if payment:
        flag_reasons = json.loads(payment.get("flag_reasons_json") or "[]")
        reason_str = ", ".join(r.get("code", "") for r in flag_reasons) if flag_reasons else "None"
        story.append(
            _styled_table(
                [
                    ["Payment ID", _esc(payment["id"])],
                    ["UPI Reference", _esc(payment["upi_ref"])],
                    ["Amount (INR)", f"INR {int(payment['amount_paise']) / 100:,.2f}"],
                    ["Paid At (UTC)", _esc(payment["paid_at"])],
                    ["Payer Identifier (Masked)", _esc(payment["payer_hint_masked"])],
                    ["Payment Status", _esc(payment["payment_status"])],
                    ["Record Source", _esc(payment["source"])],
                    ["Documentation Suggestion", f"Worth a quick note ({_esc(reason_str)})" if payment["flagged"] else "No rule triggered"],
                    ["Data Origin", "System-calculated / stored demo ledger"],
                ],
                col_widths=[62 * mm, 112 * mm],
                header=False,
            )
        )
    else:
        story.append(
            Paragraph(
                "No confirmed payment is currently linked to this case. Confirm a match in Praman before sharing this pack.",
                st["body"],
            )
        )

    # --- SECTION 2: MERCHANT-ENTERED NOTES ---
    story.append(Paragraph("2. Merchant-Entered Transaction Notes [Merchant-provided]", st["section"]))
    if notes:
        note_rows = [["Created (UTC)", "Category Chips", "Note Text", "Timing Flag"]]
        for n in notes:
            chips = ", ".join(json.loads(n.get("chips_json") or "[]")) or "—"
            note_rows.append(
                [
                    _esc(n["created_at"]),
                    _esc(chips),
                    Paragraph(_esc(n.get("text") or "—"), st["body"]),
                    "Added later (>24h)" if n.get("is_late") else "Within 24h",
                ]
            )
        story.append(_styled_table(note_rows, [36 * mm, 32 * mm, 78 * mm, 28 * mm]))
    else:
        story.append(Paragraph("No merchant notes recorded for this payment.", st["body"]))

    # --- SECTION 3: SUPPORTING DOCUMENTS & SHA-256 HASHES ---
    story.append(Paragraph("3. Supporting Documents &amp; SHA-256 Integrity Hashes [Merchant-provided]", st["section"]))
    if docs:
        doc_rows = [["Filename", "Type", "Size", "SHA-256 Fingerprint"]]
        for d in docs:
            doc_rows.append(
                [
                    Paragraph(_esc(d["original_name"]), st["body"]),
                    _esc(d["kind"]),
                    f"{int(d['size']):,} B",
                    Paragraph(_esc(d["sha256"]), st["mono"]),
                ]
            )
        story.append(_styled_table(doc_rows, [48 * mm, 20 * mm, 20 * mm, 86 * mm]))
    else:
        story.append(Paragraph("No supporting documents attached.", st["body"]))

    # --- SECTION 4: EXTRACTED FIELDS VS MERCHANT-REVIEWED CORRECTIONS ---
    story.append(Paragraph("4. Extracted Fields &amp; Merchant-Reviewed Corrections", st["section"]))
    if extractions:
        for ex in extractions:
            if ex["is_sample_analysis"]:
                origin_label = "Pre-recorded sample analysis — not processed by an AI model."
            elif ex["provider"] in {"gemini", "openai"}:
                origin_label = f"AI-extracted ({ex['provider']})"
            else:
                origin_label = f"Manual / unextracted ({ex['provider']})"

            story.append(
                Paragraph(
                    f"<b>Document ID:</b> {_esc(ex['document_id'])}  |  <b>Origin:</b> {_esc(origin_label)}  |  "
                    f"<b>Reviewed:</b> {'Yes' if ex['reviewed'] else 'Pending'}",
                    st["tag"],
                )
            )
            raw_fields = json.loads(ex.get("fields_json") or "{}")
            rev_fields = json.loads(ex.get("reviewed_fields_json") or "{}")
            ext_rows = [["Field", f"Extracted Value", "Confidence", "Merchant-Reviewed Value"]]
            all_keys = list(dict.fromkeys(list(raw_fields.keys()) + list(rev_fields.keys())))
            for k in all_keys:
                raw_obj = raw_fields.get(k) if isinstance(raw_fields.get(k), dict) else {}
                raw_val = str(raw_obj.get("value", "") or "—")
                conf = raw_obj.get("confidence")
                conf_str = f"{int(round(float(conf) * 100))}%" if isinstance(conf, (int, float)) else "—"
                rev_val = str(rev_fields.get(k) or "—") if k in rev_fields else "Not reviewed"
                ext_rows.append(
                    [
                        Paragraph(_esc(FIELD_LABEL_MAP.get(k, k.replace("_", " ").title())), st["body"]),
                        Paragraph(_esc(raw_val), st["body"]),
                        conf_str,
                        Paragraph(_esc(rev_val), st["body"]),
                    ]
                )
            story.append(_styled_table(ext_rows, [36 * mm, 56 * mm, 22 * mm, 60 * mm]))
            story.append(Spacer(1, 6))
    else:
        story.append(Paragraph("No document analysis or extraction records exist for this case.", st["body"]))

    # --- SECTION 5: POSSIBLE MISMATCHES ---
    story.append(Paragraph("5. Possible Mismatches [System-calculated]", st["section"]))
    if mismatches:
        mm_rows = [["Issue", "Expected Value (Source)", "Found Value (Source)"]]
        for m in mismatches:
            mm_rows.append(
                [
                    Paragraph(_esc(m["title"]), st["body"]),
                    Paragraph(f"{_esc(m['expected_value'])}<br/><font color='#64748B' size='7'>{_esc(m['expected_source'])}</font>", st["body"]),
                    Paragraph(f"{_esc(m['found_value'])}<br/><font color='#64748B' size='7'>{_esc(m['found_source'])}</font>", st["body"]),
                ]
            )
        story.append(_styled_table(mm_rows, [56 * mm, 59 * mm, 59 * mm]))
    else:
        story.append(Paragraph("No deterministic mismatches detected across linked records.", st["body"]))

    # --- SECTION 6: EVIDENCE CHECKLIST ---
    story.append(Paragraph(f"6. Evidence Checklist — {_esc(checklist['summary_label'])} [System-calculated]", st["section"]))
    chk_rows = [["Checklist Item", "Status", "Notes"]]
    for item in checklist["items"]:
        status_txt = (
            "Not applicable" if not item["applicable"] else ("Present" if item["present"] else "Missing")
        )
        chk_rows.append(
            [_esc(item["label"]), status_txt, Paragraph(_esc(item["detail"]), st["body"])]
        )
    story.append(_styled_table(chk_rows, [50 * mm, 28 * mm, 96 * mm]))
    story.append(Paragraph(_esc(checklist["disclaimer"]), st["small"]))

    # --- SECTION 7: APPLICABLE OFFICIAL PROCESS & TIMELINE ---
    story.append(Paragraph("7. Applicable Official Process &amp; Source-Backed Timeline [System-calculated]", st["section"]))
    story.append(
        _styled_table(
            [
                ["Process Name", Paragraph(_esc(timeline["process_name"]), st["body"])],
                ["Verification Status", Paragraph(_esc(timeline["verification_status"]), st["body"])],
                ["Effective Date", Paragraph(_esc(timeline.get("effective_date") or "Needs confirmation"), st["body"])],
                ["Official Source", Paragraph(_esc(timeline["source_title"]), st["body"])],
                ["Section / Reference", Paragraph(_esc(timeline.get("relevant_section") or "—"), st["body"])],
                ["Source URL", Paragraph(_esc(timeline.get("source_url") or "—"), st["body"])],
                ["Last Verified", Paragraph(_esc(timeline.get("last_verified_date") or "—"), st["body"])],
            ],
            col_widths=[50 * mm, 124 * mm],
            header=False,
        )
    )
    story.append(Spacer(1, 5))
    for w in timeline["warnings"]:
        story.append(Paragraph(_esc(w), st["warn"]))

    tl_rows = [["Milestone", "Target Date", "Status", "Source / Conditions"]]
    for m in timeline["milestones"]:
        status_label = m["status"] + (" (Conditional)" if m.get("conditional") else "")
        tl_rows.append(
            [
                Paragraph(_esc(m["label"]), st["body"]),
                Paragraph(_esc(m.get("due_at") or "Unavailable"), st["small"]),
                Paragraph(_esc(status_label), st["small"]),
                Paragraph(_esc(m["source_note"]), st["small"]),
            ]
        )
    story.append(_styled_table(tl_rows, [45 * mm, 22 * mm, 33 * mm, 74 * mm]))

    # --- SECTION 8: ACTIVITY HISTORY ---
    story.append(Paragraph("8. Recorded Activity History [System-calculated audit log]", st["section"]))
    if audit_rows:
        aud_table = [["Timestamp (UTC)", "Entity", "Action", "Summary"]]
        for a in audit_rows[-25:]:
            aud_table.append(
                [
                    Paragraph(_esc(a["created_at"]), st["small"]),
                    Paragraph(_esc(a["entity_type"]), st["small"]),
                    Paragraph(_esc(a["action"]), st["small"]),
                    Paragraph(_esc(a.get("details_json") or "{}"), st["small"]),
                ]
            )
        story.append(_styled_table(aud_table, [35 * mm, 18 * mm, 41 * mm, 80 * mm]))
    else:
        story.append(Paragraph("No activity log entries recorded.", st["body"]))

    story.append(Spacer(1, 10))
    story.append(HRFlowable(width="100%", thickness=0.5, color=BORDER, spaceAfter=6))
    story.append(Paragraph(_esc(GENERAL_LEGAL_DISCLAIMER), st["small"]))

    doc.build(story, onFirstPage=_draw_footer, onLaterPages=_draw_footer)

    pdf_bytes = out_path.read_bytes()
    pdf_sha256 = hashlib.sha256(pdf_bytes).hexdigest()
    pdf_size = len(pdf_bytes)

    conn.execute(
        """
        INSERT INTO reports (id, case_id, file_reference, generated_at, sha256, size)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (report_id, case_id, file_ref, generated_at, pdf_sha256, pdf_size),
    )

    return {
        "id": report_id,
        "case_id": case_id,
        "file_reference": file_ref,
        "generated_at": generated_at,
        "sha256": pdf_sha256,
        "size": pdf_size,
    }


def resolve_safe_report_path(file_reference: str, settings: Settings) -> Path:
    if "/" in file_reference or "\\" in file_reference or ".." in file_reference:
        raise ValueError("Invalid report reference")
    target = (settings.reports_dir / file_reference).resolve()
    if settings.reports_dir.resolve() not in target.parents:
        raise ValueError("Invalid report reference")
    return target
