from __future__ import annotations

import sqlite3
import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

from app.config_data.procedures import (
    GENERAL_LEGAL_DISCLAIMER,
    ROUTE_C_UNKNOWN_MESSAGE,
    UNCALCULABLE_DATE_MESSAGE,
    get_procedure,
)
from app.db import utc_now_iso

RBI_MANDATORY_EFFECTIVE_DATE = date(2027, 7, 1)


def parse_date_strict(raw: Optional[str]) -> Optional[date]:
    if not raw or not isinstance(raw, str):
        return None
    val = raw.strip()
    if len(val) < 10:
        return None
    try:
        return date.fromisoformat(val[:10])
    except ValueError:
        return None


def _status_for_due(due: Optional[date], done_at: Optional[str], today: date) -> str:
    if done_at:
        return "DONE"
    if due is None:
        return "UNCALCULABLE"
    if due < today:
        return "PASSED"
    if due == today:
        return "TODAY"
    if (due - today).days <= 7:
        return "APPROACHING"
    return "UPCOMING"


def calculate_case_timeline(
    case_row: Dict[str, Any],
    today_override: Optional[date] = None,
) -> Dict[str, Any]:
    """
    Pure, deterministic, source-backed regulatory timeline calculator.
    Never invents deadlines when dates, route, or applicability conditions are unclear.
    """
    today = today_override or datetime.now(timezone(timedelta(hours=5, minutes=30))).date()
    route = str(case_row.get("route") or "UNKNOWN")
    proc = get_procedure(route)

    hold_date = parse_date_strict(case_row.get("hold_date"))
    notice_date = parse_date_strict(case_row.get("notice_date"))
    explanation_date = parse_date_strict(case_row.get("explanation_submitted_date"))
    police_ref_date = parse_date_strict(case_row.get("police_reference_date"))
    grievance_date = parse_date_strict(case_row.get("grievance_submitted_date"))
    rbi_early_adopted = str(case_row.get("rbi_early_adopted") or "unknown").lower()
    edd_satisfied = str(case_row.get("edd_satisfied") or "unknown").lower()
    continuation_received = str(case_row.get("continuation_direction_received") or "unknown").lower()

    milestones: List[Dict[str, Any]] = []
    warnings: List[str] = []

    if route == "ROUTE_A_MHA_NCRP":
        rules = proc["timeline_rules"]
        warnings.append(proc["version_caution"])

        if grievance_date is not None:
            io_due = grievance_date + timedelta(days=int(rules["io_decision_days"]))
            milestones.append(
                {
                    "event_type": "BANK_GRIEVANCE_SUBMITTED",
                    "label": "Bank grievance logged on NCRP-CFCFRMS (reference date)",
                    "due_at": grievance_date.isoformat(),
                    "done_at": grievance_date.isoformat(),
                    "status": "DONE",
                    "conditional": False,
                    "provision_key": "mha_grievance_logged",
                    "source_note": (
                        "Start date provided by merchant. Under the SOP, banks have 7 calendar days "
                        "from receiving a complete representation with KYC/docs to submit to CFCFRMS GRM."
                    ),
                    "source_url": proc["source_url"],
                }
            )
            milestones.append(
                {
                    "event_type": "IO_DECISION_WINDOW",
                    "label": "Investigating Officer review window (15 calendar days)",
                    "due_at": io_due.isoformat(),
                    "done_at": None,
                    "status": _status_for_due(io_due, None, today),
                    "conditional": False,
                    "provision_key": "mha_io_15d",
                    "source_note": (
                        f"{rules['io_decision_basis']} Source: {proc['source_title']} — "
                        f"{proc['relevant_section']}."
                    ),
                    "source_url": proc["source_url"],
                }
            )
            # Conditional 90-day review — NEVER an automatic unfreeze countdown
            rev_90 = grievance_date + timedelta(days=int(rules["conditional_90_day_review"]))
            intimation_due = rev_90 - timedelta(days=int(rules["prior_intimation_days"]))
            milestones.append(
                {
                    "event_type": "PRIOR_INTIMATION_CHECK",
                    "label": "Indicative 15-day prior intimation checkpoint (before 90-day review)",
                    "due_at": intimation_due.isoformat(),
                    "done_at": None,
                    "status": _status_for_due(intimation_due, None, today),
                    "conditional": True,
                    "provision_key": "mha_prior_intimation_15d",
                    "source_note": (
                        "Conditional checkpoint only. Requires confirming with the bank which date starts "
                        "the 90-day clock under the applicable SOP version."
                    ),
                    "source_url": proc["source_url"],
                }
            )
            milestones.append(
                {
                    "event_type": "CONDITIONAL_90_DAY_REVIEW",
                    "label": "Conditional 90-day hold review milestone (NOT auto-unfreeze)",
                    "due_at": rev_90.isoformat(),
                    "done_at": None,
                    "status": _status_for_due(rev_90, None, today),
                    "conditional": True,
                    "provision_key": "mha_conditional_90d",
                    "source_note": rules["conditional_90_day_note"],
                    "source_url": proc["source_url"],
                }
            )
        else:
            # Missing grievance date — be honest and never fabricate a definitive 7/15/90 deadline
            milestones.append(
                {
                    "event_type": "BANK_SUBMISSION_RULE",
                    "label": "Bank submission to NCRP-CFCFRMS (7 calendar days from representation)",
                    "due_at": None,
                    "done_at": None,
                    "status": "UNCALCULABLE",
                    "conditional": True,
                    "provision_key": "mha_bank_7d",
                    "source_note": (
                        f"{UNCALCULABLE_DATE_MESSAGE} Record the date your bank received your complete "
                        f"representation or logged the grievance. Rule: {rules['bank_submission_basis']}"
                    ),
                    "source_url": proc["source_url"],
                }
            )
            if hold_date is not None:
                warnings.append(
                    "Hold date is recorded ("
                    + hold_date.isoformat()
                    + "), but because SOP summaries differ on whether the 90-day review runs from "
                    "the hold date or grievance submission date, Praman does not show a guaranteed "
                    "90-day countdown until the bank confirms the applicable start date."
                )
            else:
                warnings.append(UNCALCULABLE_DATE_MESSAGE)

    elif route == "ROUTE_B_RBI_DEBIT_HOLD":
        rules = proc["timeline_rules"]
        is_post_effective = bool(hold_date and hold_date >= RBI_MANDATORY_EFFECTIVE_DATE)
        effective_now = is_post_effective or (rbi_early_adopted == "yes")

        if not effective_now:
            if rbi_early_adopted == "no":
                warnings.append(
                    "You indicated the bank has NOT early-adopted the 27 November 2026 RBI Directions "
                    "(mandatory from 1 July 2027). Dates below are reference timelines only — confirm "
                    "the bank's currently active policy."
                )
            else:
                warnings.append(
                    "Applicability needs confirmation: These RBI Directions take mandatory effect on "
                    "1 July 2027 unless early-adopted by the bank. Confirm early adoption with your bank; "
                    "do not treat timelines below as guaranteed obligations."
                )

        # 1. Customer explanation: 7 calendar days from debit hold date
        if hold_date is not None:
            exp_due = hold_date + timedelta(days=int(rules["customer_explanation_days"]))
            milestones.append(
                {
                    "event_type": "RBI_CUSTOMER_EXPLANATION",
                    "label": "Customer explanation & documents (7 calendar days from hold date)",
                    "due_at": exp_due.isoformat(),
                    "done_at": explanation_date.isoformat() if explanation_date else None,
                    "status": _status_for_due(
                        exp_due,
                        explanation_date.isoformat() if explanation_date else None,
                        today,
                    ),
                    "conditional": not effective_now,
                    "provision_key": "rbi_explanation_7d",
                    "source_note": (
                        f"{rules['customer_explanation_basis']} "
                        f"Source: {proc['source_title']} (effective 2027-07-01 or earlier bank adoption)."
                    ),
                    "source_url": proc["source_url"],
                }
            )
        else:
            milestones.append(
                {
                    "event_type": "RBI_CUSTOMER_EXPLANATION",
                    "label": "Customer explanation & documents (7 calendar days from hold date)",
                    "due_at": None,
                    "done_at": None,
                    "status": "UNCALCULABLE",
                    "conditional": True,
                    "provision_key": "rbi_explanation_7d",
                    "source_note": f"{UNCALCULABLE_DATE_MESSAGE} Provide the debit hold date.",
                    "source_url": proc["source_url"],
                }
            )

        # 2. Bank decision: 7 calendar days from receiving explanation
        if explanation_date is not None:
            dec_due = explanation_date + timedelta(days=int(rules["bank_decision_days"]))
            milestones.append(
                {
                    "event_type": "RBI_BANK_DECISION",
                    "label": "Bank review decision (7 calendar days from explanation receipt)",
                    "due_at": dec_due.isoformat(),
                    "done_at": None,
                    "status": _status_for_due(dec_due, None, today),
                    "conditional": not effective_now,
                    "provision_key": "rbi_bank_decision_7d",
                    "source_note": f"{rules['bank_decision_basis']} Source: RBI/2026-27/311.",
                    "source_url": proc["source_url"],
                }
            )
        else:
            milestones.append(
                {
                    "event_type": "RBI_BANK_DECISION",
                    "label": "Bank review decision (7 calendar days from explanation receipt)",
                    "due_at": None,
                    "done_at": None,
                    "status": "UNCALCULABLE",
                    "conditional": True,
                    "provision_key": "rbi_bank_decision_7d",
                    "source_note": (
                        f"{UNCALCULABLE_DATE_MESSAGE} Enter the date the bank received your explanation."
                    ),
                    "source_url": proc["source_url"],
                }
            )

        # 3. 30-day Police Reference continuation rule (distinct from 30-day grievance rule!)
        if police_ref_date is not None:
            ref_30 = police_ref_date + timedelta(days=int(rules["police_ref_continuation_days"]))
            milestones.append(
                {
                    "event_type": "RBI_POLICE_REF_30D_CHECK",
                    "label": "Police-reference hold-continuation check (30 days from reference — NOT grievance SLA)",
                    "due_at": ref_30.isoformat(),
                    "done_at": None,
                    "status": _status_for_due(ref_30, None, today),
                    "conditional": True,
                    "provision_key": "rbi_police_ref_30d",
                    "source_note": rules["police_ref_basis"],
                    "source_url": proc["source_url"],
                }
            )

            # 31st-day removal applies ONLY if no continuation direction AND EDD satisfied
            if continuation_received == "yes":
                warnings.append(
                    "A continuation direction from authorities is recorded; no guaranteed removal date is shown."
                )
                milestones.append(
                    {
                        "event_type": "RBI_31ST_DAY_REMOVAL",
                        "label": "31st-day hold removal (not applicable — continuation direction received)",
                        "due_at": None,
                        "done_at": None,
                        "status": "BLOCKED",
                        "conditional": True,
                        "provision_key": "rbi_31st_day_removal",
                        "source_note": (
                            "Because a lawful continuation direction was received, Praman does not display "
                            "a removal date. Confirm status with your bank or counsel."
                        ),
                        "source_url": proc["source_url"],
                    }
                )
            elif edd_satisfied == "no":
                warnings.append(
                    "Enhanced Due Diligence (EDD) is not marked satisfied; no guaranteed 31st-day removal date is shown."
                )
                milestones.append(
                    {
                        "event_type": "RBI_31ST_DAY_REMOVAL",
                        "label": "31st-day hold removal (not guaranteed — EDD not satisfied)",
                        "due_at": None,
                        "done_at": None,
                        "status": "BLOCKED",
                        "conditional": True,
                        "provision_key": "rbi_31st_day_removal",
                        "source_note": (
                            "Under RBI/2026-27/311, removal on the 31st day requires BOTH no continuation "
                            "direction AND bank satisfaction with Enhanced Due Diligence."
                        ),
                        "source_url": proc["source_url"],
                    }
                )
            elif edd_satisfied == "yes" and continuation_received == "no" and effective_now:
                day_31 = police_ref_date + timedelta(days=int(rules["police_ref_release_day"]))
                milestones.append(
                    {
                        "event_type": "RBI_31ST_DAY_REMOVAL",
                        "label": "31st-day hold removal milestone (subject to bank EDD records & law)",
                        "due_at": day_31.isoformat(),
                        "done_at": None,
                        "status": _status_for_due(day_31, None, today),
                        "conditional": True,
                        "provision_key": "rbi_31st_day_removal",
                        "source_note": (
                            "Calculated as 31st day from police reference based on your inputs "
                            "(no continuation direction received, EDD satisfied, directions applicable). "
                            "Confirm final status with your bank."
                        ),
                        "source_url": proc["source_url"],
                    }
                )
            else:
                milestones.append(
                    {
                        "event_type": "RBI_31ST_DAY_REMOVAL",
                        "label": "31st-day hold removal (conditions unconfirmed)",
                        "due_at": None,
                        "done_at": None,
                        "status": "UNCALCULABLE",
                        "conditional": True,
                        "provision_key": "rbi_31st_day_removal",
                        "source_note": (
                            "Cannot show a removal date until early-adoption applicability (before 1 July 2027), "
                            "EDD status, and absence of any continuation direction are confirmed."
                        ),
                        "source_url": proc["source_url"],
                    }
                )
        else:
            milestones.append(
                {
                    "event_type": "RBI_POLICE_REF_30D_CHECK",
                    "label": "Police-reference hold-continuation rule (30 days from reference — NOT grievance SLA)",
                    "due_at": None,
                    "done_at": None,
                    "status": "UNCALCULABLE",
                    "conditional": True,
                    "provision_key": "rbi_police_ref_30d",
                    "source_note": (
                        f"{UNCALCULABLE_DATE_MESSAGE} Provide the date the bank reported the hold to "
                        "jurisdictional police (only if the hold was escalated)."
                    ),
                    "source_url": proc["source_url"],
                }
            )

        # 4. SEPARATE 30-day Grievance Redressal SLA
        if grievance_date is not None:
            griev_30 = grievance_date + timedelta(days=int(rules["grievance_resolution_days"]))
            milestones.append(
                {
                    "event_type": "RBI_GRIEVANCE_30D_SLA",
                    "label": "Bank grievance redressal SLA (SEPARATE 30-day complaint rule)",
                    "due_at": griev_30.isoformat(),
                    "done_at": None,
                    "status": _status_for_due(griev_30, None, today),
                    "conditional": not effective_now,
                    "provision_key": "rbi_grievance_30d",
                    "source_note": rules["grievance_resolution_basis"],
                    "source_url": proc["source_url"],
                }
            )
        else:
            milestones.append(
                {
                    "event_type": "RBI_GRIEVANCE_30D_SLA",
                    "label": "Bank grievance redressal SLA (SEPARATE 30-day complaint rule)",
                    "due_at": None,
                    "done_at": None,
                    "status": "UNCALCULABLE",
                    "conditional": True,
                    "provision_key": "rbi_grievance_30d",
                    "source_note": (
                        f"{UNCALCULABLE_DATE_MESSAGE} Record the complaint filing date to track the "
                        "separate Nodal Officer 30-calendar-day resolution rule."
                    ),
                    "source_url": proc["source_url"],
                }
            )

    else:
        warnings.append(ROUTE_C_UNKNOWN_MESSAGE)
        warnings.append(UNCALCULABLE_DATE_MESSAGE)
        milestones.append(
            {
                "event_type": "ROUTE_UNCONFIRMED",
                "label": "Process classification required before calculating dates",
                "due_at": None,
                "done_at": None,
                "status": "UNCALCULABLE",
                "conditional": True,
                "provision_key": "unknown",
                "source_note": f"{ROUTE_C_UNKNOWN_MESSAGE} {UNCALCULABLE_DATE_MESSAGE}",
                "source_url": "",
            }
        )

    return {
        "route": route,
        "process_name": proc["process_name"],
        "verification_status": proc["verification_status"],
        "effective_date": proc["effective_date"],
        "source_title": proc["source_title"],
        "source_url": proc["source_url"],
        "supporting_reference_url": proc.get("supporting_reference_url", ""),
        "relevant_section": proc.get("relevant_section", ""),
        "last_verified_date": proc.get("last_verified_date", ""),
        "applicability_conditions": proc.get("applicability_conditions", []),
        "general_steps": proc.get("general_steps", []),
        "rbi_early_adopted": rbi_early_adopted if route == "ROUTE_B_RBI_DEBIT_HOLD" else None,
        "reference_notice_date": notice_date.isoformat() if notice_date else None,
        "milestones": milestones,
        "warnings": warnings,
        "disclaimer": GENERAL_LEGAL_DISCLAIMER,
    }


