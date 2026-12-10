"""
admin.py — the admin console API.

The admin console is a separate, hidden area of the site. It has its own
login and its own session tokens, so a customer account can never become an
admin by accident.

Cloud API placeholder
---------------------
The brief asks for an API-driven admin login with a placeholder where a
cloud API can be plugged in later. That placeholder is
`_check_admin_credentials()` below. It compares credentials with two required
server environment variables. If either is missing, admin login stays
disabled; no default credential is embedded in the app.

    ADMIN_USERNAME  (required)
    ADMIN_PASSWORD  (required)

To use a real cloud identity service, replace the body of that function with
an HTTPS request to your provider and keep the rest of this file unchanged.

Routes:
    POST   /api/admin/login
    GET    /api/admin/me
    POST   /api/admin/logout
    GET    /api/admin/overview
    GET    /api/admin/products
    POST   /api/admin/products
    PATCH  /api/admin/products/{product_id}
    DELETE /api/admin/products/{product_id}
    GET    /api/admin/users
    POST   /api/admin/users/{user_id}/ban
    POST   /api/admin/users/{user_id}/unban
    DELETE /api/admin/users/{user_id}
    GET    /api/admin/orders
    GET    /api/admin/comments
    DELETE /api/admin/comments/{comment_id}
    GET    /api/admin/suggestions
    POST   /api/admin/assistant
"""

import base64
import binascii
import hmac
import json
import os
import secrets
import sqlite3
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse

from app.database import BUNDLED_DB_PATH, DB_PATH, ensure_schema_ready, get_db
from app.db_sync import ensure_local_db, publish_local_db
from app.dependencies import get_current_admin
from app.routers.orders import _order_dict
from app.schemas import (
    AdminAudioTranscribeRequest,
    AdminImageUploadRequest,
    AdminLoginRequest,
    AssistantConfirmRequest,
    AssistantRequest,
    OrderStatusUpdateRequest,
    ProductCreateRequest,
    ProductUpdateRequest,
)
from app.security import create_signed_token, now_iso, session_expiry, token_revocation_key
from app.services.ai_client import transcribe_audio_with_gemini
from app.services.riko_assistant import execute_pending_action, handle_riko_message, stream_riko_message
from app.services.store_ops import (
    admin_product_dict,
    archive_product_record,
    create_product_record,
    format_inr,
    save_admin_uploaded_image,
    update_order_tracking_record,
    update_product_record,
)

# The real console API lives under /api/admin.
api_router = APIRouter(prefix="/api/admin", tags=["admin"])

ADMIN_USERNAME = os.getenv("ADMIN_USERNAME")
ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD")


# ---------------------------------------------------------------------------
# Login
# ---------------------------------------------------------------------------

def _check_admin_credentials(username: str, password: str) -> bool:
    """
    CLOUD API PLACEHOLDER.

    Replace this function with a call to your cloud identity provider, for
    example:

        response = httpx.post(
            "https://auth.example.com/admin/login",
            json={"username": username, "password": password},
            timeout=10,
        )
        return response.status_code == 200

    The rest of the admin code only needs a True/False answer.
    """

    if not ADMIN_USERNAME or not ADMIN_PASSWORD:
        return False

    username_ok = hmac.compare_digest(username.strip(), ADMIN_USERNAME)
    password_ok = hmac.compare_digest(password, ADMIN_PASSWORD)
    return username_ok and password_ok


@api_router.post("/login")
def admin_login(payload: AdminLoginRequest, db: sqlite3.Connection = Depends(get_db)):
    """Check the admin credentials and start an admin session."""

    if not ADMIN_USERNAME or not ADMIN_PASSWORD:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Admin login is not configured on this server.",
        )

    if not _check_admin_credentials(payload.username, payload.password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect admin username or password.",
        )

    session_id = f"adm-{secrets.token_hex(4)}"
    token, expires_at = create_signed_token("admin", {"sid": session_id})

    db.execute("DELETE FROM admin_sessions WHERE expires_at <= ?", (now_iso(),))
    db.execute("DELETE FROM revoked_tokens WHERE expires_at <= ?", (now_iso(),))
    db.execute(
        """
        INSERT INTO admin_sessions (token, session_id, expires_at)
        VALUES (?, ?, ?)
        """,
        (token, session_id, expires_at),
    )
    db.commit()

    return {
        "token": token,
        "session_id": session_id,
        "username": ADMIN_USERNAME,
        "expires_at": expires_at,
    }


