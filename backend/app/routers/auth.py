"""
auth.py — account creation, login, logout and "who am I?".

How the login flow works:

1. The browser sends an email + password to POST /api/auth/login.
2. We find the user by email and compare the password with the stored hash.
3. If it matches, we create a random session token and save it in `sessions`.
4. The browser keeps the token and sends it in the Authorization header.
5. GET /api/auth/me uses that token to return the user's profile.
"""

import sqlite3

from fastapi import APIRouter, Depends, HTTPException, status

from app.database import get_db
from app.dependencies import get_bearer_token, get_current_user
from app.schemas import AuthResponse, LoginRequest, RegisterRequest, UserResponse
from app.security import (
    create_signed_token,
    hash_password,
    now_iso,
    session_expiry,
    token_revocation_key,
    verify_password,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _user_dict(row: sqlite3.Row) -> dict:
    """Convert a SQLite row into the JSON shape the frontend expects."""

    return {
        "id": row["id"],
        "name": row["name"],
        "email": row["email"],
        "is_admin": bool(row["is_admin"]),
        "is_banned": bool(row["is_banned"]),
        "created_at": row["created_at"],
    }


def _create_session(db: sqlite3.Connection, user_id: int) -> str:
    """Create a new login session and return its signed token."""

    token, expires_at = create_signed_token("user", {"uid": int(user_id)})

    # Remove old expired sessions so the table does not grow forever.
    db.execute("DELETE FROM sessions WHERE expires_at <= ?", (now_iso(),))
    db.execute("DELETE FROM revoked_tokens WHERE expires_at <= ?", (now_iso(),))

    db.execute(
        "INSERT INTO sessions (user_id, token, expires_at) VALUES (?, ?, ?)",
        (user_id, token, expires_at),
    )
    db.commit()

    return token


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: sqlite3.Connection = Depends(get_db)):
    """Create an account and sign the new user in immediately."""

    existing = db.execute(
        "SELECT id FROM users WHERE email = ?",
        (payload.email,),
    ).fetchone()

    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists. Try signing in instead.",
        )

    cursor = db.execute(
        "INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)",
        (payload.name, payload.email, hash_password(payload.password)),
    )
    db.commit()

    user = db.execute(
        "SELECT * FROM users WHERE id = ?",
        (cursor.lastrowid,),
    ).fetchone()

    token = _create_session(db, user["id"])

    return {"token": token, "user": _user_dict(user)}


@router.post("/login", response_model=AuthResponse)
def login(payload: LoginRequest, db: sqlite3.Connection = Depends(get_db)):
    """Check the email/password and return a session token."""

    user = db.execute(
        "SELECT * FROM users WHERE email = ?",
        (payload.email,),
    ).fetchone()

    # Use the same message for "unknown email" and "wrong password" so an
    # attacker cannot discover which emails have accounts.
    if user is None or not verify_password(payload.password, user["password_hash"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password.",
        )

    if user["is_banned"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account has been suspended. Please contact TechWorld support.",
        )

    token = _create_session(db, user["id"])

    return {"token": token, "user": _user_dict(user)}


@router.post("/logout")
def logout(
    token: str = Depends(get_bearer_token),
    db: sqlite3.Connection = Depends(get_db),
):
    """Delete the current session token and revoke it across stateless backups."""

    db.execute("DELETE FROM sessions WHERE token = ?", (token,))
    db.execute(
        """
        INSERT INTO revoked_tokens (token_key, expires_at)
        VALUES (?, ?)
        ON CONFLICT(token_key) DO UPDATE SET expires_at = excluded.expires_at
        """,
        (token_revocation_key(token), session_expiry()),
    )
    db.commit()

    return {"message": "You have been signed out."}


@router.get("/me", response_model=UserResponse)
def me(user: sqlite3.Row = Depends(get_current_user)):
    """Return the profile belonging to the current session token."""

    return _user_dict(user)
