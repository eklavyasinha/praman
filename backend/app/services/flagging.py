from __future__ import annotations

import json
import math
import sqlite3
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

from app.config_data.flagging_rules import FLAG_REASON_DESCRIPTIONS, FLAGGING_CONFIG

IST = timezone(timedelta(hours=5, minutes=30))


def parse_iso_utc(ts: str) -> datetime:
    cleaned = ts.strip()
    if cleaned.endswith("Z"):
        cleaned = cleaned[:-1] + "+00:00"
    dt = datetime.fromisoformat(cleaned)
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def compute_percentile(values: List[int], percentile: float) -> Optional[float]:
    """Linear-interpolated percentile (nearest-rank fallback for 1 item)."""
    if not values:
        return None
    sorted_vals = sorted(values)
    n = len(sorted_vals)
    if n == 1:
        return float(sorted_vals[0])
    rank = (percentile / 100.0) * (n - 1)
    low = math.floor(rank)
    high = math.ceil(rank)
    if low == high:
        return float(sorted_vals[int(rank)])
    weight = rank - low
    return sorted_vals[low] * (1.0 - weight) + sorted_vals[high] * weight


def evaluate_payment_rules(
    amount_paise: int,
    paid_at_iso: str,
    payer_hint_masked: str,
    prior_payments: List[Dict[str, Any]],
    manual_flag: bool = False,
    config: Optional[Dict[str, Any]] = None,
) -> Tuple[bool, List[Dict[str, Any]]]:
    """
    Evaluate deterministic record-keeping suggestion rules for a single payment.
    `prior_payments` should contain other payments for the same merchant occurring
    at or before `paid_at_iso` (excluding the payment being evaluated).
    Returns (flagged, list_of_reason_objects).
    """
    cfg = config or FLAGGING_CONFIG
    paid_dt = parse_iso_utc(paid_at_iso)
    reasons: List[Dict[str, Any]] = []

    # Rule 1: Rolling 60-day amount comparison (p95 only when >=30 prior txns exist)
    window_start = paid_dt - timedelta(days=int(cfg["rolling_history_days"]))
    rolling_amounts = [
        int(p["amount_paise"])
        for p in prior_payments
        if window_start <= parse_iso_utc(p["paid_at"]) <= paid_dt
    ]
    min_hist = int(cfg["min_history_for_percentile"])
    if len(rolling_amounts) >= min_hist:
        p95 = compute_percentile(rolling_amounts, float(cfg["percentile"]))
        if p95 is not None and amount_paise > p95:
            reasons.append(
                {
                    "code": "AMOUNT_ABOVE_P95",
                    "description": FLAG_REASON_DESCRIPTIONS["AMOUNT_ABOVE_P95"],
                    "details": {
                        "prior_count": len(rolling_amounts),
                        "p95_paise": int(round(p95)),
                        "amount_paise": amount_paise,
                    },
                }
            )
    else:
        baseline = int(cfg["insufficient_history_demo_amount_paise"])
        if amount_paise > baseline:
            reasons.append(
                {
                    "code": "AMOUNT_ABOVE_DEMO_BASELINE",
                    "description": FLAG_REASON_DESCRIPTIONS["AMOUNT_ABOVE_DEMO_BASELINE"],
                    "details": {
                        "prior_count": len(rolling_amounts),
                        "min_required_for_p95": min_hist,
                        "demo_baseline_paise": baseline,
                        "amount_paise": amount_paise,
                    },
                }
            )

    # Rule 2: Outside operating hours in IST
    local_dt = paid_dt.astimezone(IST)
    start_h = int(cfg["operating_hours_start_hour_ist"])
    end_h = int(cfg["operating_hours_end_hour_ist"])
    if local_dt.hour < start_h or local_dt.hour >= end_h:
        reasons.append(
            {
                "code": "OUTSIDE_OPERATING_HOURS",
                "description": FLAG_REASON_DESCRIPTIONS["OUTSIDE_OPERATING_HOURS"],
                "details": {
                    "local_time_ist": local_dt.strftime("%H:%M"),
                    "configured_hours": f"{start_h:02d}:00-{end_h:02d}:00 IST",
                },
            }
        )

    # Rule 3: Repeated masked payer reference in short window (inclusive of current)
    payer_win = paid_dt - timedelta(hours=int(cfg["repeated_payer_window_hours"]))
    same_payer_count = 1 + sum(
        1
        for p in prior_payments
        if p.get("payer_hint_masked") == payer_hint_masked
        and payer_win <= parse_iso_utc(p["paid_at"]) <= paid_dt
    )
    if same_payer_count >= int(cfg["repeated_payer_min_count"]):
        reasons.append(
            {
                "code": "REPEATED_PAYER_SHORT_WINDOW",
                "description": FLAG_REASON_DESCRIPTIONS["REPEATED_PAYER_SHORT_WINDOW"],
                "details": {
                    "count_in_window": same_payer_count,
                    "window_hours": int(cfg["repeated_payer_window_hours"]),
                },
            }
        )

    # Rule 4: Repeated identical amount in short window (inclusive of current)
    amt_win = paid_dt - timedelta(hours=int(cfg["repeated_amount_window_hours"]))
    same_amt_count = 1 + sum(
        1
        for p in prior_payments
        if int(p["amount_paise"]) == amount_paise
        and amt_win <= parse_iso_utc(p["paid_at"]) <= paid_dt
    )
    if same_amt_count >= int(cfg["repeated_amount_min_count"]):
        reasons.append(
            {
                "code": "REPEATED_AMOUNT_SHORT_WINDOW",
                "description": FLAG_REASON_DESCRIPTIONS["REPEATED_AMOUNT_SHORT_WINDOW"],
                "details": {
                    "count_in_window": same_amt_count,
                    "window_hours": int(cfg["repeated_amount_window_hours"]),
                    "amount_paise": amount_paise,
                },
            }
        )

    # Rule 5: Manual merchant mark
    if manual_flag:
        reasons.append(
            {
                "code": "MANUAL_MARK",
                "description": FLAG_REASON_DESCRIPTIONS["MANUAL_MARK"],
                "details": {},
            }
        )

    return (len(reasons) > 0, reasons)