def sync_case_events(
    conn: sqlite3.Connection,
    case_id: str,
    today_override: Optional[date] = None,
) -> Dict[str, Any]:
    """Persist computed case timeline events into `case_events` cleanly."""
    row = conn.execute("SELECT * FROM cases WHERE id = ?", (case_id,)).fetchone()
    if row is None:
        raise ValueError("Case not found")
    case_dict = dict(row)
    timeline = calculate_case_timeline(case_dict, today_override=today_override)

    # Preserve any merchant-marked done_at timestamps on matching event_type
    existing_done = {
        r["event_type"]: r["done_at"]
        for r in conn.execute(
            "SELECT event_type, done_at FROM case_events WHERE case_id = ? AND done_at IS NOT NULL",
            (case_id,),
        ).fetchall()
    }

    conn.execute("DELETE FROM case_events WHERE case_id = ?", (case_id,))
    now_iso = utc_now_iso()
    for m in timeline["milestones"]:
        done_val = m["done_at"] or existing_done.get(m["event_type"])
        conn.execute(
            """
            INSERT INTO case_events (
                id, case_id, event_type, label, due_at, done_at,
                source_note, source_url, provision_key, conditional, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                f"evt_{uuid.uuid4().hex[:12]}",
                case_id,
                m["event_type"],
                m["label"],
                m["due_at"],
                done_val,
                m["source_note"],
                m["source_url"],
                m["provision_key"],
                1 if m["conditional"] else 0,
                now_iso,
            ),
        )
    return timeline
