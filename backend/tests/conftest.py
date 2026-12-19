from __future__ import annotations

import shutil
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.main import create_app


@pytest.fixture()
def isolated_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    data_dir = tmp_path / "praman_data"
    data_dir.mkdir(parents=True, exist_ok=True)
    monkeypatch.setenv("PRAMAN_DATA_DIR", str(data_dir))
    monkeypatch.setenv("PRAMAN_AI_PROVIDER", "none")
    monkeypatch.setenv("PRAMAN_AI_API_KEY", "")
    app = create_app()
    with TestClient(app) as client:
        yield client, data_dir
    shutil.rmtree(data_dir, ignore_errors=True)