def recompute_all_merchant_flags(conn: sqlite3.Connection, merchant_id: str) -> int:
    """Recompute flags chronologically for all payments of a merchant without N+1 queries."""
    rows = conn.execute(
        """
        SELECT id, amount_paise, paid_at, payer_hint_masked, manual_flag
        FROM payments
        WHERE merchant_id = ?
        ORDER BY paid_at ASC, id ASC
        """,
        (merchant_id,),
    ).fetchall()

    prior: List[Dict[str, Any]] = []
    updates: List[Tuple[int, str, str]] = []
    flagged_count = 0

    for row in rows:
        item = dict(row)
        flagged, reasons = evaluate_payment_rules(
            amount_paise=int(item["amount_paise"]),
            paid_at_iso=item["paid_at"],
            payer_hint_masked=item["payer_hint_masked"],
            prior_payments=prior,
            manual_flag=bool(item["manual_flag"]),
        )
        if flagged:
            flagged_count += 1
        updates.append((1 if flagged else 0, json.dumps(reasons, ensure_ascii=False), item["id"]))
        prior.append(item)

    conn.executemany(
        "UPDATE payments SET flagged = ?, flag_reasons_json = ? WHERE id = ?",
        updates,
    )
    return flagged_count


def recompute_single_payment_flag(conn: sqlite3.Connection, merchant_id: str, payment_id: str) -> Dict[str, Any]:
    """Recompute flag for a single payment (e.g., after manual toggle or simulation)."""
    row = conn.execute(
        """
        SELECT id, amount_paise, paid_at, payer_hint_masked, manual_flag
        FROM payments
        WHERE id = ? AND merchant_id = ?
        """,
        (payment_id, merchant_id),
    ).fetchone()
    if row is None:
        raise ValueError("Payment not found")

    prior_rows = conn.execute(
        """
        SELECT id, amount_paise, paid_at, payer_hint_masked
        FROM payments
        WHERE merchant_id = ? AND id != ? AND paid_at <= ?
        ORDER BY paid_at ASC
        """,
        (merchant_id, payment_id, row["paid_at"]),
    ).fetchall()
    prior = [dict(r) for r in prior_rows]

    flagged, reasons = evaluate_payment_rules(
        amount_paise=int(row["amount_paise"]),
        paid_at_iso=row["paid_at"],
        payer_hint_masked=row["payer_hint_masked"],
        prior_payments=prior,
        manual_flag=bool(row["manual_flag"]),
    )
    conn.execute(
        "UPDATE payments SET flagged = ?, flag_reasons_json = ? WHERE id = ?",
        (1 if flagged else 0, json.dumps(reasons, ensure_ascii=False), payment_id),
    )
    return {"flagged": flagged, "reasons": reasons}
