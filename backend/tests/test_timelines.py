from __future__ import annotations

from datetime import date

from app.config_data.procedures import ROUTE_C_UNKNOWN_MESSAGE, UNCALCULABLE_DATE_MESSAGE
from app.services.timeline import calculate_case_timeline


def test_route_a_conditional_90_day_and_missing_date():
    # Missing grievance date -> cannot fabricate definitive deadline
    res_missing = calculate_case_timeline(
        {"route": "ROUTE_A_MHA_NCRP", "hold_date": "2026-12-10"},
        today_override=date(2026, 12, 19),
    )
    bank_rule = next(m for m in res_missing["milestones"] if m["event_type"] == "BANK_SUBMISSION_RULE")
    assert bank_rule["due_at"] is None
    assert UNCALCULABLE_DATE_MESSAGE in bank_rule["source_note"]

    # With grievance date across year boundary (Dec 25 + 15d = Jan 9, +90d = Mar 25)
    res_with = calculate_case_timeline(
        {"route": "ROUTE_A_MHA_NCRP", "grievance_submitted_date": "2026-12-25"},
        today_override=date(2026, 12, 28),
    )
    io = next(m for m in res_with["milestones"] if m["event_type"] == "IO_DECISION_WINDOW")
    assert io["due_at"] == "2027-01-09"
    rev90 = next(m for m in res_with["milestones"] if m["event_type"] == "CONDITIONAL_90_DAY_REVIEW")
    assert rev90["due_at"] == "2027-03-25"
    assert rev90["conditional"] is True
    assert "NOT auto-unfreeze" in rev90["label"]
    assert "automatic unfreeze" in rev90["source_note"].lower()


def test_route_b_future_effective_date_and_separate_30_day_rules():
    # Before 2027-07-01 and early adoption unknown -> applicability caution present & 31st day NOT guaranteed
    pre = calculate_case_timeline(
        {
            "route": "ROUTE_B_RBI_DEBIT_HOLD",
            "hold_date": "2026-12-15",
            "explanation_submitted_date": "2026-12-18",
            "police_reference_date": "2026-12-26",
            "grievance_submitted_date": "2026-12-20",
            "rbi_early_adopted": "unknown",
            "edd_satisfied": "yes",
            "continuation_direction_received": "no",
        },
        today_override=date(2026, 12, 19),
    )
    assert any("1 July 2027" in w for w in pre["warnings"])
    exp = next(m for m in pre["milestones"] if m["event_type"] == "RBI_CUSTOMER_EXPLANATION")
    assert exp["due_at"] == "2026-12-22"
    dec = next(m for m in pre["milestones"] if m["event_type"] == "RBI_BANK_DECISION")
    assert dec["due_at"] == "2026-12-25"
    pol30 = next(m for m in pre["milestones"] if m["event_type"] == "RBI_POLICE_REF_30D_CHECK")
    assert pol30["due_at"] == "2027-01-25"  # Different from grievance date!
    griev30 = next(m for m in pre["milestones"] if m["event_type"] == "RBI_GRIEVANCE_30D_SLA")
    assert griev30["due_at"] == "2027-01-19"
    assert pol30["provision_key"] != griev30["provision_key"]
    assert "SEPARATE" in griev30["label"]
    day31 = next(m for m in pre["milestones"] if m["event_type"] == "RBI_31ST_DAY_REMOVAL")
    assert day31["due_at"] is None  # Because applicability not confirmed before July 2027!

    # Post early-adoption + EDD yes + no continuation -> 31st day calculated cleanly
    adopted = calculate_case_timeline(
        {
            "route": "ROUTE_B_RBI_DEBIT_HOLD",
            "hold_date": "2027-01-15",
            "police_reference_date": "2027-01-31",
            "rbi_early_adopted": "yes",
            "edd_satisfied": "yes",
            "continuation_direction_received": "no",
        },
        today_override=date(2027, 2, 1),
    )
    pol30_a = next(m for m in adopted["milestones"] if m["event_type"] == "RBI_POLICE_REF_30D_CHECK")
    day31_a = next(m for m in adopted["milestones"] if m["event_type"] == "RBI_31ST_DAY_REMOVAL")
    assert pol30_a["due_at"] == "2027-03-02"  # Non-leap Feb has 28 days
    assert day31_a["due_at"] == "2027-03-03"

    # Leap year boundary check (2028)
    leap = calculate_case_timeline(
        {
            "route": "ROUTE_B_RBI_DEBIT_HOLD",
            "hold_date": "2028-02-20",
            "police_reference_date": "2028-02-01",
            "rbi_early_adopted": "no",
            "edd_satisfied": "yes",
            "continuation_direction_received": "no",
        },
        today_override=date(2028, 2, 21),
    )
    pol30_leap = next(m for m in leap["milestones"] if m["event_type"] == "RBI_POLICE_REF_30D_CHECK")
    assert pol30_leap["due_at"] == "2028-03-02"  # Leap Feb has 29 days

    # Continuation direction received -> NO removal date
    blocked = calculate_case_timeline(
        {
            "route": "ROUTE_B_RBI_DEBIT_HOLD",
            "police_reference_date": "2027-07-05",
            "rbi_early_adopted": "yes",
            "edd_satisfied": "yes",
            "continuation_direction_received": "yes",
        },
        today_override=date(2027, 7, 10),
    )
    d31_blocked = next(m for m in blocked["milestones"] if m["event_type"] == "RBI_31ST_DAY_REMOVAL")
    assert d31_blocked["due_at"] is None
    assert d31_blocked["status"] == "BLOCKED"

    # EDD not satisfied -> NO removal date
    edd_no = calculate_case_timeline(
        {
            "route": "ROUTE_B_RBI_DEBIT_HOLD",
            "police_reference_date": "2027-07-05",
            "rbi_early_adopted": "yes",
            "edd_satisfied": "no",
            "continuation_direction_received": "no",
        },
        today_override=date(2027, 7, 10),
    )
    d31_edd = next(m for m in edd_no["milestones"] if m["event_type"] == "RBI_31ST_DAY_REMOVAL")
    assert d31_edd["due_at"] is None
    assert d31_edd["status"] == "BLOCKED"


def test_route_c_unknown_exact_message():
    res = calculate_case_timeline({"route": "UNKNOWN"})
    assert ROUTE_C_UNKNOWN_MESSAGE in res["warnings"]
    assert UNCALCULABLE_DATE_MESSAGE in res["warnings"]
    assert all(m["due_at"] is None for m in res["milestones"])
