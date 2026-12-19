from __future__ import annotations

from typing import Any, Dict, List

# Configurable merchant record-keeping suggestion rules.
# IMPORTANT: These are NOT fraud detection thresholds and never block payments.
# They exist solely to suggest "Worth a quick note" for better merchant documentation.
FLAGGING_CONFIG: Dict[str, Any] = {
    "version": "1.0.0",
    "label": "Worth a quick note",
    "rolling_history_days": 60,
    "min_history_for_percentile": 30,
    "percentile": 95,
    # Fallback used ONLY when fewer than `min_history_for_percentile` prior transactions exist.
    # Clearly labeled as a configurable demo baseline rather than a universal risk rule.
    "insufficient_history_demo_amount_paise": 1500000,  # Rs 15,000 demo baseline for a mobile store
    # Operating hours in local IST (+05:30) for Sample Mobile Store: 10:00 to 21:00
    "operating_hours_start_hour_ist": 10,
    "operating_hours_end_hour_ist": 21,
    # Repeat checks within rolling window
    "repeated_payer_window_hours": 4,
    "repeated_payer_min_count": 3,
    "repeated_amount_window_hours": 2,
    "repeated_amount_min_count": 3,
}

NOTE_CHIPS_BY_CATEGORY: Dict[str, List[str]] = {
    "Mobile & Electronics Retail": ["Phone", "Accessory", "Repair", "Recharge", "Other"],
    "default": ["Product", "Service", "Advance", "Refund", "Other"],
}

FLAG_REASON_DESCRIPTIONS: Dict[str, str] = {
    "AMOUNT_ABOVE_P95": "Amount is above this store's rolling 60-day 95th percentile.",
    "AMOUNT_ABOVE_DEMO_BASELINE": (
        "Fewer than 30 prior payments exist, so this uses the store's configurable demo "
        "baseline (Rs 15,000) to suggest keeping a bill."
    ),
    "OUTSIDE_OPERATING_HOURS": "Received outside the store's configured operating hours (10:00 AM - 9:00 PM IST).",
    "REPEATED_PAYER_SHORT_WINDOW": "Same masked payer reference appeared repeatedly within a short window.",
    "REPEATED_AMOUNT_SHORT_WINDOW": "Identical payment amount appeared repeatedly within a short window.",
    "MANUAL_MARK": "Marked manually by the merchant for additional documentation.",
}
