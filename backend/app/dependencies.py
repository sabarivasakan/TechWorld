"""
dependencies.py — reusable FastAPI dependencies.

A "dependency" is a function that FastAPI calls before your route. Here we
use one to answer the question: "Who is making this request?"

The browser sends:

    Authorization: Bearer <token>

We look that token up in the sessions table. If it exists and has not
expired, we return the matching user. Otherwise the request gets a 401.
"""

import sqlite3

from fastapi import Depends, Header, HTTPException, status

from app.database import get_db
from app.security import now_iso, token_revocation_key, verify_signed_token


def get_bearer_token(authorization: str | None = Header(default=None)) -> str:
    """Read the token from the `Authorization: Bearer ...` header."""

    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Please sign in to continue.",
        )

    token = authorization.removeprefix("Bearer ").strip()
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Please sign in to continue.",
        )

    return token


def _is_token_revoked(db: sqlite3.Connection, token: str) -> bool:
    """Check whether a signed session token was explicitly logged out."""

    try:
        row = db.execute(
            "SELECT 1 FROM revoked_tokens WHERE token_key = ?",
            (token_revocation_key(token),),
        ).fetchone()
        return row is not None
    except sqlite3.Error:
        return False


def get_current_user(
    token: str = Depends(get_bearer_token),
    db: sqlite3.Connection = Depends(get_db),
) -> sqlite3.Row:
    """
    Return the logged-in user, or stop the request with a 401 error.

    Routes that need a login add this to their parameters:

        user = Depends(get_current_user)
    """

    user = db.execute(
        """
        SELECT users.*
        FROM sessions
        JOIN users ON users.id = sessions.user_id
        WHERE sessions.token = ?
          AND sessions.expires_at > ?
        """,
        (token, now_iso()),
    ).fetchone()

    if user is None and not _is_token_revoked(db, token):
        payload = verify_signed_token(token, "user")
        if payload:
            uid = (payload.get("s") or {}).get("uid")
            if isinstance(uid, int):
                user = db.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()

    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Your session has expired. Please sign in again.",
        )

    if user["is_banned"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account has been suspended. Please contact TechWorld support.",
        )

    return user


def get_optional_user(
    authorization: str | None = Header(default=None),
    db: sqlite3.Connection = Depends(get_db),
) -> sqlite3.Row | None:
    """
    Return the logged-in customer if a valid non-banned Bearer token was sent,
    or None for guests / expired sessions. Never grants admin access.
    """

    if not authorization or not authorization.startswith("Bearer "):
        return None

    token = authorization.removeprefix("Bearer ").strip()
    if not token:
        return None

    user = db.execute(
        """
        SELECT users.*
        FROM sessions
        JOIN users ON users.id = sessions.user_id
        WHERE sessions.token = ?
          AND sessions.expires_at > ?
          AND users.is_banned = 0
        """,
        (token, now_iso()),
    ).fetchone()

    if user is None and not _is_token_revoked(db, token):
        payload = verify_signed_token(token, "user")
        if payload:
            uid = (payload.get("s") or {}).get("uid")
            if isinstance(uid, int):
                user = db.execute(
                    "SELECT * FROM users WHERE id = ? AND is_banned = 0",
                    (uid,),
                ).fetchone()

    return user


def get_current_admin(
    token: str = Depends(get_bearer_token),
    db: sqlite3.Connection = Depends(get_db),
) -> sqlite3.Row | dict:
    """
    Return the admin session row, or stop the request with a 401 error.

    Admin sessions live in their own `admin_sessions` table, separate from
    customer logins. Use it in admin routes:

        admin = Depends(get_current_admin)
    """

    admin = db.execute(
        """
        SELECT *
        FROM admin_sessions
        WHERE token = ?
          AND expires_at > ?
        """,
        (token, now_iso()),
    ).fetchone()

    if admin is None and not _is_token_revoked(db, token):
        payload = verify_signed_token(token, "admin")
        if payload:
            sid = (payload.get("s") or {}).get("sid")
            expires_at = str(payload.get("expires_at") or now_iso())
            if isinstance(sid, str) and sid:
                return {
                    "id": None,
                    "token": token,
                    "session_id": sid,
                    "expires_at": expires_at,
                }

    if admin is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Admin session expired. Please sign in again.",
        )

    return admin
