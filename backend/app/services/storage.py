from __future__ import annotations

import shutil
from pathlib import Path
from typing import Optional

from app.config import Settings


def _validate_name(name: str) -> None:
    if not name or "/" in name or "\\" in name or ".." in name:
        raise ValueError("Invalid file reference.")


def _safe_local_path(base_dir: Path, name: str) -> Path:
    _validate_name(name)
    target = (base_dir / name).resolve()
    if base_dir.resolve() not in target.parents:
        raise ValueError("Invalid file reference.")
    return target


def _blob_client():
    from vercel.blob import sync as blob  # Imported lazily so local Python 3.9 dev needs no vercel-blob install

    return blob


def _save_object(prefix: str, base_dir: Path, name: str, data: bytes, content_type: str, settings: Settings) -> None:
    _validate_name(name)
    if settings.use_blob:
        blob = _blob_client()
        blob.put_blob(
            f"{prefix}/{name}",
            data,
            access="private",
            content_type=content_type,
            allow_overwrite=True,
        )
        return
    dest = _safe_local_path(base_dir, name)
    base_dir.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(data)


def _read_object(prefix: str, base_dir: Path, name: str, settings: Settings) -> Optional[bytes]:
    _validate_name(name)
    if settings.use_blob:
        blob = _blob_client()
        try:
            res = blob.get_blob(f"{prefix}/{name}", access="private")
            return bytes(res.body)
        except Exception:
            return None
    target = _safe_local_path(base_dir, name)
    if not target.exists() or not target.is_file():
        return None
    return target.read_bytes()


def _delete_object(prefix: str, base_dir: Path, name: str, settings: Settings) -> bool:
    _validate_name(name)
    if settings.use_blob:
        blob = _blob_client()
        try:
            blob.delete_blob(f"{prefix}/{name}")
            return True
        except Exception:
            return False
    target = _safe_local_path(base_dir, name)
    if target.exists() and target.is_file():
        target.unlink()
        return True
    return False


def _clear_prefix(prefix: str, base_dir: Path, settings: Settings) -> None:
    if settings.use_blob:
        blob = _blob_client()
        try:
            paths = [entry.pathname for entry in blob.query_blobs(prefix=f"{prefix}/")]
            for i in range(0, len(paths), 500):
                batch = paths[i : i + 500]
                if batch:
                    blob.delete_blob(batch)
        except Exception:
            pass
        return
    if base_dir.exists():
        for child in base_dir.iterdir():
            if child.is_file():
                child.unlink(missing_ok=True)
            elif child.is_dir():
                shutil.rmtree(child, ignore_errors=True)


def save_upload(stored_name: str, data: bytes, content_type: str, settings: Settings) -> None:
    _save_object("uploads", settings.uploads_dir, stored_name, data, content_type, settings)


def read_upload(stored_name: str, settings: Settings) -> Optional[bytes]:
    return _read_object("uploads", settings.uploads_dir, stored_name, settings)


def delete_upload(stored_name: str, settings: Settings) -> bool:
    return _delete_object("uploads", settings.uploads_dir, stored_name, settings)


def clear_uploads(settings: Settings) -> None:
    _clear_prefix("uploads", settings.uploads_dir, settings)


def save_report(file_ref: str, data: bytes, settings: Settings) -> None:
    _save_object("reports", settings.reports_dir, file_ref, data, "application/pdf", settings)


def read_report(file_ref: str, settings: Settings) -> Optional[bytes]:
    return _read_object("reports", settings.reports_dir, file_ref, settings)


def delete_report(file_ref: str, settings: Settings) -> bool:
    return _delete_object("reports", settings.reports_dir, file_ref, settings)


def clear_reports(settings: Settings) -> None:
    _clear_prefix("reports", settings.reports_dir, settings)