@api_router.get("/me")
def admin_me(admin: sqlite3.Row = Depends(get_current_admin)):
    """Return the current admin session (used when the page reloads)."""

    return {
        "session_id": admin["session_id"],
        "username": ADMIN_USERNAME,
        "expires_at": admin["expires_at"],
    }


@api_router.post("/logout")
def admin_logout(
    admin: sqlite3.Row | dict = Depends(get_current_admin),
    db: sqlite3.Connection = Depends(get_db),
):
    """Delete the current admin session and revoke its token."""

    db.execute("DELETE FROM admin_sessions WHERE token = ?", (admin["token"],))
    db.execute(
        """
        INSERT INTO revoked_tokens (token_key, expires_at)
        VALUES (?, ?)
        ON CONFLICT(token_key) DO UPDATE SET expires_at = excluded.expires_at
        """,
        (token_revocation_key(str(admin["token"])), session_expiry()),
    )
    db.commit()
    return {"message": "Admin signed out."}


# ---------------------------------------------------------------------------
# Dashboard overview
# ---------------------------------------------------------------------------

def _sales_series(db: sqlite3.Connection) -> list[dict]:
    """Orders and revenue for each of the last seven days."""

    today = datetime.now(timezone.utc).date()
    start = today - timedelta(days=6)

    rows = db.execute(
        """
        SELECT substr(created_at, 1, 10) AS day,
               COUNT(*)                 AS orders,
               COALESCE(SUM(total_cents), 0) AS revenue_cents
        FROM orders
        WHERE substr(created_at, 1, 10) >= ?
        GROUP BY day
        """,
        (start.isoformat(),),
    ).fetchall()

    by_day = {row["day"]: row for row in rows}
    series = []

    for offset in range(7):
        day = start + timedelta(days=offset)
        row = by_day.get(day.isoformat())
        series.append(
            {
                "day": day.isoformat(),
                "label": day.strftime("%a"),
                "orders": row["orders"] if row else 0,
                "revenue": (row["revenue_cents"] / 100) if row else 0,
            }
        )

    return series


def _revenue_between(db: sqlite3.Connection, start: datetime, end: datetime) -> int:
    """Total revenue in cents between two UTC timestamps."""

    row = db.execute(
        """
        SELECT COALESCE(SUM(total_cents), 0) AS revenue
        FROM orders
        WHERE created_at >= ? AND created_at < ?
        """,
        (start.strftime("%Y-%m-%dT%H:%M:%SZ"), end.strftime("%Y-%m-%dT%H:%M:%SZ")),
    ).fetchone()
    return row["revenue"]


@api_router.get("/overview")
def admin_overview(
    admin: sqlite3.Row = Depends(get_current_admin),
    db: sqlite3.Connection = Depends(get_db),
):
    """Everything the dashboard cards, chart and tables need."""

    totals = db.execute(
        """
        SELECT COUNT(*) AS orders,
               COALESCE(SUM(total_cents), 0) AS revenue_cents
        FROM orders
        """
    ).fetchone()

    customers = db.execute("SELECT COUNT(*) AS count FROM users").fetchone()["count"]
    products = db.execute(
        "SELECT COUNT(*) AS count FROM products WHERE archived = 0"
    ).fetchone()["count"]
    low_stock = db.execute(
        """
        SELECT COUNT(*) AS count
        FROM products
        WHERE archived = 0 AND stock != 'in-stock'
        """
    ).fetchone()["count"]
    comments = db.execute("SELECT COUNT(*) AS count FROM comments").fetchone()["count"]

    top_products = db.execute(
        """
        SELECT product_id,
               product_name,
               SUM(quantity)               AS units,
               SUM(line_total_cents)       AS revenue_cents
        FROM order_items
        GROUP BY product_id
        ORDER BY units DESC, revenue_cents DESC
        LIMIT 5
        """
    ).fetchall()

    recent_orders = db.execute(
        "SELECT * FROM orders ORDER BY id DESC LIMIT 5"
    ).fetchall()

    now = datetime.now(timezone.utc)
    this_week = _revenue_between(db, now - timedelta(days=7), now)
    last_week = _revenue_between(db, now - timedelta(days=14), now - timedelta(days=7))

    return {
        "revenue": totals["revenue_cents"] / 100,
        "orders": totals["orders"],
        "customers": customers,
        "products": products,
        "low_stock": low_stock,
        "comments": comments,
        "week_revenue": this_week / 100,
        "week_change_percent": (
            round(((this_week - last_week) / last_week) * 100)
            if last_week
            else None
        ),
        "sales_by_day": _sales_series(db),
        "top_products": [
            {
                "product_id": row["product_id"],
                "product_name": row["product_name"],
                "units": row["units"],
                "revenue": row["revenue_cents"] / 100,
            }
            for row in top_products
        ],
        "recent_orders": [_order_dict(db, row) for row in recent_orders],
    }


