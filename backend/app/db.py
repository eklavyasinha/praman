from __future__ import annotations

import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterator

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS merchants (
    id TEXT PRIMARY KEY,
    business_name TEXT NOT NULL,
    business_category TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY,
    merchant_id TEXT NOT NULL,
    upi_ref TEXT NOT NULL UNIQUE,
    amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
    paid_at TEXT NOT NULL,
    payer_hint_masked TEXT NOT NULL,
    payment_status TEXT NOT NULL DEFAULT 'COMPLETED',
    flagged INTEGER NOT NULL DEFAULT 0,
    manual_flag INTEGER NOT NULL DEFAULT 0,
    flag_reasons_json TEXT NOT NULL DEFAULT '[]',
    source TEXT NOT NULL DEFAULT 'seeded_demo',
    created_at TEXT NOT NULL,
    FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS notes (
    id TEXT PRIMARY KEY,
    payment_id TEXT NOT NULL,
    text TEXT NOT NULL DEFAULT '',
    chips_json TEXT NOT NULL DEFAULT '[]',
    is_late INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (payment_id) REFERENCES payments(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY,
    payment_id TEXT,
    case_id TEXT,
    kind TEXT NOT NULL,
    original_name TEXT NOT NULL,
    stored_name TEXT NOT NULL UNIQUE,
    mime TEXT NOT NULL,
    size INTEGER NOT NULL CHECK (size >= 0),
    sha256 TEXT NOT NULL,
    is_sample INTEGER NOT NULL DEFAULT 0,
    uploaded_at TEXT NOT NULL,
    FOREIGN KEY (payment_id) REFERENCES payments(id) ON DELETE SET NULL,
    FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS extractions (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL,
    provider TEXT NOT NULL,
    is_sample_analysis INTEGER NOT NULL DEFAULT 0,
    fields_json TEXT NOT NULL DEFAULT '{}',
    confidence_json TEXT NOT NULL DEFAULT '{}',
    reviewed_fields_json TEXT NOT NULL DEFAULT '{}',
    reviewed INTEGER NOT NULL DEFAULT 0,
    warnings_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS cases (
    id TEXT PRIMARY KEY,
    merchant_id TEXT NOT NULL,
    route TEXT NOT NULL DEFAULT 'UNKNOWN',
    suggested_route TEXT NOT NULL DEFAULT 'UNKNOWN',
    classification_confirmed INTEGER NOT NULL DEFAULT 0,
    classification_confidence TEXT NOT NULL DEFAULT 'LOW',
    classification_phrases_json TEXT NOT NULL DEFAULT '[]',
    classification_reason TEXT NOT NULL DEFAULT '',
    notice_document_id TEXT,
    holding_entity TEXT,
    hold_date TEXT,
    notice_date TEXT,
    explanation_submitted_date TEXT,
    police_reference_date TEXT,
    grievance_submitted_date TEXT,
    rbi_early_adopted TEXT NOT NULL DEFAULT 'unknown',
    edd_satisfied TEXT NOT NULL DEFAULT 'unknown',
    continuation_direction_received TEXT NOT NULL DEFAULT 'unknown',
    disputed_amount_paise INTEGER,
    notice_reference TEXT,
    payment_id TEXT,
    match_status TEXT NOT NULL DEFAULT 'UNMATCHED',
    rejected_payment_ids_json TEXT NOT NULL DEFAULT '[]',
    checklist_overrides_json TEXT NOT NULL DEFAULT '{}',
    delivery_applicable INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'INTAKE',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE,
    FOREIGN KEY (notice_document_id) REFERENCES documents(id) ON DELETE SET NULL,
    FOREIGN KEY (payment_id) REFERENCES payments(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS case_events (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL,
    event_type TEXT NOT NULL,
    label TEXT NOT NULL,
    due_at TEXT,
    done_at TEXT,
    source_note TEXT NOT NULL DEFAULT '',
    source_url TEXT NOT NULL DEFAULT '',
    provision_key TEXT NOT NULL DEFAULT '',
    conditional INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS audit_log (
    id TEXT PRIMARY KEY,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    action TEXT NOT NULL,
    details_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reports (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL,
    file_reference TEXT NOT NULL UNIQUE,
    generated_at TEXT NOT NULL,
    sha256 TEXT NOT NULL,
    size INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

-- Targeted indexes for actual search, filter, join, and sort paths
CREATE INDEX IF NOT EXISTS idx_payments_merchant_paid_at
    ON payments(merchant_id, paid_at DESC);

CREATE INDEX IF NOT EXISTS idx_payments_upi_ref
    ON payments(upi_ref);

CREATE INDEX IF NOT EXISTS idx_payments_merchant_flagged_paid_at
    ON payments(merchant_id, flagged, paid_at DESC);

CREATE INDEX IF NOT EXISTS idx_documents_payment_id
    ON documents(payment_id);

CREATE INDEX IF NOT EXISTS idx_documents_case_id
    ON documents(case_id);

CREATE INDEX IF NOT EXISTS idx_case_events_case_due_at
    ON case_events(case_id, due_at);

CREATE INDEX IF NOT EXISTS idx_notes_payment_id
    ON notes(payment_id);

CREATE INDEX IF NOT EXISTS idx_extractions_document_id
    ON extractions(document_id);

CREATE INDEX IF NOT EXISTS idx_cases_merchant_updated
    ON cases(merchant_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_entity
    ON audit_log(entity_type, entity_id, created_at DESC);
"""


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def connect_db(db_path: Path) -> sqlite3.Connection:
    conn = sqlite3.connect(str(db_path), timeout=15.0, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode = WAL;")
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA busy_timeout = 5000;")
    return conn


def init_schema(db_path: Path) -> None:
    conn = connect_db(db_path)
    try:
        conn.executescript(SCHEMA_SQL)
        conn.commit()
    finally:
        conn.close()


@contextmanager
def db_session(db_path: Path) -> Iterator[sqlite3.Connection]:
    conn = connect_db(db_path)
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()
