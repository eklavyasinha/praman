from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import List

from dotenv import load_dotenv

BACKEND_ROOT = Path(__file__).resolve().parent.parent
REPO_ROOT = BACKEND_ROOT.parent

# Load optional .env files without failing when absent
load_dotenv(REPO_ROOT / ".env", override=False)
load_dotenv(BACKEND_ROOT / ".env", override=False)


def _resolve_data_dir() -> Path:
    raw = (os.getenv("PRAMAN_DATA_DIR") or os.getenv("SABOOT_DATA_DIR") or "data").strip() or "data"
    p = Path(raw)
    return p if p.is_absolute() else (BACKEND_ROOT / p).resolve()


@dataclass(frozen=True)
class Settings:
    data_dir: Path = field(default_factory=_resolve_data_dir)
    sample_docs_dir: Path = field(default_factory=lambda: (BACKEND_ROOT / "sample_docs").resolve())
    cors_origins: List[str] = field(
        default_factory=lambda: [
            o.strip()
            for o in (
                os.getenv("PRAMAN_CORS_ORIGINS")
                or os.getenv(
                    "SABOOT_CORS_ORIGINS",
                    "http://127.0.0.1:5173,http://localhost:5173",
                )
            ).split(",")
            if o.strip()
        ]
    )
    ai_provider: str = field(
        default_factory=lambda: (
            os.getenv("PRAMAN_AI_PROVIDER") or os.getenv("SABOOT_AI_PROVIDER") or "none"
        ).strip().lower()
        or "none"
    )
    ai_api_key: str = field(
        default_factory=lambda: (
            os.getenv("PRAMAN_AI_API_KEY") or os.getenv("SABOOT_AI_API_KEY") or ""
        ).strip()
    )
    ai_model: str = field(
        default_factory=lambda: (
            os.getenv("PRAMAN_AI_MODEL") or os.getenv("SABOOT_AI_MODEL") or ""
        ).strip()
    )
    turso_database_url: str = field(
        default_factory=lambda: (os.getenv("TURSO_DATABASE_URL") or "").strip()
    )
    turso_auth_token: str = field(
        default_factory=lambda: (os.getenv("TURSO_AUTH_TOKEN") or "").strip()
    )
    blob_read_write_token: str = field(
        default_factory=lambda: (os.getenv("BLOB_READ_WRITE_TOKEN") or "").strip()
    )
    blob_store_id: str = field(
        default_factory=lambda: (os.getenv("BLOB_STORE_ID") or "").strip()
    )
    ai_timeout_seconds: float = 20.0
    max_upload_bytes: int = 5 * 1024 * 1024  # 5 MB
    max_files_per_record: int = 5
    default_page_size: int = 20
    max_page_size: int = 50
    note_max_length: int = 140
    late_note_hours: int = 24

    @property
    def db_path(self) -> Path:
        return self.data_dir / "praman.db"

    @property
    def uploads_dir(self) -> Path:
        return self.data_dir / "uploads"

    @property
    def reports_dir(self) -> Path:
        return self.data_dir / "reports"

    @property
    def use_turso(self) -> bool:
        return bool(self.turso_database_url and self.turso_auth_token)

    @property
    def use_blob(self) -> bool:
        return bool(self.blob_read_write_token or self.blob_store_id)

    @property
    def ai_configured(self) -> bool:
        return self.ai_provider in {"gemini", "openai"} and bool(self.ai_api_key)

    @property
    def ai_provider_label(self) -> str:
        if self.ai_provider == "gemini" and self.ai_api_key:
            return "Google Gemini API"
        if self.ai_provider == "openai" and self.ai_api_key:
            return "OpenAI API"
        return "None (offline demo/manual mode)"


def get_settings() -> Settings:
    return Settings()


def ensure_directories(settings: Settings) -> None:
    if os.getenv("VERCEL"):
        # Vercel serverless filesystem outside /tmp is read-only; cloud storage uses Turso + Vercel Blob.
        return
    settings.sample_docs_dir.mkdir(parents=True, exist_ok=True)
    if not settings.use_turso:
        settings.data_dir.mkdir(parents=True, exist_ok=True)
    if not settings.use_blob:
        settings.uploads_dir.mkdir(parents=True, exist_ok=True)
        settings.reports_dir.mkdir(parents=True, exist_ok=True)