# ---------------------------------------------------------------------------
# Products
# ---------------------------------------------------------------------------

@api_router.get("/products")
def admin_products(
    admin: sqlite3.Row = Depends(get_current_admin),
    db: sqlite3.Connection = Depends(get_db),
):
    """Every product, including archived ones."""

    rows = db.execute(
        "SELECT * FROM products ORDER BY archived ASC, name ASC"
    ).fetchall()

    return [admin_product_dict(row) for row in rows]


@api_router.post("/products", status_code=status.HTTP_201_CREATED)
def create_product(
    payload: ProductCreateRequest,
    admin: sqlite3.Row = Depends(get_current_admin),
    db: sqlite3.Connection = Depends(get_db),
):
    """Add a new product to the catalogue."""

    return create_product_record(db, payload)


@api_router.post("/upload-image")
def upload_product_image(
    payload: AdminImageUploadRequest,
    admin: sqlite3.Row | dict = Depends(get_current_admin),
    db: sqlite3.Connection = Depends(get_db),
):
    """Upload a product image locally into `public/products/*.jpg` or SQLite media store."""

    raw_b64 = payload.data_base64.strip()
    if "," in raw_b64 and raw_b64.lower().startswith("data:"):
        raw_b64 = raw_b64.split(",", 1)[1]
    try:
        raw_bytes = base64.b64decode(raw_b64, validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid base64 image data.",
        )
    saved_url = save_admin_uploaded_image(payload.filename, raw_bytes, db=db)
    return {"image_url": saved_url}


@api_router.post("/transcribe-audio")
def transcribe_admin_audio(
    payload: AdminAudioTranscribeRequest,
    admin: sqlite3.Row = Depends(get_current_admin),
):
    """
    Admin-only voice-to-text fallback using `gemini-3.5-transcribe` when
    browser SpeechRecognition is unavailable. Does not execute any command.
    """

    raw_b64 = payload.data_base64.strip()
    if "," in raw_b64 and raw_b64.lower().startswith("data:"):
        raw_b64 = raw_b64.split(",", 1)[1]
    try:
        audio_bytes = base64.b64decode(raw_b64, validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid base64 audio recording.",
        )

    result = transcribe_audio_with_gemini(audio_bytes, payload.mime_type)
    if not result.ok:
        status_code = (
            status.HTTP_429_TOO_MANY_REQUESTS
            if result.mode == "quota_exhausted"
            else (
                status.HTTP_400_BAD_REQUEST
                if result.mode in ("invalid_request", "empty_response")
                else status.HTTP_503_SERVICE_UNAVAILABLE
            )
        )
        detail = (
            result.reason
            if result.mode in ("quota_exhausted", "invalid_request", "empty_response")
            else "Voice transcription is temporarily unavailable. Use browser speech or type your message."
        )
        raise HTTPException(status_code=status_code, detail=detail)

    return {"text": result.text, "model": result.model_used}


@api_router.patch("/products/{product_id}")
def update_product(
    product_id: str,
    payload: ProductUpdateRequest,
    admin: sqlite3.Row = Depends(get_current_admin),
    db: sqlite3.Connection = Depends(get_db),
):
    """Update product fields such as price, stock, quantity, featured, or archived."""

    return update_product_record(db, product_id, payload)


