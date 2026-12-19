from __future__ import annotations

import base64
import os
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator, List, Optional, Sequence, Tuple, Union

import httpx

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


def _turso_env() -> Tuple[str, str]:
    url = (os.getenv("TURSO_DATABASE_URL") or "").strip()
    token = (os.getenv("TURSO_AUTH_TOKEN") or "").strip()
    return url, token


def _normalize_turso_http_url(url: str) -> str:
    clean = url.strip().rstrip("/")
    if clean.startswith("libsql://"):
        clean = "https://" + clean[len("libsql://"):]
    return clean


def _encode_hrana_arg(value: Any) -> dict:
    if value is None:
        return {"type": "null"}
    if isinstance(value, bool):
        return {"type": "integer", "value": "1" if value else "0"}
    if isinstance(value, int):
        return {"type": "integer", "value": str(value)}
    if isinstance(value, float):
        return {"type": "float", "value": value}
    if isinstance(value, (bytes, bytearray, memoryview)):
        return {"type": "blob", "base64": base64.b64encode(bytes(value)).decode("ascii")}
    return {"type": "text", "value": str(value)}


def _decode_hrana_cell(cell: dict) -> Any:
    ctype = cell.get("type")
    if ctype == "null" or ctype is None:
        return None
    if ctype == "integer":
        return int(cell["value"])
    if ctype == "float":
        return float(cell["value"])
    if ctype == "blob":
        return base64.b64decode(cell.get("base64") or "")
    return cell.get("value")


def _split_sql_statements(script: str) -> List[str]:
    stmts: List[str] = []
    buf: List[str] = []
    in_single = False
    in_double = False
    in_line_comment = False
    i = 0
    n = len(script)
    while i < n:
        ch = script[i]
        nxt = script[i + 1] if i + 1 < n else ""
        if in_line_comment:
            if ch == "\n":
                in_line_comment = False
                buf.append(ch)
            i += 1
            continue
        if not in_single and not in_double and ch == "-" and nxt == "-":
            in_line_comment = True
            i += 2
            continue
        if ch == "'" and not in_double:
            in_single = not in_single
            buf.append(ch)
            i += 1
            continue
        if ch == '"' and not in_single:
            in_double = not in_double
            buf.append(ch)
            i += 1
            continue
        if ch == ";" and not in_single and not in_double:
            stmt = "".join(buf).strip()
            if stmt:
                stmts.append(stmt)
            buf = []
            i += 1
            continue
        buf.append(ch)
        i += 1
    tail = "".join(buf).strip()
    if tail:
        stmts.append(tail)
    return stmts


class TursoRow:
    """Minimal sqlite3.Row-compatible mapping/sequence wrapper for Hrana rows."""

    __slots__ = ("_cols", "_col_map", "_values")

    def __init__(self, cols: List[str], values: List[Any]):
        self._cols = cols
        self._col_map = {name: idx for idx, name in enumerate(cols)}
        self._values = values

    def keys(self) -> List[str]:
        return list(self._cols)

    def __getitem__(self, key: Union[int, str]) -> Any:
        if isinstance(key, str):
            return self._values[self._col_map[key]]
        return self._values[key]

    def __iter__(self) -> Iterator[Any]:
        return iter(self._values)

    def __len__(self) -> int:
        return len(self._values)


class TursoCursor:
    def __init__(self, rows: List[TursoRow], rowcount: int = 0):
        self._rows = rows
        self._idx = 0
        self.rowcount = rowcount

    def fetchone(self) -> Optional[TursoRow]:
        if self._idx >= len(self._rows):
            return None
        row = self._rows[self._idx]
        self._idx += 1
        return row

    def fetchall(self) -> List[TursoRow]:
        rem = self._rows[self._idx:]
        self._idx = len(self._rows)
        return rem


