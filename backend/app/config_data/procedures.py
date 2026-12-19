from __future__ import annotations

from typing import Any, Dict

GENERAL_LEGAL_DISCLAIMER = (
    "Praman provides general documentation assistance, not legal advice. "
    "Applicable procedures and timelines depend on the facts, competent authority, "
    "bank, and current regulatory directions. Confirm the relevant process with your "
    "bank or a qualified professional."
)

UNCALCULABLE_DATE_MESSAGE = (
    "Date cannot be calculated reliably from the information provided."
)

ROUTE_C_UNKNOWN_MESSAGE = (
    "We could not reliably identify which process applies. "
    "Please confirm the notice and applicable procedure with your bank."
)

# Official process configurations stored separately from route handlers and calculation logic.
# Verified against primary/official references on 2026-12-19.
PROCEDURES: Dict[str, Dict[str, Any]] = {
    "ROUTE_A_MHA_NCRP": {
        "route": "ROUTE_A_MHA_NCRP",
        "process_name": "MHA / I4C NCRP-CFCFRMS Grievance Process",
        "applicable_entity": "Police / Investigating-Authority-Linked Hold (NCRP / 1930 / CFCFRMS)",
        "effective_date": "2026-01-02",
        "source_title": (
            "Ministry of Home Affairs / Indian Cyber Crime Coordination Centre (I4C) — "
            "Standard Operating Procedure (SOP) for NCRP-CFCFRMS, Custody, Restoration of Money, "
            "and Grievance Redressal"
        ),
        "source_url": "https://cybercrime.gov.in/",
        "supporting_reference_url": "https://www.pib.gov.in/",
        "relevant_section": "Section III, Paragraph 10 (Grievance Redressal Mechanism)",
        "last_verified_date": "2026-12-19",
        "verification_status": "VERIFIED_WITH_VERSION_CAUTION",
        "version_caution": (
            "Public references cite the SOP dated 02 January 2026 alongside later judicial/operational "
            "summaries whose wording varies slightly on whether the 90-day review period runs from the "
            "hold date or the grievance registration date. Confirm the exact applicable SOP version and "
            "starting date with your bank before relying on any date."
        ),
        "applicability_conditions": [
            "Applies to holds/liens reported through the NCRP-CFCFRMS cybercrime reporting mechanism.",
            "The bank performs Customer/Enhanced Due Diligence before submitting a grievance on the GRM.",
            "Does NOT apply automatically to standalone court seizure orders or bank-only KYC holds.",
            "No countdown guarantees automatic release of funds.",
        ],
        "general_steps": [
            "The affected account holder submits a written representation with KYC and transaction proof to their bank.",
            "The bank conducts required checks and due diligence (CDD/EDD).",
            "Where satisfied, the bank logs and uploads the grievance onto the NCRP-CFCFRMS Grievance Redressal Module.",
            "The Investigating Officer (IO) reviews the matter and may verify details with the account holder.",
            "If unresolved within the IO window or declined, the matter may escalate to the District Grievance Officer for review.",
            "The bank acts only on directions issued by the competent authority or court.",
        ],
        "timeline_rules": {
            "bank_submission_days": 7,
            "bank_submission_basis": "7 calendar days from bank receiving the customer's representation/documents.",
            "io_decision_days": 15,
            "io_decision_basis": "15 calendar days from grievance upload to the Investigating Officer (auto-escalation to District Grievance Officer on non-action).",
            "review_request_days": 15,
            "review_request_basis": "15 calendar days from receiving an adverse decision to request District/State review.",
            "conditional_90_day_review": 90,
            "prior_intimation_days": 15,
            "conditional_90_day_note": (
                "Conditional review milestone only — NOT an automatic unfreeze countdown. "
                "Requires confirming the applicable SOP trigger date (hold vs grievance date), "
                "account holder's request, 15-day prior intimation to the investigating agency, "
                "and absence of any lawful continuation direction, objection, court order, or extension."
            ),
        },
        "disclaimer": GENERAL_LEGAL_DISCLAIMER,
    },
    "ROUTE_B_RBI_DEBIT_HOLD": {
        "route": "ROUTE_B_RBI_DEBIT_HOLD",
        "process_name": "RBI Bank-Initiated Debit Hold Directions (2026)",
        "applicable_entity": "Commercial Banks (with parallel directions for SFBs, Payments Banks, RRBs, LABs, UCBs)",
        "effective_date": "2027-07-01",
        "source_title": (
            "Reserve Bank of India (Commercial Banks - Know Your Customer) Second Amendment Directions, 2026 "
            "(RBI/2026-27/311, DoR.AML.REC.No.263/14-01-001/2026-27, dated 27 November 2026)"
        ),
        "source_url": "https://www.rbi.org.in/scripts/bs_circularindexdisplay.aspx?Id=13763",
        "supporting_reference_url": "https://www.rbi.org.in/SCRIPTS/BS_PressReleaseDisplay.aspx?prid=64062",
        "press_release_ref": "RBI Press Release PR-2026-2027/1584",
        "relevant_section": "KYC Second Amendment Directions — Debit Hold SOP & Grievance Redressal Mechanism",
        "last_verified_date": "2026-12-19",
        "verification_status": "VERIFIED_FUTURE_EFFECTIVE_DATE",
        "version_caution": (
            "These directions take mandatory effect on 1 July 2027, unless a bank adopts them earlier. "
            "Confirm whether your bank has early-adopted this SOP. These rules govern bank-initiated "
            "debit holds under the directions, not automatically every police-directed hold."
        ),
        "applicability_conditions": [
            "Mandatory effective date is 1 July 2027 (banks may adopt earlier at their discretion).",
            "Applies to bank-initiated debit holds for suspected money mule / cyber-enabled financial fraud / suspicious transactions under the Directions.",
            "Does not automatically override separate police/court freeze orders.",
            "Removal on the 31st day after police reference applies ONLY if no continuation direction is received AND Enhanced Due Diligence (EDD) is satisfied.",
        ],
        "general_steps": [
            "The bank places a temporary debit hold and promptly notifies the account holder with reasons and explanation instructions.",
            "The account holder has 7 calendar days from the date of the debit hold to submit an explanation and supporting documents.",
            "The bank examines the explanation and decides within 7 calendar days of receiving it.",
            "If the hold continues, the bank reports the matter with reasons to the jurisdictional police authority.",
            "If no continuation direction is received within 30 calendar days from the police reference date, the bank removes the hold on the 31st day provided Enhanced Due Diligence (EDD) is satisfied.",
            "Separately, complaints filed under the bank's grievance redressal mechanism (Nodal Officers) must be acknowledged and resolved within 30 calendar days.",
        ],
        "timeline_rules": {
            "customer_explanation_days": 7,
            "customer_explanation_basis": "7 calendar days from the date of the debit hold.",
            "bank_decision_days": 7,
            "bank_decision_basis": "7 calendar days from the bank receiving the customer's explanation.",
            "police_ref_continuation_days": 30,
            "police_ref_release_day": 31,
            "police_ref_basis": (
                "30 calendar days from the date of reference to the jurisdictional police authority "
                "(31st-day removal applies ONLY if no lawful continuation direction is received AND EDD is satisfied)."
            ),
            "grievance_resolution_days": 30,
            "grievance_resolution_basis": (
                "SEPARATE PROVISION: 30 calendar days from receipt of a complaint under the bank's "
                "Nodal Officer grievance redressal mechanism. Do NOT confuse with the 30-day police-reference rule."
            ),
        },
        "disclaimer": GENERAL_LEGAL_DISCLAIMER,
    },
    "UNKNOWN": {
        "route": "UNKNOWN",
        "process_name": "Information needs verification",
        "applicable_entity": "Unconfirmed holding entity or notice type",
        "effective_date": None,
        "source_title": "No official process confirmed yet",
        "source_url": "",
        "supporting_reference_url": "",
        "relevant_section": "",
        "last_verified_date": "2026-12-19",
        "verification_status": "UNVERIFIED_OR_INSUFFICIENT_INFO",
        "version_caution": ROUTE_C_UNKNOWN_MESSAGE,
        "applicability_conditions": [
            "Upload or select a clearer notice, or confirm the issuing authority directly with your bank.",
            "Praman does not calculate a definitive deadline when the applicable process is uncertain.",
        ],
        "general_steps": [
            "Obtain a clear copy of the hold communication or written reason from your bank branch/app.",
            "Verify whether the hold was placed at the bank's own initiative or on a police/NCRP-CFCFRMS instruction.",
            "Update the notice classification in Praman once confirmed with your bank.",
        ],
        "timeline_rules": {},
        "disclaimer": GENERAL_LEGAL_DISCLAIMER,
    },
}


def get_procedure(route: str) -> Dict[str, Any]:
    return PROCEDURES.get(route, PROCEDURES["UNKNOWN"])