@api_router.delete("/products/{product_id}")
def archive_product(
    product_id: str,
    admin: sqlite3.Row = Depends(get_current_admin),
    db: sqlite3.Connection = Depends(get_db),
):
    """
    Remove a product from sale.

    We archive it instead of deleting the row because old orders still point
    at it. Archived products disappear from the shop but stay visible in the
    admin console, where they can be restored.
    """

    return archive_product_record(db, product_id)


# ---------------------------------------------------------------------------
# Customers
# ---------------------------------------------------------------------------

@api_router.get("/users")
def admin_users(
    admin: sqlite3.Row = Depends(get_current_admin),
    db: sqlite3.Connection = Depends(get_db),
):
    """Every customer with order count and lifetime spend."""

    rows = db.execute(
        """
        SELECT users.id, users.name, users.email, users.is_admin,
               users.is_banned, users.created_at,
               COUNT(orders.id)                       AS order_count,
               COALESCE(SUM(orders.total_cents), 0)   AS spent_cents
        FROM users
        LEFT JOIN orders ON orders.user_id = users.id
        GROUP BY users.id
        ORDER BY users.id DESC
        """
    ).fetchall()

    return [
        {
            "id": row["id"],
            "name": row["name"],
            "email": row["email"],
            "is_admin": bool(row["is_admin"]),
            "is_banned": bool(row["is_banned"]),
            "created_at": row["created_at"],
            "order_count": row["order_count"],
            "spent": row["spent_cents"] / 100,
        }
        for row in rows
    ]


def _require_user(db: sqlite3.Connection, user_id: int) -> sqlite3.Row:
    user = db.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Customer not found.",
        )
    return user


@api_router.post("/users/{user_id}/ban")
def ban_user(
    user_id: int,
    admin: sqlite3.Row = Depends(get_current_admin),
    db: sqlite3.Connection = Depends(get_db),
):
    """Ban a customer and end all of their current sessions."""

    user = _require_user(db, user_id)

    db.execute("UPDATE users SET is_banned = 1 WHERE id = ?", (user_id,))
    db.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))
    db.commit()

    return {"message": f"{user['name']} has been banned."}


@api_router.post("/users/{user_id}/unban")
def unban_user(
    user_id: int,
    admin: sqlite3.Row = Depends(get_current_admin),
    db: sqlite3.Connection = Depends(get_db),
):
    """Let a banned customer sign in again."""

    user = _require_user(db, user_id)

    db.execute("UPDATE users SET is_banned = 0 WHERE id = ?", (user_id,))
    db.commit()

    return {"message": f"{user['name']} can sign in again."}


@api_router.delete("/users/{user_id}")
def delete_user(
    user_id: int,
    admin: sqlite3.Row = Depends(get_current_admin),
    db: sqlite3.Connection = Depends(get_db),
):
    """Delete a customer and all of their data."""

    user = _require_user(db, user_id)

    with db:
        db.execute(
            """
            DELETE FROM order_items
            WHERE order_id IN (SELECT id FROM orders WHERE user_id = ?)
            """,
            (user_id,),
        )
        db.execute("DELETE FROM orders WHERE user_id = ?", (user_id,))
        db.execute("DELETE FROM comments WHERE user_id = ?", (user_id,))
        db.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))
        db.execute("DELETE FROM users WHERE id = ?", (user_id,))

    return {"message": f"{user['name']} has been deleted."}


# ---------------------------------------------------------------------------
# Orders and comments
# ---------------------------------------------------------------------------

@api_router.get("/orders")
def admin_orders(
    admin: sqlite3.Row = Depends(get_current_admin),
    db: sqlite3.Connection = Depends(get_db),
):
    """Every order in the store, newest first."""

    rows = db.execute("SELECT * FROM orders ORDER BY id DESC").fetchall()
    return [_order_dict(db, row) for row in rows]


@api_router.patch("/orders/{order_id}")
def admin_update_order(
    order_id: int,
    payload: OrderStatusUpdateRequest,
    admin: sqlite3.Row = Depends(get_current_admin),
    db: sqlite3.Connection = Depends(get_db),
):
    """Advance or update an order's fulfillment stage and demo arrival estimate."""

    return update_order_tracking_record(db, order_id, payload)


