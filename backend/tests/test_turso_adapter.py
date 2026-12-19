from __future__ import annotations

import json
import sqlite3
from unittest.mock import MagicMock

from app.db import (
    TursoConnection,
    TursoRow,
    _decode_hrana_cell,
    _encode_hrana_arg,
    _normalize_turso_http_url,
    _split_sql_statements,
)


def test_turso_url_and_arg_codecs():
    assert _normalize_turso_http_url("libsql://my-db.turso.io/") == "https://my-db.turso.io"
    assert _encode_hrana_arg(None) == {"type": "null"}
    assert _encode_hrana_arg(True) == {"type": "integer", "value": "1"}
    assert _encode_hrana_arg(2499900) == {"type": "integer", "value": "2499900"}
    assert _encode_hrana_arg(3.5) == {"type": "float", "value": 3.5}
    assert _encode_hrana_arg("UPI123") == {"type": "text", "value": "UPI123"}
    assert _decode_hrana_cell({"type": "integer", "value": "42"}) == 42
    assert _decode_hrana_cell({"type": "text", "value": "ok"}) == "ok"
    assert _decode_hrana_cell({"type": "null"}) is None


def test_sql_script_splitter_respects_quotes_and_comments():
    script = """
    -- comment with semicolon; ignored
    CREATE TABLE t (id TEXT PRIMARY KEY, note TEXT DEFAULT 'a;b');
    INSERT INTO t VALUES ('1', 'hello; world');
    """
    stmts = _split_sql_statements(script)
    assert len(stmts) == 2
    assert stmts[0].startswith("CREATE TABLE t")
    assert "'hello; world'" in stmts[1]


def test_turso_row_and_pipeline_transaction():
    row = TursoRow(["id", "amount_paise"], ["pay_1", 2499900])
    assert row["id"] == "pay_1"
    assert row[1] == 2499900
    assert dict(row) == {"id": "pay_1", "amount_paise": 2499900}

    conn = TursoConnection("libsql://example.turso.io", "fake-token")
    sent_payloads = []

    def fake_post(url, headers=None, json=None):
        sent_payloads.append(json)
        resp = MagicMock()
        resp.raise_for_status.return_value = None
        if json["requests"][0].get("stmt", {}).get("sql", "").startswith("SELECT"):
            resp.json.return_value = {
                "baton": "b1",
                "results": [
                    {
                        "type": "ok",
                        "response": {
                            "type": "execute",
                            "result": {
                                "cols": [{"name": "cnt"}],
                                "rows": [[{"type": "integer", "value": "60"}]],
                                "affected_row_count": 0,
                            },
                        },
                    }
                ],
            }
        else:
            resp.json.return_value = {
                "baton": "b1",
                "results": [{"type": "ok"} for _ in json["requests"]],
            }
        return resp

    conn._client.post = fake_post  # type: ignore[method-assign]
    conn.begin()
    cur = conn.execute("SELECT COUNT(*) AS cnt FROM payments WHERE merchant_id = ?", ("mer_1",))
    assert cur.fetchone()["cnt"] == 60
    conn.commit()
    conn.close()

    assert sent_payloads[0]["requests"][0]["stmt"]["sql"] == "PRAGMA foreign_keys = ON"
    assert sent_payloads[0]["requests"][1]["stmt"]["sql"] == "BEGIN"
    assert sent_payloads[1]["baton"] == "b1"
    assert sent_payloads[2]["requests"][0]["stmt"]["sql"] == "COMMIT"
    assert sent_payloads[3]["requests"][0]["type"] == "close"


def test_turso_integrity_error_mapping():
    conn = TursoConnection("https://example.turso.io", "fake-token")

    def fake_post(url, headers=None, json=None):
        resp = MagicMock()
        resp.raise_for_status.return_value = None
        resp.json.return_value = {
            "baton": None,
            "results": [{"type": "error", "error": {"message": "UNIQUE constraint failed: payments.upi_ref"}}],
        }
        return resp

    conn._client.post = fake_post  # type: ignore[method-assign]
    try:
        conn.execute("INSERT INTO payments (upi_ref) VALUES (?)", ("dup",))
        assert False, "Expected sqlite3.IntegrityError"
    except sqlite3.IntegrityError:
        pass
    finally:
        conn.close()
