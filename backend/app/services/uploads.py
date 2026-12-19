from __future__ import annotations

import hashlib
import io
import re
import sqlite3
import uuid
from pathlib import Path
from typing import Optional, Tuple

from PIL import Image, UnidentifiedImageError
from pypdf import PdfReader

from app.config import Settings
from app.services.storage import delete_upload, save_upload

ALLOWED_EXTENSIONS = {
    ".pdf": "application/pdf",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
}

ALLOWED_MIMES = {"application/pdf", "image/png", "image/jpeg", "image/jpg"}


class UploadValidationError(ValueError):
    """Raised when an uploaded file fails security or business validation."""


def sanitize_filename(raw_name: Optional[str]) -> str:
    if not raw_name:
        return "document"
    # Drop any directory components (both POSIX and Windows)
    name = raw_name.replace("\\", "/").split("/")[-1]
    # Remove control chars and dangerous punctuation
    name = re.sub(r"[\x00-\x1f\x7f<>:\"|?*]", "_", name).strip()
    if not name:
        return "document"
    if len(name) > 120:
        stem, dot, ext = name.rpartition(".")
        if dot and len(ext) <= 8:
            name = f"{stem[:110]}.{ext}"
        else:
            name = name[:120]
    return name


def detect_magic_mime(data: bytes) -> Optional[str]:
    if data.startswith(b"%PDF-"):
        return "application/pdf"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    return None


def validate_upload_bytes(
    data: bytes,
    original_filename: str,
    declared_mime: Optional[str],
    settings: Settings,
) -> Tuple[str, str, str, str]:
    """
    Validate file size, extension, declared MIME, magic bytes, and structural parseability.
    Returns (sanitized_original_name, canonical_mime, canonical_ext, sha256_hex).
    """
    if not data:
        raise UploadValidationError("Uploaded file is empty.")
    if len(data) > settings.max_upload_bytes:
        max_mb = settings.max_upload_bytes // (1024 * 1024)
        raise UploadValidationError(f"File exceeds the {max_mb} MB limit.")

    safe_name = sanitize_filename(original_filename)
    ext = Path(safe_name).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise UploadValidationError("Only PDF, PNG, and JPEG files are supported.")

    norm_declared = (declared_mime or "").split(";")[0].strip().lower()
    if norm_declared and norm_declared not in ALLOWED_MIMES and norm_declared != "application/octet-stream":
        raise UploadValidationError(f"Unsupported file type ({norm_declared}). Upload a PDF, PNG, or JPEG.")

    detected_mime = detect_magic_mime(data)
    if detected_mime is None:
        raise UploadValidationError(
            "File content does not match a valid PDF, PNG, or JPEG signature. Upload rejected."
        )

    expected_mime = ALLOWED_EXTENSIONS[ext]
    if detected_mime != expected_mime:
        raise UploadValidationError(
            f"File extension ({ext}) does not match actual file content ({detected_mime})."
        )

    # Secondary structural integrity verification
    if detected_mime == "application/pdf":
        # Reject files that merely prepend %PDF- without a valid PDF structure
        try:
            reader = PdfReader(io.BytesIO(data), strict=False)
            _ = len(reader.pages)
            if len(reader.pages) == 0:
                raise UploadValidationError("PDF file contains no readable pages.")
        except UploadValidationError:
            raise
        except Exception:
            raise UploadValidationError("PDF file could not be parsed safely.")
        canonical_ext = ".pdf"
    elif detected_mime == "image/png":
        try:
            with Image.open(io.BytesIO(data)) as img:
                img.verify()
        except (UnidentifiedImageError, Exception):
            raise UploadValidationError("PNG image is invalid or corrupted.")
        canonical_ext = ".png"
    else:
        try:
            with Image.open(io.BytesIO(data)) as img:
                img.verify()
        except (UnidentifiedImageError, Exception):
            raise UploadValidationError("JPEG image is invalid or corrupted.")
        canonical_ext = ".jpg"

    digest = hashlib.sha256(data).hexdigest()
    return (safe_name, detected_mime, canonical_ext, digest)


def check_record_file_limit(
    conn: sqlite3.Connection,
    settings: Settings,
    payment_id: Optional[str] = None,
    case_id: Optional[str] = None,
) -> None:
    if payment_id:
        count = conn.execute(
            "SELECT COUNT(*) FROM documents WHERE payment_id = ?",
            (payment_id,),
        ).fetchone()[0]
        if count >= settings.max_files_per_record:
            raise UploadValidationError(
                f"Maximum of {settings.max_files_per_record} documents reached for this payment."
            )
    if case_id:
        count = conn.execute(
            "SELECT COUNT(*) FROM documents WHERE case_id = ?",
            (case_id,),
        ).fetchone()[0]
        if count >= settings.max_files_per_record:
            raise UploadValidationError(
                f"Maximum of {settings.max_files_per_record} documents reached for this case."
            )


def persist_upload_file(data: bytes, canonical_ext: str, settings: Settings, content_type: str = "application/octet-stream") -> str:
    """Save file outside static directories using a UUID filename (local disk or private Vercel Blob)."""
    stored_name = f"{uuid.uuid4().hex}{canonical_ext}"
    try:
        save_upload(stored_name, data, content_type, settings)
    except ValueError as exc:
        raise UploadValidationError(str(exc)) from exc
    return stored_name


def resolve_safe_upload_path(stored_name: str, settings: Settings) -> Path:
    if "/" in stored_name or "\\" in stored_name or ".." in stored_name:
        raise UploadValidationError("Invalid file reference.")
    target = (settings.uploads_dir / stored_name).resolve()
    if settings.uploads_dir.resolve() not in target.parents:
        raise UploadValidationError("Invalid file reference.")
    return target


def delete_upload_file_if_unreferenced(
    conn: sqlite3.Connection,
    stored_name: str,
    settings: Settings,
) -> bool:
    remaining = conn.execute(
        "SELECT COUNT(*) FROM documents WHERE stored_name = ?",
        (stored_name,),
    ).fetchone()[0]
    if remaining > 0:
        return False
    try:
        return delete_upload(stored_name, settings)
    except ValueError:
        return False


def extract_pdf_text_from_bytes(data: bytes, max_chars: int = 12000) -> str:
    """Extract raw text from PDF bytes strictly as untrusted data."""
    if not data:
        return ""
    try:
        reader = PdfReader(io.BytesIO(data), strict=False)
        chunks = []
        total = 0
        for page in reader.pages[:10]:
            text = page.extract_text() or ""
            chunks.append(text)
            total += len(text)
            if total >= max_chars:
                break
        return "\n".join(chunks)[:max_chars]
    except Exception:
        return ""


def extract_pdf_text_safely(file_path: Path, max_chars: int = 12000) -> str:
    """Extract raw text from a PDF strictly as untrusted data."""
    if not file_path.exists():
        return ""
    return extract_pdf_text_from_bytes(file_path.read_bytes(), max_chars=max_chars)