@api_router.get("/comments")
def admin_comments(
    limit: int = 250,
    admin: sqlite3.Row = Depends(get_current_admin),
    db: sqlite3.Connection = Depends(get_db),
):
    """Latest customer reviews and notes with author, product and session id."""

    capped = max(1, min(limit, 600))
    rows = db.execute(
        """
        SELECT comments.*,
               users.name    AS user_name,
               products.name AS product_name,
               products.slug AS product_slug
        FROM comments
        JOIN users    ON users.id = comments.user_id
        JOIN products ON products.id = comments.product_id
        ORDER BY comments.id DESC
        LIMIT ?
        """,
        (capped,),
    ).fetchall()

    return [
        {
            "id": row["id"],
            "product_id": row["product_id"],
            "product_name": row["product_name"],
            "product_slug": row["product_slug"],
            "user_id": row["user_id"],
            "user_name": row["user_name"],
            "session_id": row["session_id"],
            "body": row["body"],
            "created_at": row["created_at"],
        }
        for row in rows
    ]


@api_router.delete("/comments/{comment_id}")
def admin_delete_comment(
    comment_id: int,
    admin: sqlite3.Row = Depends(get_current_admin),
    db: sqlite3.Connection = Depends(get_db),
):
    """Remove any comment from the storefront."""

    row = db.execute("SELECT id FROM comments WHERE id = ?", (comment_id,)).fetchone()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Comment not found.",
        )

    db.execute("DELETE FROM comments WHERE id = ?", (comment_id,))
    db.commit()
    return {"message": "Comment deleted."}


# ---------------------------------------------------------------------------
# AI suggestions and assistant (placeholders)
# ---------------------------------------------------------------------------

def _plural(count: int, singular: str, plural: str | None = None) -> str:
    """`1 product` / `3 products`, so messages never say `1 product(s)`."""
    word = singular if count == 1 else (plural or f"{singular}s")
    return f"{count} {word}"


def _build_suggestions(db: sqlite3.Connection) -> list[dict]:
    """
    Create a few plain-English suggestions from the current data.

    AI PLACEHOLDER: these are simple SQL rules, not a language model. Replace
    this function with a call to your cloud AI service (send it the overview
    JSON and ask for suggestions). The response shape is already what the
    frontend expects: a list of {id, tone, title, detail}.
    """

    suggestions: list[dict] = []

    out_of_stock = db.execute(
        "SELECT name FROM products WHERE archived = 0 AND stock = 'out-of-stock'"
    ).fetchall()

    if out_of_stock:
        names = ", ".join(row["name"] for row in out_of_stock[:3])
        suggestions.append(
            {
                "id": "out-of-stock",
                "tone": "warning",
                "title": f"{_plural(len(out_of_stock), 'product')} out of stock",
                "detail": f"{names}. Restock them or archive them so shoppers do not hit a dead end.",
            }
        )

    low_stock = db.execute(
        "SELECT name FROM products WHERE archived = 0 AND stock = 'low-stock'"
    ).fetchall()

    if low_stock:
        names = ", ".join(row["name"] for row in low_stock[:3])
        suggestions.append(
            {
                "id": "low-stock",
                "tone": "warning",
                "title": f"{_plural(len(low_stock), 'product')} running low",
                "detail": f"{names}. Order more units before the weekend traffic.",
            }
        )

    best_seller = db.execute(
        """
        SELECT product_name, SUM(quantity) AS units
        FROM order_items
        GROUP BY product_id
        ORDER BY units DESC
        LIMIT 1
        """
    ).fetchone()

    if best_seller:
        suggestions.append(
            {
                "id": "best-seller",
                "tone": "success",
                "title": f"Best seller: {best_seller['product_name']}",
                "detail": (
                    f"{_plural(best_seller['units'], 'unit')} sold. Keep it featured on the "
                    "home page and make sure stock stays ahead of demand."
                ),
            }
        )

    no_sales = db.execute(
        """
        SELECT COUNT(*) AS count
        FROM products
        WHERE archived = 0
          AND id NOT IN (SELECT DISTINCT product_id FROM order_items)
        """
    ).fetchone()["count"]

    if no_sales:
        suggestions.append(
            {
                "id": "no-sales",
                "tone": "info",
                "title": f"{_plural(no_sales, 'product')} not sold yet",
                "detail": (
                    "Consider a bundle, a small price test, or better photos. "
                    "Ask the assistant for a campaign idea."
                ),
            }
        )

    now = datetime.now(timezone.utc)
    this_week = _revenue_between(db, now - timedelta(days=7), now)
    last_week = _revenue_between(db, now - timedelta(days=14), now - timedelta(days=7))

    if last_week and this_week:
        change = round(((this_week - last_week) / last_week) * 100)
        tone = "success" if change >= 0 else "warning"
        direction = "up" if change >= 0 else "down"
        suggestions.append(
            {
                "id": "revenue-trend",
                "tone": tone,
                "title": f"Weekly revenue is {direction} {abs(change)}%",
                "detail": (
                    f"{format_inr(this_week / 100)} this week versus {format_inr(last_week / 100)} last week. "
                    + (
                        "Keep the current mix running."
                        if change >= 0
                        else "Review pricing and restock the best sellers."
                    )
                ),
            }
        )
    elif not best_seller:
        suggestions.append(
            {
                "id": "first-sale",
                "tone": "info",
                "title": "No sales recorded yet",
                "detail": "Share the storefront, then ask Riko to plan a launch offer.",
            }
        )

    return suggestions


