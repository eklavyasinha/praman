from __future__ import annotations

import io

from pypdf import PdfReader


def test_evidence_pack_pdf_generation_content_and_labels(isolated_env):
    client, _ = isolated_env

    # Complete the golden path steps before generating PDF
    client.post(
        "/api/payments/pay_demo_phone_01/notes",
        json={"text": "NovaPhone 5G sold with retail bill.", "chips": ["Phone"]},
    )
    case_res = client.post("/api/cases/intake/sample", json={"sample_id": "sample_police_hold"})
    cid = case_res.json()["case"]["id"]
    doc_id = case_res.json()["case"]["notice_document_id"]
    client.post(f"/api/cases/{cid}/classify", json={"route": "ROUTE_A_MHA_NCRP", "confirm": True})
    client.put(
        f"/api/cases/{cid}/extraction",
        json={
            "document_id": doc_id,
            "reviewed_fields": {
                "amount": "24999.00",
                "upi_ref": "UPI20261217904521",
                "issuing_entity": "Sample Cyber Crime Cell, Sector 14 (Fictional Demo)",
            },
            "mark_reviewed": True,
        },
    )
    client.post(
        f"/api/cases/{cid}/match",
        json={"payment_id": "pay_demo_phone_01", "action": "confirm"},
    )

    rep_res = client.post(f"/api/cases/{cid}/reports")
    assert rep_res.status_code == 201
    report = rep_res.json()
    assert len(report["sha256"]) == 64
    assert report["size"] > 1000

    dl = client.get(f"/api/reports/{report['id']}/download")
    assert dl.status_code == 200
    assert dl.headers["content-type"] == "application/pdf"
    assert dl.headers["x-content-type-options"] == "nosniff"
    assert dl.content.startswith(b"%PDF-")

    reader = PdfReader(io.BytesIO(dl.content))
    assert len(reader.pages) >= 2
    full_text = "\n".join(page.extract_text() or "" for page in reader.pages)

    # Required content & origin labels
    assert "Sample Mobile Store" in full_text
    assert cid in full_text
    assert "UPI20261217904521" in full_text
    assert "NovaPhone 5G sold with retail bill." in full_text
    assert "Pre-recorded sample analysis" in full_text
    assert "Merchant-provided" in full_text
    assert "System-calculated" in full_text
    assert "of 6 items present" in full_text
    assert "Independent concept prototype" in full_text
    assert "Added later" in full_text

    # Prohibited overclaims must NOT appear (note: disclaimer says "does NOT guarantee", so check specific phrases)
    lower = full_text.lower()
    assert "innocence certificate" not in lower
    assert "legal proof" not in lower
