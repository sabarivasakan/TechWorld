"""
security.py — password hashing and session tokens.

We never store a password in plain text. Instead we store a "hash":

    password + random salt -> PBKDF2 -> long scrambled string

When the user logs in again, we run the same calculation and compare the
results. The original password is never saved anywhere.

`secrets.token_urlsafe(32)` creates a long random session token. The browser
sends that token with each request, and the backend uses it to find the user.
"""

import hashlib
import hmac
import secrets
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