class TursoConnection:
    """Pure-HTTPS Turso Hrana v2 pipeline adapter compatible with Praman's sqlite3 usage."""

    def __init__(self, database_url: str, auth_token: str, timeout: float = 20.0):
        self._base_url = _normalize_turso_http_url(database_url)
        self._endpoint = f"{self._base_url}/v2/pipeline"
        self._headers = {
            "Authorization": f"Bearer {auth_token}",
            "Content-Type": "application/json",
        }
        self._client = httpx.Client(timeout=timeout)
        self._baton: Optional[str] = None
        self._in_tx = False

    def _pipeline(self, requests: List[dict]) -> List[dict]:
        payload: dict = {"requests": requests}
        if self._baton:
            payload["baton"] = self._baton
        resp = self._client.post(self._endpoint, headers=self._headers, json=payload)
        resp.raise_for_status()
        body = resp.json()
        self._baton = body.get("baton")
        results = body.get("results") or []
        for item in results:
            if item.get("type") == "error":
                err = item.get("error") or {}
                msg = err.get("message") or "Turso SQL execution failed"
                if "UNIQUE constraint" in msg or "FOREIGN KEY constraint" in msg or "CHECK constraint" in msg:
                    raise sqlite3.IntegrityError(msg)
                raise sqlite3.OperationalError(msg)
        return results

    def _parse_execute_result(self, result_item: dict) -> TursoCursor:
        inner = (result_item.get("response") or {}).get("result") or {}
        cols = [str(c.get("name") or "") for c in (inner.get("cols") or [])]
        raw_rows = inner.get("rows") or []
        rows = [TursoRow(cols, [_decode_hrana_cell(cell) for cell in r]) for r in raw_rows]
        affected = int(inner.get("affected_row_count") or 0)
        return TursoCursor(rows, rowcount=affected)

    def begin(self) -> None:
        if not self._in_tx:
            self._pipeline(
                [
                    {"type": "execute", "stmt": {"sql": "PRAGMA foreign_keys = ON"}},
                    {"type": "execute", "stmt": {"sql": "BEGIN"}},
                ]
            )
            self._in_tx = True

    def execute(self, sql: str, params: Sequence[Any] = ()) -> TursoCursor:
        stmt: dict = {"sql": sql}
        if params:
            stmt["args"] = [_encode_hrana_arg(v) for v in params]
        results = self._pipeline([{"type": "execute", "stmt": stmt}])
        return self._parse_execute_result(results[0])

    def executemany(self, sql: str, seq_of_params: Sequence[Sequence[Any]]) -> TursoCursor:
        items = list(seq_of_params)
        if not items:
            return TursoCursor([], rowcount=0)
        reqs = [
            {"type": "execute", "stmt": {"sql": sql, "args": [_encode_hrana_arg(v) for v in params]}}
            for params in items
        ]
        results = self._pipeline(reqs)
        affected = sum(int(((r.get("response") or {}).get("result") or {}).get("affected_row_count") or 0) for r in results)
        return TursoCursor([], rowcount=affected)

    def executescript(self, script: str) -> None:
        stmts = _split_sql_statements(script)
        if not stmts:
            return
        reqs = [{"type": "execute", "stmt": {"sql": s}} for s in stmts]
        self._pipeline(reqs)

    def commit(self) -> None:
        if self._in_tx:
            self._pipeline([{"type": "execute", "stmt": {"sql": "COMMIT"}}])
            self._in_tx = False

    def rollback(self) -> None:
        if self._in_tx and self._baton:
            try:
                self._pipeline([{"type": "execute", "stmt": {"sql": "ROLLBACK"}}])
            except Exception:
                pass
            finally:
                self._in_tx = False

    def close(self) -> None:
        if self._baton:
            try:
                self._client.post(
                    self._endpoint,
                    headers=self._headers,
                    json={"baton": self._baton, "requests": [{"type": "close"}]},
                )
            except Exception:
                pass
            self._baton = None
        self._client.close()


def connect_db(db_path: Path) -> Union[sqlite3.Connection, TursoConnection]:
    turso_url, turso_token = _turso_env()
    if turso_url and turso_token:
        return TursoConnection(turso_url, turso_token)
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
        if isinstance(conn, sqlite3.Connection):
            conn.commit()
    finally:
        conn.close()


@contextmanager
def db_session(db_path: Path) -> Iterator[Union[sqlite3.Connection, TursoConnection]]:
    conn = connect_db(db_path)
    try:
        if isinstance(conn, TursoConnection):
            conn.begin()
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()
