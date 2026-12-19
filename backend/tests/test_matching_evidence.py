from __future__ import annotations


def test_exact_match_and_manual_confirmation_workflow(isolated_env):
    client, _ = isolated_env
    # Police sample notice has exact UPI20261217904521
    case_res = client.post("/api/cases/intake/sample", json={"sample_id": "sample_police_hold"})
    assert case_res.status_code == 201
    cid = case_res.json()["case"]["id"]

    # Never auto-confirmed!
    assert case_res.json()["case"]["payment_id"] is None
    assert case_res.json()["case"]["match_status"] == "UNMATCHED"
    cands = case_res.json()["match_candidates"]
    assert len(cands) >= 1
    assert cands[0]["match_type"] == "EXACT_UPI_REF"
    assert cands[0]["payment"]["id"] == "pay_demo_phone_01"

    # Confirm classification & match
    cls = client.post(f"/api/cases/{cid}/classify", json={"route": "ROUTE_A_MHA_NCRP", "confirm": True})
    assert cls.status_code == 200
    assert cls.json()["case"]["classification_confirmed"] is True

    matched = client.post(
        f"/api/cases/{cid}/match",
        json={"payment_id": "pay_demo_phone_01", "action": "confirm"},
    )
    assert matched.status_code == 200
    assert matched.json()["case"]["payment_id"] == "pay_demo_phone_01"
    assert matched.json()["case"]["match_status"] == "CONFIRMED"

    # Checklist before adding note/invoice
    chk = matched.json()["checklist"]
    assert "of 6 items present" in chk["summary_label"]
    assert chk["present_count"] == 2  # payment_record + notice_copy

    # Add note + edit extracted amount to create a deliberate mismatch
    client.post(
        "/api/payments/pay_demo_phone_01/notes",
        json={"text": "Counter handover of NovaPhone 5G", "chips": ["Phone"]},
    )
    doc_id = matched.json()["case"]["notice_document_id"]
    upd = client.put(
        f"/api/cases/{cid}/extraction",
        json={
            "document_id": doc_id,
            "reviewed_fields": {
                "amount": "25999.00",
                "upi_ref": "UPI20261217904521",
                "merchant_name": "Other Mobile Shop",
            },
            "mark_reviewed": True,
        },
    )
    assert upd.status_code == 200
    mismatches = upd.json()["mismatches"]
    kinds = {m["kind"] for m in mismatches}
    assert "DIFFERENT_AMOUNT" in kinds
    assert "DIFFERENT_BUSINESS_NAME" in kinds
    for m in mismatches:
        assert m["expected_value"]
        assert m["found_value"]
        assert m["expected_source"]
        assert m["found_source"]

    # Needs Attention includes missing evidence
    attn = client.get("/api/needs-attention").json()
    assert attn["counts"]["total"] >= 1


def test_rbi_sample_notice_returns_two_possible_matches_and_missing_ref(isolated_env):
    client, _ = isolated_env
    res = client.post("/api/cases/intake/sample", json={"sample_id": "sample_rbi_debit_hold"})
    assert res.status_code == 201
    detail = res.json()
    cid = detail["case"]["id"]
    assert detail["case"]["suggested_route"] == "ROUTE_B_RBI_DEBIT_HOLD"
    assert detail["case"]["payment_id"] is None

    possible_ids = {c["payment"]["id"] for c in detail["match_candidates"]}
    assert "pay_demo_rbi_01" in possible_ids
    assert "pay_demo_rbi_02" in possible_ids
    assert all(c["match_type"] == "POSSIBLE_AMOUNT_24H" for c in detail["match_candidates"])

    # Missing UPI ref mismatch detected
    assert any(m["kind"] == "MISSING_REFERENCE" for m in detail["mismatches"])

    # Reject one candidate -> it disappears from candidates
    rej = client.post(
        f"/api/cases/{cid}/match",
        json={"payment_id": "pay_demo_rbi_01", "action": "reject"},
    )
    assert rej.status_code == 200
    remaining = {c["payment"]["id"] for c in rej.json()["match_candidates"]}
    assert "pay_demo_rbi_01" not in remaining
    assert "pay_demo_rbi_02" in remaining
