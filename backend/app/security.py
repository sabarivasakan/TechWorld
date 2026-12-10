"""
security.py — password hashing and session tokens.

We never store a password in plain text. Instead we store a "hash":

    password + random salt -> PBKDF2 -> long scrambled string

When the user logs in again, we run the same calculation and compare the
results. The original password is never saved anywhere.

`secrets.token_urlsafe(32)` creates a long random session token. The browser
sends that token with each request, and the backend uses it to find the user.
"""

import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from datetime import datetime, timedelta, timezone

# More iterations = slower to crack, but also slower to log in.
# 260,000 is a reasonable learning/demo value in 2026.
PBKDF2_ITERATIONS = 260_000

# A login lasts this long. After that the user must sign in again.
SESSION_LIFETIME_DAYS = 7


def hash_password(password: str) -> str:
    """
    Turn a plain password into a safe string that can be stored in SQLite.

    Format: pbkdf2_sha256$iterations$salt_hex$hash_hex
    Keeping the settings inside the string means we can change them later
    without breaking existing accounts.
    """

    salt = secrets.token_bytes(16)
    password_bytes = password.encode("utf-8")

    digest = hashlib.pbkdf2_hmac(
        "sha256",
        password_bytes,
        salt,
        PBKDF2_ITERATIONS,
    )

    return (
        f"pbkdf2_sha256${PBKDF2_ITERATIONS}"
        f"${salt.hex()}"
        f"${digest.hex()}"
    )


def verify_password(password: str, stored_hash: str) -> bool:
    """Check a password against the hash saved in the database."""

    try:
        algorithm, iterations_text, salt_hex, expected_hex = stored_hash.split("$")
        if algorithm != "pbkdf2_sha256":
            return False

        iterations = int(iterations_text)
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(expected_hex)

        actual = hashlib.pbkdf2_hmac(
            "sha256",
            password.encode("utf-8"),
            salt,
            iterations,
        )

        # compare_digest avoids timing attacks (it takes the same time even
        # when only the first character is wrong).
        return hmac.compare_digest(actual, expected)
    except (ValueError, TypeError):
        # The stored value is malformed. Treat it as a failed login.
        return False


def create_session_token() -> str:
    """Return a random token that is safe to put in a URL or header."""

    return secrets.token_urlsafe(32)


def session_expiry() -> str:
    """Return an ISO UTC timestamp for when a new session should expire."""

    expires = datetime.now(timezone.utc) + timedelta(days=SESSION_LIFETIME_DAYS)
    return expires.strftime("%Y-%m-%dT%H:%M:%SZ")


def now_iso() -> str:
    """Current UTC time in the same format used by SQLite defaults."""

    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _auth_signing_key() -> bytes:
    """Derive an HMAC signing key from server-side environment credentials."""

    explicit = os.getenv("TECHWORLD_AUTH_SECRET", "").strip()
    if explicit:
        return hashlib.sha256(explicit.encode("utf-8")).digest()

    material = "|".join(
        [
            os.getenv("ADMIN_USERNAME", ""),
            os.getenv("ADMIN_PASSWORD", ""),
            os.getenv("GEMINI_API_KEY", ""),
            os.getenv("GOOGLE_API_KEY", ""),
            "techworld-local-session-secret",
        ]
    )
    return hashlib.sha256(material.encode("utf-8")).digest()


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(text: str) -> bytes:
    padded = text + "=" * (-len(text) % 4)
    return base64.urlsafe_b64decode(padded.encode("ascii"))


def create_signed_token(
    kind: str,
    subject: dict[str, object],
    ttl_days: int = SESSION_LIFETIME_DAYS,
) -> tuple[str, str]:
    """Create an HMAC-SHA256 signed session token plus its ISO expiration."""

    expires_dt = datetime.now(timezone.utc) + timedelta(days=ttl_days)
    payload = {
        "k": kind,
        "s": subject,
        "jti": secrets.token_hex(8),
        "exp": int(expires_dt.timestamp()),
        "expires_at": expires_dt.strftime("%Y-%m-%dT%H:%M:%SZ"),
    }
    payload_b64 = _b64url_encode(
        json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    )
    sig = hmac.new(_auth_signing_key(), payload_b64.encode("ascii"), hashlib.sha256).digest()
    return f"tw1.{payload_b64}.{_b64url_encode(sig)}", payload["expires_at"]


def verify_signed_token(token: str, expected_kind: str) -> dict | None:
    """Verify signature & expiry of a `tw1.` token; return payload dict or None."""

    parts = token.split(".")
    if len(parts) != 3 or parts[0] != "tw1":
        return None
    _, payload_b64, sig_b64 = parts
    try:
        expected_sig = hmac.new(
            _auth_signing_key(),
            payload_b64.encode("ascii"),
            hashlib.sha256,
        ).digest()
        provided_sig = _b64url_decode(sig_b64)
        if not hmac.compare_digest(expected_sig, provided_sig):
            return None
        payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
    except (ValueError, json.JSONDecodeError, UnicodeDecodeError):
        return None

    if not isinstance(payload, dict) or payload.get("k") != expected_kind:
        return None
    exp = payload.get("exp")
    if not isinstance(exp, int) or exp <= int(time.time()):
        return None
    return payload


def token_revocation_key(token: str) -> str:
    """Stable short key used to record explicit logout revocations."""

    return hashlib.sha256(token.encode("utf-8")).hexdigest()[:40]
