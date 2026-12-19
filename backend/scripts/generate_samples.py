"""
Generate deterministic bundled sample PDF documents and manifest.json for Praman.
Run once via: backend/.venv/bin/python backend/scripts/generate_samples.py
"""
from __future__ import annotations

import hashlib
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import HRFlowable, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

BACKEND_DIR = Path(__file__).resolve().parent.parent
SAMPLE_DIR = BACKEND_DIR / "sample_docs"
SAMPLE_DIR.mkdir(parents=True, exist_ok=True)


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def _styles():
    base = getSampleStyleSheet()
    title = ParagraphStyle(
        "DocTitle",
        parent=base["Heading1"],
        fontSize=15,
        textColor=colors.HexColor("#0F172A"),
        spaceAfter=4,
    )
    subtitle = ParagraphStyle(
        "DocSubtitle",
        parent=base["Normal"],
        fontSize=9,
        textColor=colors.HexColor("#475569"),
        spaceAfter=10,
    )
    banner = ParagraphStyle(
        "Banner",
        parent=base["Normal"],
        fontSize=9,
        textColor=colors.HexColor("#92400E"),
        backColor=colors.HexColor("#FEF3C7"),
        borderPadding=6,
        spaceAfter=12,
    )
    heading = ParagraphStyle(
        "Heading",
        parent=base["Heading2"],
        fontSize=11,
        textColor=colors.HexColor("#0F172A"),
        spaceBefore=10,
        spaceAfter=4,
    )
    body = ParagraphStyle(
        "Body",
        parent=base["Normal"],
        fontSize=9.5,
        leading=14,
        textColor=colors.HexColor("#1E293B"),
        spaceAfter=6,
    )
    small = ParagraphStyle(
        "Small",
        parent=base["Normal"],
        fontSize=8,
        leading=11,
        textColor=colors.HexColor("#64748B"),
    )
    return {"title": title, "subtitle": subtitle, "banner": banner, "heading": heading, "body": body, "small": small}


