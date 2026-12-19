from __future__ import annotations

import json
import sqlite3
import uuid
from typing import Any, Dict, Optional

from app.db import utc_now_iso


def log_audit(
    conn: sqlite3.Connection,
    entity_type: str,
    entity_id: str,
    action: str,
    details: Optional[Dict[str, Any]] = None,
) -> str:
    audit_id = f"aud_{uuid.uuid4().hex[:12]}"
    conn.execute(
        """
        INSERT INTO audit_log (id, entity_type, entity_id, action, details_json, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (
            audit_id,
            entity_type,
            entity_id,
            action,
            json.dumps(details or {}, ensure_ascii=False),
            utc_now_iso(),
        ),
    )
    return audit_id
