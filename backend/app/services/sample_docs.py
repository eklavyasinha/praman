from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, List, Optional


def load_sample_manifest(sample_docs_dir: Path) -> List[Dict[str, Any]]:
    manifest_path = sample_docs_dir / "manifest.json"
    if not manifest_path.exists():
        return []
    data = json.loads(manifest_path.read_text(encoding="utf-8"))
    return data.get("samples", [])


def find_sample_by_id(sample_docs_dir: Path, sample_id: str) -> Optional[Dict[str, Any]]:
    for item in load_sample_manifest(sample_docs_dir):
        if item.get("sample_id") == sample_id:
            return item
    return None


def find_sample_by_sha256(sample_docs_dir: Path, sha256_hex: str) -> Optional[Dict[str, Any]]:
    needle = sha256_hex.strip().lower()
    for item in load_sample_manifest(sample_docs_dir):
        if str(item.get("sha256", "")).strip().lower() == needle:
            return item
    return None
