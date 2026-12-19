from __future__ import annotations

from typing import Any, Dict, List, Tuple

ROUTE_A_PHRASES: List[Tuple[str, int]] = [
    ("ncrp-cfcfrms", 4),
    ("ncrp", 3),
    ("cfcfrms", 3),
    ("cyber crime", 3),
    ("cyber cell", 3),
    ("investigating officer", 3),
    ("investigating-authority", 3),
    ("national cybercrime reporting portal", 4),
    ("1930", 2),
    ("lien", 1),
    ("police", 2),
    ("bnss", 2),
    ("section 106", 3),
    ("grievance redressal module", 2),
]

ROUTE_B_PHRASES: List[Tuple[str, int]] = [
    ("second amendment directions, 2026", 5),
    ("rbi/2026-27/311", 5),
    ("bank-initiated debit hold", 4),
    ("debit hold", 3),
    ("know your customer", 2),
    ("money mule", 3),
    ("enhanced due diligence", 2),
    ("jurisdictional police authority", 2),
    ("reserve bank of india", 2),
    ("nodal monitoring desk", 2),
    ("1 july 2027", 2),
]


def classify_notice_text(text: str) -> Dict[str, Any]:
    """
    Deterministic notice classification based on phrase matching inside untrusted text.
    Never forces Route A or Route B when the document is ambiguous or sparse.
    """
    normalized = " ".join((text or "").lower().split())
    if len(normalized) < 25:
        return {
            "suggested_route": "UNKNOWN",
            "confidence": "LOW",
            "matched_phrases": [],
            "reason": (
                "Insufficient readable text in this document (for example, an image scan without OCR). "
                "Please select the applicable process manually after confirming with your bank."
            ),
            "ambiguous": True,
        }

    score_a = 0
    hits_a: List[str] = []
    for phrase, weight in ROUTE_A_PHRASES:
        if phrase in normalized:
            score_a += weight
            hits_a.append(phrase)

    score_b = 0
    hits_b: List[str] = []
    for phrase, weight in ROUTE_B_PHRASES:
        if phrase in normalized:
            score_b += weight
            hits_b.append(phrase)

    # Refuse to guess when both routes match closely or neither clears threshold
    if score_a < 3 and score_b < 3:
        return {
            "suggested_route": "UNKNOWN",
            "confidence": "LOW",
            "matched_phrases": sorted(set(hits_a + hits_b)),
            "reason": (
                "No strong regulatory or authority phrases were matched. "
                "Confirm the notice type with your bank before selecting a process."
            ),
            "ambiguous": True,
        }

    # Check ambiguity when both A and B appear significantly
    if score_a >= 3 and score_b >= 3:
        diff = abs(score_a - score_b)
        if diff <= 3:
            return {
                "suggested_route": "UNKNOWN",
                "confidence": "LOW",
                "matched_phrases": sorted(set(hits_a + hits_b)),
                "reason": (
                    "This document contains phrases associated with both police-linked holds (NCRP/CFCFRMS) "
                    "and bank-initiated debit holds (RBI). Praman will not guess — please review and choose."
                ),
                "ambiguous": True,
            }

    if score_a > score_b:
        conf = "HIGH" if score_a >= 8 and score_b <= 2 else "MEDIUM"
        return {
            "suggested_route": "ROUTE_A_MHA_NCRP",
            "confidence": conf,
            "matched_phrases": hits_a,
            "reason": (
                "Matched phrases typically associated with police / investigating-authority-linked "
                "holds under the NCRP-CFCFRMS mechanism. Confirm before continuing."
            ),
            "ambiguous": conf == "MEDIUM",
        }

    conf = "HIGH" if score_b >= 8 and score_a <= 2 else "MEDIUM"
    return {
        "suggested_route": "ROUTE_B_RBI_DEBIT_HOLD",
        "confidence": conf,
        "matched_phrases": hits_b,
        "reason": (
            "Matched phrases typically associated with a bank-initiated debit hold under the "
            "RBI KYC Second Amendment Directions, 2026. Confirm applicability and early adoption with your bank."
        ),
        "ambiguous": conf == "MEDIUM",
    }