@api_router.get("/suggestions")
def admin_suggestions(
    admin: sqlite3.Row = Depends(get_current_admin),
    db: sqlite3.Connection = Depends(get_db),
):
    """
    Dummy recommendations section for the right-hand rail.

    Intentionally kept as placeholder content (not live AI analysis), ready
    for future low-stock and out-of-stock AI recommendations.
    """

    return {
        "suggestions": _build_suggestions(db),
        "generated_at": now_iso(),
        "source": "store-rules",
        "is_placeholder": False,
        "note": (
            "Recommendations generated from current inventory levels and order activity."
        ),
    }


@api_router.post("/assistant")
def admin_assistant(
    payload: AssistantRequest,
    admin: sqlite3.Row = Depends(get_current_admin),
    db: sqlite3.Connection = Depends(get_db),
):
    """Riko admin-only operations assistant endpoint."""

    history = [{"role": item.role, "content": item.content} for item in payload.history]
    return handle_riko_message(
        db,
        admin_session_id=admin["session_id"],
        message=payload.message,
        history=history,
        confirm_action_id=payload.confirm_action_id,
        cancel_action_id=payload.cancel_action_id,
    )


@api_router.post("/assistant/stream")
def admin_assistant_stream(
    payload: AssistantRequest,
    admin: sqlite3.Row = Depends(get_current_admin),
):
    """Stream Riko admin replies via Server-Sent Events (SSE)."""

    history = [{"role": item.role, "content": item.content} for item in payload.history]
    admin_session_id = admin["session_id"]

    def event_stream():
        # Open a connection inside the streaming generator's own thread cleanly.
        ensure_local_db(DB_PATH, BUNDLED_DB_PATH)
        ensure_schema_ready()
        conn = sqlite3.connect(DB_PATH)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        initial_changes = conn.total_changes
        try:
            for event_name, data in stream_riko_message(
                conn,
                admin_session_id=admin_session_id,
                message=payload.message,
                history=history,
                confirm_action_id=payload.confirm_action_id,
                cancel_action_id=payload.cancel_action_id,
            ):
                yield f"event: {event_name}\ndata: {json.dumps(data)}\n\n"
        except Exception:
            yield f"event: error\ndata: {json.dumps({'detail': 'Could not complete Riko stream. Please try again.'})}\n\n"
        finally:
            mutated = conn.total_changes > initial_changes
            conn.close()
            if mutated:
                publish_local_db(DB_PATH)

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


@api_router.post("/assistant/confirm")
def admin_assistant_confirm(
    payload: AssistantConfirmRequest,
    admin: sqlite3.Row = Depends(get_current_admin),
    db: sqlite3.Connection = Depends(get_db),
):
    """Explicit confirmation endpoint for Riko's staged write actions."""

    return execute_pending_action(
        db,
        admin_session_id=admin["session_id"],
        action_id=payload.action_id,
        decision=payload.decision,
    )
