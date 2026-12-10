"""
db_sync.py — keep SQLite state synced across Vercel serverless invocations.

Vercel Serverless Functions execute with an ephemeral `/tmp` directory and a
read-only deployment bundle. When `BLOB_READ_WRITE_TOKEN` is configured (linked
to a private Vercel Blob store), this helper:
  1. Downloads the latest `state/techworld.db` snapshot into `/tmp/techworld.db`
     when the remote ETag changes (or bootstraps from the bundled seed DB).
  2. Uploads `/tmp/techworld.db` back to private Vercel Blob after requests that
     actually mutated SQLite rows (`total_changes > 0`).

Locally (without Vercel / `BLOB_READ_WRITE_TOKEN`), these functions are fast
no-ops unless the target DB file needs copying from the bundled snapshot.
"""

from __future__ import annotations

import os
import shutil
import threading
import time
from pathlib import Path

try:
    from vercel.blob import BlobNotFoundError
    from vercel.blob import sync as vercel_blob_sync
except ImportError:  # pragma: no cover - optional in slim local setups
    BlobNotFoundError = None  # type: ignore[assignment]
    vercel_blob_sync = None  # type: ignore[assignment]

BLOB_DB_PATHNAME = os.getenv("TECHWORLD_BLOB_PATHNAME", "state/techworld.db").strip() or "state/techworld.db"

_SYNC_LOCK = threading.Lock()
_CACHED_VERSION: str | None = None
_LAST_CHECK_AT: float = 0.0
_HEAD_CACHE_SECONDS = float(os.getenv("TECHWORLD_BLOB_HEAD_TTL", "1.5"))


def is_vercel_runtime() -> bool:
    """Return True when running inside Vercel's serverless build/runtime."""

    return bool(os.getenv("VERCEL") or os.getenv("VERCEL_ENV"))


def blob_sync_enabled() -> bool:
    """Return True when private Vercel Blob database persistence is configured."""

    if vercel_blob_sync is None:
        return False
    if not os.getenv("BLOB_READ_WRITE_TOKEN", "").strip():
        return False
    return is_vercel_runtime() or os.getenv("TECHWORLD_BLOB_SYNC", "") == "1"


def _copy_atomic(src: Path, dest: Path) -> None:
    """Copy a file atomically into `dest` via a sibling temp file."""

    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = dest.with_name(f".{dest.name}.{os.getpid()}.tmp")
    shutil.copyfile(src, tmp_path)
    os.replace(tmp_path, dest)


def _write_bytes_atomic(data: bytes, dest: Path) -> None:
    """Write raw bytes atomically into `dest` via a sibling temp file."""

    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = dest.with_name(f".{dest.name}.{os.getpid()}.tmp")
    tmp_path.write_bytes(data)
    os.replace(tmp_path, dest)


def _meta_version(meta: object) -> str:
    """Extract a stable version marker from a Vercel Blob metadata object."""

    etag = str(getattr(meta, "etag", "") or "").strip()
    if etag:
        return etag
    uploaded_at = str(getattr(meta, "uploaded_at", "") or "").strip()
    size = str(getattr(meta, "size", "") or "").strip()
    return f"{uploaded_at}:{size}"


def ensure_local_db(db_path: Path, bundled_db_path: Path) -> None:
    """Make sure `db_path` exists locally and matches the latest remote Blob state."""

    global _CACHED_VERSION, _LAST_CHECK_AT

    if not blob_sync_enabled():
        with _SYNC_LOCK:
            if not db_path.is_file() and bundled_db_path.is_file():
                if db_path.resolve() != bundled_db_path.resolve():
                    _copy_atomic(bundled_db_path, db_path)
        return

    with _SYNC_LOCK:
        now = time.monotonic()
        if db_path.is_file() and _CACHED_VERSION and (now - _LAST_CHECK_AT) < _HEAD_CACHE_SECONDS:
            return

        try:
            meta = vercel_blob_sync.head_blob(BLOB_DB_PATHNAME)
            remote_version = _meta_version(meta)
            _LAST_CHECK_AT = now
            if db_path.is_file() and remote_version and _CACHED_VERSION == remote_version:
                return

            downloaded = vercel_blob_sync.get_blob(BLOB_DB_PATHNAME, access="private")
            _write_bytes_atomic(downloaded.body, db_path)
            _CACHED_VERSION = _meta_version(downloaded.metadata) or remote_version
            _LAST_CHECK_AT = time.monotonic()
            return
        except Exception as exc:
            is_missing = BlobNotFoundError is not None and isinstance(exc, BlobNotFoundError)
            if not is_missing:
                # Fallback gracefully to a bundled seed DB if the remote store is transiently unreachable.
                print(f"[blob-sync] head/get warning ({type(exc).__name__})")
                if not db_path.is_file() and bundled_db_path.is_file():
                    if db_path.resolve() != bundled_db_path.resolve():
                        _copy_atomic(bundled_db_path, db_path)
                return

        # Blob does not exist yet: seed from bundled DB and publish it once initialized.
        if not db_path.is_file() and bundled_db_path.is_file():
            if db_path.resolve() != bundled_db_path.resolve():
                _copy_atomic(bundled_db_path, db_path)
        if db_path.is_file():
            try:
                uploaded = vercel_blob_sync.put_blob(
                    BLOB_DB_PATHNAME,
                    db_path.read_bytes(),
                    access="private",
                    allow_overwrite=True,
                    content_type="application/x-sqlite3",
                )
                _CACHED_VERSION = _meta_version(uploaded)
                _LAST_CHECK_AT = time.monotonic()
            except Exception as exc:
                print(f"[blob-sync] initial upload warning ({type(exc).__name__})")


def publish_local_db(db_path: Path) -> None:
    """Upload the updated SQLite database file to private Vercel Blob."""

    global _CACHED_VERSION, _LAST_CHECK_AT

    if not blob_sync_enabled() or not db_path.is_file():
        return

    with _SYNC_LOCK:
        try:
            payload = db_path.read_bytes()
            uploaded = vercel_blob_sync.put_blob(
                BLOB_DB_PATHNAME,
                payload,
                access="private",
                allow_overwrite=True,
                content_type="application/x-sqlite3",
            )
            _CACHED_VERSION = _meta_version(uploaded)
            _LAST_CHECK_AT = time.monotonic()
        except Exception as exc:
            print(f"[blob-sync] publish warning ({type(exc).__name__})")