def _kv_table(rows: List[List[str]]) -> Table:
    tbl = Table(rows, colWidths=[58 * mm, 112 * mm])
    tbl.setStyle(
        TableStyle(
            [
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("FONTNAME", (1, 0), (1, -1), "Helvetica"),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("TEXTCOLOR", (0, 0), (0, -1), colors.HexColor("#334155")),
                ("TEXTCOLOR", (1, 0), (1, -1), colors.HexColor("#0F172A")),
                ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#F8FAFC")),
                ("BOX", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                ("INNERGRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#E2E8F0")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
                ("RIGHTPADDING", (0, 0), (-1, -1), 8),
            ]
        )
    )
    return tbl


def build_police_hold_notice(path: Path, hold_date: str, notice_date: str, deadline_date: str) -> None:
    s = _styles()
    doc = SimpleDocTemplate(
        str(path),
        pagesize=A4,
        leftMargin=20 * mm,
        rightMargin=20 * mm,
        topMargin=18 * mm,
        bottomMargin=18 * mm,
        title="Sample Police-Linked Hold Notice (Fictional Demo)",
        author="Praman Demo Generator",
    )
    story = [
        Paragraph(
            "<b>FICTIONAL SAMPLE DOCUMENT — DEMO DATA ONLY.</b> Not an official police notice or NCRP communication.",
            s["banner"],
        ),
        Paragraph("Sample Cyber Crime Cell — Sector 14 (Fictional)", s["title"]),
        Paragraph("Notice of Temporary Lien / Hold Reference under NCRP-CFCFRMS", s["subtitle"]),
        HRFlowable(width="100%", thickness=0.8, color=colors.HexColor("#CBD5E1"), spaceAfter=10),
        _kv_table(
            [
                ["Notice Reference", "DEMO-NCRP-2026-0419"],
                ["Issuing Entity", "Sample Cyber Crime Cell, Sector 14 (Fictional Demo)"],
                ["Notice Date", notice_date],
                ["Reported Hold / Lien Date", hold_date],
                ["Merchant / Business Name", "Sample Mobile Store"],
                ["Complaint Portal", "National Cybercrime Reporting Portal (NCRP-CFCFRMS)"],
                ["Disputed Amount", "INR 24,999.00"],
                ["UPI Reference", "UPI20261217904521"],
                ["Stated Response Window", f"Submit supporting documents via bank branch before {deadline_date}"],
            ]
        ),
        Paragraph("Summary of Communication", s["heading"]),
        Paragraph(
            "This fictional sample notice illustrates an investigating-authority-linked hold communicated "
            "through the NCRP-CFCFRMS Grievance Redressal Mechanism (1930 cybercrime helpline acknowledgement). "
            "A temporary lien/hold has been marked on the referenced amount pending verification of the "
            "underlying sale transaction. No conclusion regarding guilt or fraud has been made.",
            s["body"],
        ),
        Paragraph("Illustrative Documentation Requested", s["heading"]),
        Paragraph(
            "1. Copy of the sales bill or GST/retail invoice showing item description and amount.<br/>"
            "2. Payment receipt containing the UPI reference number.<br/>"
            "3. Merchant note describing the goods or services supplied.<br/>"
            "4. Handover, delivery, or pickup acknowledgement, if applicable.",
            s["body"],
        ),
        Spacer(1, 14),
        HRFlowable(width="100%", thickness=0.5, color=colors.HexColor("#E2E8F0"), spaceAfter=6),
        Paragraph(
            "Generated strictly as fictional test data for Praman (independent concept prototype). "
            "Do not submit this document to any bank or authority.",
            s["small"],
        ),
    ]
    doc.build(story)


def build_rbi_debit_hold_notice(path: Path, hold_date: str, notice_date: str, deadline_date: str) -> None:
    s = _styles()
    doc = SimpleDocTemplate(
        str(path),
        pagesize=A4,
        leftMargin=20 * mm,
        rightMargin=20 * mm,
        topMargin=18 * mm,
        bottomMargin=18 * mm,
        title="Sample Bank-Initiated Debit Hold Notice (Fictional Demo)",
        author="Praman Demo Generator",
    )
    story = [
        Paragraph(
            "<b>FICTIONAL SAMPLE DOCUMENT — DEMO DATA ONLY.</b> Not an official bank communication.",
            s["banner"],
        ),
        Paragraph("Sample National Bank — Nodal Monitoring Desk (Fictional)", s["title"]),
        Paragraph("Intimation of Bank-Initiated Temporary Debit Hold", s["subtitle"]),
        HRFlowable(width="100%", thickness=0.8, color=colors.HexColor("#CBD5E1"), spaceAfter=10),
        _kv_table(
            [
                ["Notice Reference", "DEMO-SNB-DH-2026-0882"],
                ["Issuing Entity", "Sample National Bank (Fictional Demo)"],
                ["Notice Date", notice_date],
                ["Debit Hold Date", hold_date],
                ["Merchant / Business Name", "Sample Mobile Store"],
                ["Hold Category", "Bank-initiated debit hold (Enhanced Due Diligence review)"],
                ["Regulatory Framework Referenced", "RBI (Commercial Banks - Know Your Customer) Second Amendment Directions, 2026"],
                ["Disputed Amount", "INR 18,500.00"],
                ["UPI Reference", "Not specified in this bank alert"],
                ["Explanation Window", f"7 calendar days from hold date (target: {deadline_date})"],
            ]
        ),
        Paragraph("Reason for Intimation", s["heading"]),
        Paragraph(
            "Our automated transaction monitoring system placed a temporary bank-initiated debit hold of "
            "INR 18,500.00 on your merchant account pending routine Enhanced Due Diligence (EDD) review. "
            "This notice references the Reserve Bank of India (Commercial Banks - Know Your Customer) "
            "Second Amendment Directions, 2026 (circular RBI/2026-27/311, dated 27 November 2026), which "
            "takes mandatory effect from 1 July 2027 unless adopted earlier by the bank.",
            s["body"],
        ),
        Paragraph("What You Can Provide", s["heading"]),
        Paragraph(
            "Please share an explanation confirming the commercial purpose of the transaction along with "
            "supporting invoice, item details, and delivery confirmation. Note that this fictional notice "
            "intentionally omits the UPI reference to demonstrate possible-match verification and mismatch review.",
            s["body"],
        ),
        Spacer(1, 14),
        HRFlowable(width="100%", thickness=0.5, color=colors.HexColor("#E2E8F0"), spaceAfter=6),
        Paragraph(
            "Generated strictly as fictional test data for Praman (independent concept prototype). "
            "Do not submit this document to any bank or authority.",
            s["small"],
        ),
    ]
    doc.build(story)


def build_sample_invoice(path: Path, invoice_date: str) -> None:
    s = _styles()
    doc = SimpleDocTemplate(
        str(path),
        pagesize=A4,
        leftMargin=20 * mm,
        rightMargin=20 * mm,
        topMargin=18 * mm,
        bottomMargin=18 * mm,
        title="Sample Retail Invoice — Sample Mobile Store (Fictional Demo)",
        author="Praman Demo Generator",
    )
    items = Table(
        [
            ["Item Description", "Qty", "Unit Price", "Line Total"],
            ["NovaPhone 5G (128 GB, Midnight Slate) — Fictional Model", "1", "INR 24,999.00", "INR 24,999.00"],
            ["", "", "Total (incl. demo tax)", "INR 24,999.00"],
        ],
        colWidths=[88 * mm, 16 * mm, 33 * mm, 33 * mm],
    )
    items.setStyle(
        TableStyle(
            [
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTNAME", (2, 2), (-1, 2), "Helvetica-Bold"),
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0F172A")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("BACKGROUND", (0, 1), (-1, -1), colors.HexColor("#F8FAFC")),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("TOPPADDING", (0, 0), (-1, -1), 7),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
                ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                ("ALIGN", (1, 0), (-1, -1), "RIGHT"),
            ]
        )
    )
    story = [
        Paragraph(
            "<b>FICTIONAL SAMPLE INVOICE — DEMO DATA ONLY.</b>",
            s["banner"],
        ),
        Paragraph("Sample Mobile Store", s["title"]),
        Paragraph("Shop 12, Demo Market Road, Sample City — GSTIN: 00AAAAA0000A1Z5 (Fictional)", s["subtitle"]),
        HRFlowable(width="100%", thickness=0.8, color=colors.HexColor("#CBD5E1"), spaceAfter=10),
        _kv_table(
            [
                ["Invoice Number", "SMS-INV-2026-1042"],
                ["Invoice Date", invoice_date],
                ["Payment Mode", "UPI (Demo Reference)"],
                ["UPI Reference", "UPI20261217904521"],
                ["Customer Ref (Masked)", "ra*****@okaxis"],
            ]
        ),
        Spacer(1, 12),
        items,
        Spacer(1, 10),
        Paragraph(
            "Counter handover completed at Sample Mobile Store. Fictional IMEI: 000000000000000 (placeholder).",
            s["body"],
        ),
        Spacer(1, 16),
        Paragraph(
            "Generated strictly as fictional test data for Praman.",
            s["small"],
        ),
    ]
    doc.build(story)


def main() -> None:
    # Deterministic anchor dates tied to 2026-12-17 / 2026-12-19 for clean demo storytelling
    # Matches the seeded payment dates in seed.py
    police_hold_date = "2026-12-18"
    police_notice_date = "2026-12-19"
    police_deadline_date = "2026-12-26"

    rbi_hold_date = "2026-12-15"
    rbi_notice_date = "2026-12-16"
    rbi_deadline_date = "2026-12-22"

    invoice_date = "2026-12-17"

    police_path = SAMPLE_DIR / "sample_police_hold_notice.pdf"
    rbi_path = SAMPLE_DIR / "sample_rbi_debit_hold_notice.pdf"
    invoice_path = SAMPLE_DIR / "sample_invoice_phone.pdf"

    build_police_hold_notice(police_path, police_hold_date, police_notice_date, police_deadline_date)
    build_rbi_debit_hold_notice(rbi_path, rbi_hold_date, rbi_notice_date, rbi_deadline_date)
    build_sample_invoice(invoice_path, invoice_date)

    manifest: Dict[str, Any] = {
        "generated_note": "Deterministic fictional sample documents for Praman demo fallback (SHA-256 matched).",
        "samples": [
            {
                "sample_id": "sample_police_hold",
                "kind": "notice",
                "title": "Sample police-linked hold notice (NCRP-CFCFRMS)",
                "filename": police_path.name,
                "mime": "application/pdf",
                "size": police_path.stat().st_size,
                "sha256": _sha256_file(police_path),
                "description": (
                    "Fictional Cyber Crime Cell lien notice referencing UPI20261217904521 (INR 24,999.00). "
                    "Maps to Route A (MHA/I4C NCRP-CFCFRMS SOP)."
                ),
                "prerecorded_analysis": {
                    "fields": {
                        "document_type": {
                            "value": "Police / investigating-authority-linked hold notice",
                            "confidence": 0.94,
                            "source_ref": "Page 1, Header & Summary",
                        },
                        "notice_date": {
                            "value": police_notice_date,
                            "confidence": 0.97,
                            "source_ref": "Page 1, Details Table (Notice Date)",
                        },
                        "hold_date": {
                            "value": police_hold_date,
                            "confidence": 0.95,
                            "source_ref": "Page 1, Details Table (Reported Hold / Lien Date)",
                        },
                        "amount": {
                            "value": "24999.00",
                            "confidence": 0.98,
                            "source_ref": "Page 1, Details Table (Disputed Amount)",
                        },
                        "upi_ref": {
                            "value": "UPI20261217904521",
                            "confidence": 0.97,
                            "source_ref": "Page 1, Details Table (UPI Reference)",
                        },
                        "invoice_number": {
                            "value": "",
                            "confidence": 0.0,
                            "source_ref": "Not present in notice",
                        },
                        "merchant_name": {
                            "value": "Sample Mobile Store",
                            "confidence": 0.96,
                            "source_ref": "Page 1, Details Table (Merchant / Business Name)",
                        },
                        "issuing_entity": {
                            "value": "Sample Cyber Crime Cell, Sector 14 (Fictional Demo)",
                            "confidence": 0.95,
                            "source_ref": "Page 1, Details Table (Issuing Entity)",
                        },
                        "notice_reference": {
                            "value": "DEMO-NCRP-2026-0419",
                            "confidence": 0.96,
                            "source_ref": "Page 1, Details Table (Notice Reference)",
                        },
                        "stated_deadline": {
                            "value": police_deadline_date,
                            "confidence": 0.86,
                            "source_ref": "Page 1, Details Table (Stated Response Window)",
                        },
                    },
                    "warnings": [
                        "Pre-recorded sample analysis — not processed by an AI model.",
                        "Verify every extracted value against the PDF before confirming.",
                    ],
                },
            },
            {
                "sample_id": "sample_rbi_debit_hold",
                "kind": "notice",
                "title": "Sample bank-initiated debit hold notice (RBI 2026)",
                "filename": rbi_path.name,
                "mime": "application/pdf",
                "size": rbi_path.stat().st_size,
                "sha256": _sha256_file(rbi_path),
                "description": (
                    "Fictional bank debit-hold intimation for INR 18,500.00 referencing the RBI KYC "
                    "Second Amendment Directions, 2026 (effective 1 July 2027). Intentionally omits UPI ref "
                    "to demonstrate possible-match review."
                ),
                "prerecorded_analysis": {
                    "fields": {
                        "document_type": {
                            "value": "Bank-initiated debit hold intimation (RBI KYC Directions 2026)",
                            "confidence": 0.93,
                            "source_ref": "Page 1, Header & Reason for Intimation",
                        },
                        "notice_date": {
                            "value": rbi_notice_date,
                            "confidence": 0.96,
                            "source_ref": "Page 1, Details Table (Notice Date)",
                        },
                        "hold_date": {
                            "value": rbi_hold_date,
                            "confidence": 0.95,
                            "source_ref": "Page 1, Details Table (Debit Hold Date)",
                        },
                        "amount": {
                            "value": "18500.00",
                            "confidence": 0.97,
                            "source_ref": "Page 1, Details Table (Disputed Amount)",
                        },
                        "upi_ref": {
                            "value": "",
                            "confidence": 0.0,
                            "source_ref": "Not specified in notice",
                        },
                        "invoice_number": {
                            "value": "",
                            "confidence": 0.0,
                            "source_ref": "Not present in notice",
                        },
                        "merchant_name": {
                            "value": "Sample Mobile Store",
                            "confidence": 0.95,
                            "source_ref": "Page 1, Details Table (Merchant / Business Name)",
                        },
                        "issuing_entity": {
                            "value": "Sample National Bank (Fictional Demo)",
                            "confidence": 0.95,
                            "source_ref": "Page 1, Details Table (Issuing Entity)",
                        },
                        "notice_reference": {
                            "value": "DEMO-SNB-DH-2026-0882",
                            "confidence": 0.96,
                            "source_ref": "Page 1, Details Table (Notice Reference)",
                        },
                        "stated_deadline": {
                            "value": rbi_deadline_date,
                            "confidence": 0.88,
                            "source_ref": "Page 1, Details Table (Explanation Window)",
                        },
                    },
                    "warnings": [
                        "Pre-recorded sample analysis — not processed by an AI model.",
                        "UPI reference is missing in this notice; possible matches must be manually confirmed.",
                        "Verify whether your bank has early-adopted the 2026 RBI Directions (mandatory from 1 July 2027).",
                    ],
                },
            },
            {
                "sample_id": "sample_invoice_phone",
                "kind": "invoice",
                "title": "Sample retail invoice — NovaPhone 5G (INR 24,999)",
                "filename": invoice_path.name,
                "mime": "application/pdf",
                "size": invoice_path.stat().st_size,
                "sha256": _sha256_file(invoice_path),
                "description": "Fictional retail bill for Sample Mobile Store matching UPI20261217904521.",
                "prerecorded_analysis": {
                    "fields": {
                        "document_type": {
                            "value": "Retail sales invoice",
                            "confidence": 0.96,
                            "source_ref": "Page 1, Header",
                        },
                        "notice_date": {
                            "value": invoice_date,
                            "confidence": 0.97,
                            "source_ref": "Page 1, Invoice Date",
                        },
                        "hold_date": {
                            "value": "",
                            "confidence": 0.0,
                            "source_ref": "Not applicable",
                        },
                        "amount": {
                            "value": "24999.00",
                            "confidence": 0.98,
                            "source_ref": "Page 1, Total Row",
                        },
                        "upi_ref": {
                            "value": "UPI20261217904521",
                            "confidence": 0.97,
                            "source_ref": "Page 1, UPI Reference",
                        },
                        "invoice_number": {
                            "value": "SMS-INV-2026-1042",
                            "confidence": 0.98,
                            "source_ref": "Page 1, Invoice Number",
                        },
                        "merchant_name": {
                            "value": "Sample Mobile Store",
                            "confidence": 0.98,
                            "source_ref": "Page 1, Title",
                        },
                        "issuing_entity": {
                            "value": "Sample Mobile Store",
                            "confidence": 0.95,
                            "source_ref": "Page 1, Title",
                        },
                        "notice_reference": {
                            "value": "",
                            "confidence": 0.0,
                            "source_ref": "Not applicable",
                        },
                        "stated_deadline": {
                            "value": "",
                            "confidence": 0.0,
                            "source_ref": "Not applicable",
                        },
                    },
                    "warnings": [
                        "Pre-recorded sample analysis — not processed by an AI model.",
                    ],
                },
            },
        ],
    }

    (SAMPLE_DIR / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"Generated {len(manifest['samples'])} sample PDFs in {SAMPLE_DIR}")
    for s in manifest["samples"]:
        print(f"  - {s['filename']} ({s['size']} bytes) sha256={s['sha256'][:16]}...")


if __name__ == "__main__":
    main()
