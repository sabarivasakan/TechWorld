"""
riko_assistant.py — Riko, the admin-only operations assistant.

Only called after `get_current_admin` succeeds. Uses targeted, parameterized
Python queries (never arbitrary SQL) and stages write actions in
`admin_pending_actions` so ambiguous or high-impact changes always receive
explicit admin confirmation before mutating SQLite.
"""

import json
import re
import secrets
import sqlite3
from datetime import date, datetime, timedelta, timezone
from typing import Any

from fastapi import HTTPException
from pydantic import ValidationError

from app.schemas import (
    ORDER_STATUSES,
    PRODUCT_CATEGORIES,
    OrderStatusUpdateRequest,
    ProductCreateRequest,
    ProductUpdateRequest,
)
from app.security import now_iso
from app.services.ai_client import run_gemini_with_tools
from app.services.store_ops import (
    archive_product_record,
    create_product_record,
    format_inr,
    update_order_tracking_record,
    update_product_record,
)

STATUS_LABELS = {
    "accepted": "Accepted",
    "shipped": "Shipped",
    "out-for-delivery": "Out for delivery",
    "delivered": "Delivered",
}

GOAL_PERIOD_LABELS = {
    "today": "Today (UTC)",
    "week": "Last 7 days",
    "month": "Last 30 days",
    "all_time": "All time",
}

CONFIRM_WORDS = {"yes", "y", "confirm", "apply", "proceed", "go ahead", "do it", "approve", "ok"}
CANCEL_WORDS = {"no", "n", "cancel", "abort", "stop", "nevermind", "reject"}

MONTH_NAMES = {
    "jan": 1, "january": 1,
    "feb": 2, "february": 2,
    "mar": 3, "march": 3,
    "apr": 4, "april": 4,
    "may": 5,
    "jun": 6, "june": 6,
    "jul": 7, "july": 7,
    "aug": 8, "august": 8,
    "sep": 9, "sept": 9, "september": 9,
    "oct": 10, "october": 10,
    "nov": 11, "november": 11,
    "dec": 12, "december": 12,
}

RIKO_SYSTEM_INSTRUCTION = """You are Riko, the dedicated admin operations assistant for TechWorld.

Core rules:
1. You speak only with authenticated TechWorld administrators inside the private admin console.
2. Always fetch facts using your Python tools; never guess or invent stock counts, prices, sales numbers, dates, order statuses, or customer comments.
3. For sales reports on a specific day, call `get_daily_sales_report`. For financial goal progress, call `calculate_goal_progress`.
4. To add, update, or archive a product (or update an order status / save a financial goal), call the matching `propose_*` tool. Never pretend a change is already saved when a `propose_*` tool asks for clarification or awaits confirmation.
5. If a `propose_*` tool reports ambiguity (multiple matching products) or missing fields (like price or category), relay the exact options and ask the admin to clarify.
6. If a `propose_*` tool returns `status: "pending_confirmation"`, clearly summarize the exact before/after change and tell the admin to confirm before it is applied.
7. Format prices in INR (₹). Keep responses crisp, structured, and easy to scan."""


def _parse_requested_day(text: str) -> date | None:
    """Parse natural day references such as 'today', 'yesterday', '2026-12-09', or 'Dec 4'."""

    lower = text.lower().strip()
    today = datetime.now(timezone.utc).date()

    if re.search(r"\btoday\b", lower):
        return today
    if re.search(r"\byesterday\b", lower):
        return today - timedelta(days=1)

    iso_match = re.search(r"\b(\d{4})-(\d{1,2})-(\d{1,2})\b", lower)
    if iso_match:
        try:
            return date(int(iso_match.group(1)), int(iso_match.group(2)), int(iso_match.group(3)))
        except ValueError:
            return None

    slash_match = re.search(r"\b(\d{1,2})/(\d{1,2})/(\d{4})\b", lower)
    if slash_match:
        try:
            return date(int(slash_match.group(3)), int(slash_match.group(2)), int(slash_match.group(1)))
        except ValueError:
            return None

    month_pattern = "|".join(MONTH_NAMES.keys())
    m1 = re.search(rf"\b({month_pattern})\s+(\d{{1,2}})(?:,?\s*(\d{{4}}))?\b", lower)
    if m1:
        month = MONTH_NAMES[m1.group(1)]
        day_num = int(m1.group(2))
        year = int(m1.group(3)) if m1.group(3) else today.year
        try:
            return date(year, month, day_num)
        except ValueError:
            return None

    m2 = re.search(rf"\b(\d{{1,2}})\s+({month_pattern})(?:\s+(\d{{4}}))?\b", lower)
    if m2:
        day_num = int(m2.group(1))
        month = MONTH_NAMES[m2.group(2)]
        year = int(m2.group(3)) if m2.group(3) else today.year
        try:
            return date(year, month, day_num)
        except ValueError:
            return None

    return None


def _parse_inr_number(raw_number: str, unit: str | None = None) -> float:
    """Convert numeric expressions including lakh/crore/k into INR float."""

    value = float(raw_number.replace(",", ""))
    if unit:
        u = unit.lower()
        if u in ("crore", "cr"):
            value *= 10_000_000
        elif u in ("lakh", "lac", "lakhs"):
            value *= 100_000
        elif u == "k":
            value *= 1_000
    return value


def _extract_goal_from_text(text: str) -> tuple[float | None, str]:
    """Extract a target INR goal and timeframe from an admin prompt."""

    lower = text.lower()
    period = "month"
    if any(w in lower for w in ("today", "daily", "per day")):
        period = "today"
    elif any(w in lower for w in ("week", "7 days", "weekly")):
        period = "week"
    elif any(w in lower for w in ("all time", "all-time", "overall", "total")):
        period = "all_time"

    match = re.search(
        r"(?:₹\s*|rs\.?\s*)(\d[\d,]*(?:\.\d+)?)\s*(crore|cr|lakh|lakhs|lac|k)?\b",
        lower,
    )
    if not match:
        match = re.search(
            r"(?:goal|target|of|toward|towards|reach)\s+(?:₹\s*|rs\.?\s*)?(\d[\d,]*(?:\.\d+)?)\s*(crore|cr|lakh|lakhs|lac|k)?\b",
            lower,
        )
    if not match:
        return None, period

    amount = _parse_inr_number(match.group(1), match.group(2))
    return amount, period


def _validation_error_text(exc: ValidationError) -> str:
    """Turn a Pydantic ValidationError into a clean readable string."""

    errors = exc.errors()
    if not errors:
        return "Invalid input parameters."
    msg = str(errors[0].get("msg", "Invalid input")).replace("Value error, ", "")
    loc = errors[0].get("loc")
    if loc:
        return f"{loc[-1]}: {msg}"
    return msg


def _stage_pending_action(
    db: sqlite3.Connection,
    admin_session_id: str,
    action_type: str,
    payload: dict[str, Any],
    summary: str,
) -> dict[str, Any]:
    """Store a pending write action tied to the current admin session (15-min TTL)."""

    action_id = f"act-{secrets.token_hex(6)}"
    now_dt = datetime.now(timezone.utc)
    created_at = now_dt.strftime("%Y-%m-%dT%H:%M:%SZ")
    expires_at = (now_dt + timedelta(minutes=15)).strftime("%Y-%m-%dT%H:%M:%SZ")

    # Supersede older unconfirmed actions for this session to keep state clean.
    db.execute(
        """
        UPDATE admin_pending_actions
        SET status = 'cancelled'
        WHERE admin_session_id = ? AND status = 'pending'
        """,
        (admin_session_id,),
    )
    db.execute(
        """
        INSERT INTO admin_pending_actions
            (id, admin_session_id, action_type, payload_json, summary, status, created_at, expires_at)
        VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)
        """,
        (
            action_id,
            admin_session_id,
            action_type,
            json.dumps(payload),
            summary,
            created_at,
            expires_at,
        ),
    )
    db.commit()

    return {
        "id": action_id,
        "action_type": action_type,
        "summary": summary,
        "payload": payload,
        "expires_at": expires_at,
    }


def execute_pending_action(
    db: sqlite3.Connection,
    admin_session_id: str,
    action_id: str,
    decision: str,
) -> dict[str, Any]:
    """Execute or cancel a previously staged Riko action after explicit admin confirmation."""

    row = db.execute(
        """
        SELECT *
        FROM admin_pending_actions
        WHERE id = ? AND admin_session_id = ?
        """,
        (action_id, admin_session_id),
    ).fetchone()

    if row is None:
        return {
            "executed": False,
            "succeeded": False,
            "reply": "That pending change was not found for your current admin session.",
        }

    if row["status"] != "pending":
        return {
            "executed": False,
            "succeeded": False,
            "reply": f"That action was already {row['status']}.",
        }

    if row["expires_at"] <= now_iso():
        db.execute(
            "UPDATE admin_pending_actions SET status = 'expired' WHERE id = ?",
            (action_id,),
        )
        db.commit()
        return {
            "executed": False,
            "succeeded": False,
            "reply": "That confirmation expired after 15 minutes. Please ask again to restage it.",
        }

    if decision == "cancel":
        db.execute(
            "UPDATE admin_pending_actions SET status = 'cancelled' WHERE id = ?",
            (action_id,),
        )
        db.commit()
        return {
            "executed": False,
            "succeeded": True,
            "cancelled": True,
            "reply": f"Cancelled: {row['summary']} No changes were saved.",
        }

    payload = json.loads(row["payload_json"])
    action_type = row["action_type"]

    try:
        if action_type == "add_product":
            req = ProductCreateRequest(**payload)
            product = create_product_record(db, req)
            result_msg = (
                f"Succeeded: Added **{product['name']}** ({product['id']}, {product['brand']}, "
                f"{product['category']}) at {format_inr(product['price'])} with stock quantity "
                f"{product['stock_qty']} ({product['stock']})."
            )
            action_result: dict[str, Any] = {"product": product}

        elif action_type == "update_product":
            product_id = payload["product_id"]
            update_fields = payload["updates"]
            req = ProductUpdateRequest(**update_fields)
            product = update_product_record(db, product_id, req)
            result_msg = (
                f"Succeeded: Updated **{product['name']}** ({product['id']}). "
                f"Current state: {format_inr(product['price'])}, stock {product['stock_qty']} "
                f"({product['stock']}), featured={product['featured']}, archived={product['archived']}."
            )
            action_result = {"product": product}

        elif action_type == "archive_product":
            res = archive_product_record(db, payload["product_id"])
            result_msg = f"Succeeded: {res['message']}"
            action_result = res

        elif action_type == "update_order_status":
            req = OrderStatusUpdateRequest(**payload["updates"])
            order = update_order_tracking_record(db, int(payload["order_id"]), req)
            eta = f", demo arrival estimate {order['estimated_arrival']}" if order["estimated_arrival"] else ""
            result_msg = (
                f"Succeeded: Order TW-{order['id']:05d} is now "
                f"**{STATUS_LABELS.get(order['status'], order['status'])}**{eta}."
            )
            action_result = {"order": order}

        elif action_type == "set_financial_goal":
            goal_cents = round(float(payload["target_amount_inr"]) * 100)
            period = payload["period"]
            db.execute(
                """
                INSERT INTO app_metadata (key, value) VALUES ('financial_goal_cents', ?)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value
                """,
                (str(goal_cents),),
            )
            db.execute(
                """
                INSERT INTO app_metadata (key, value) VALUES ('financial_goal_period', ?)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value
                """,
                (period,),
            )
            db.commit()
            result_msg = (
                f"Succeeded: Saved store financial goal of {format_inr(goal_cents / 100)} "
                f"for {GOAL_PERIOD_LABELS.get(period, period)}."
            )
            action_result = {
                "target_amount_inr": goal_cents / 100,
                "period": period,
            }
        else:
            return {
                "executed": False,
                "succeeded": False,
                "reply": f"Unsupported action type: {action_type}.",
            }
    except (HTTPException, ValidationError) as exc:
        detail = exc.detail if isinstance(exc, HTTPException) else _validation_error_text(exc)
        db.execute(
            "UPDATE admin_pending_actions SET status = 'failed' WHERE id = ?",
            (action_id,),
        )
        db.commit()
        return {
            "executed": True,
            "succeeded": False,
            "reply": f"Failed: Could not apply that change ({detail}).",
        }
    except sqlite3.Error:
        db.execute(
            "UPDATE admin_pending_actions SET status = 'failed' WHERE id = ?",
            (action_id,),
        )
        db.commit()
        return {
            "executed": True,
            "succeeded": False,
            "reply": "Failed: A database error prevented saving that change.",
        }

    db.execute(
        "UPDATE admin_pending_actions SET status = 'executed' WHERE id = ?",
        (action_id,),
    )
    db.commit()
    return {
        "executed": True,
        "succeeded": True,
        "action_type": action_type,
        "summary": row["summary"],
        "result": action_result,
        "reply": result_msg,
    }


def _build_riko_tools(
    db: sqlite3.Connection,
    admin_session_id: str,
    staged_holder: dict[str, Any],
) -> dict[str, Any]:
    """Create explicit, parameterized query and action-proposal callables bound to this request."""

    def get_store_summary() -> dict[str, Any]:
        """Get storewide totals: revenue, order counts by status, catalogue counts, and customer counts."""

        totals = db.execute(
            "SELECT COUNT(*) AS orders, COALESCE(SUM(total_cents), 0) AS revenue_cents FROM orders"
        ).fetchone()
        status_rows = db.execute(
            "SELECT status, COUNT(*) AS count FROM orders GROUP BY status"
        ).fetchall()
        product_stats = db.execute(
            """
            SELECT COUNT(*) AS total,
                   SUM(CASE WHEN archived = 0 THEN 1 ELSE 0 END) AS active,
                   SUM(CASE WHEN archived = 1 THEN 1 ELSE 0 END) AS archived,
                   SUM(CASE WHEN archived = 0 AND stock = 'low-stock' THEN 1 ELSE 0 END) AS low_stock,
                   SUM(CASE WHEN archived = 0 AND stock = 'out-of-stock' THEN 1 ELSE 0 END) AS out_of_stock,
                   COALESCE(SUM(CASE WHEN archived = 0 THEN stock_qty ELSE 0 END), 0) AS total_units
            FROM products
            """
        ).fetchone()
        customers = db.execute("SELECT COUNT(*) AS count FROM users").fetchone()["count"]
        comments = db.execute("SELECT COUNT(*) AS count FROM comments").fetchone()["count"]
        week_start = (datetime.now(timezone.utc) - timedelta(days=7)).strftime("%Y-%m-%dT%H:%M:%SZ")
        week_rev = db.execute(
            "SELECT COALESCE(SUM(total_cents), 0) AS rev FROM orders WHERE created_at >= ?",
            (week_start,),
        ).fetchone()["rev"]

        return {
            "total_orders": totals["orders"],
            "total_revenue_inr": totals["revenue_cents"] / 100,
            "last_7_days_revenue_inr": week_rev / 100,
            "orders_by_status": {row["status"]: row["count"] for row in status_rows},
            "catalogue": {
                "total": product_stats["total"],
                "active": product_stats["active"] or 0,
                "archived": product_stats["archived"] or 0,
                "low_stock": product_stats["low_stock"] or 0,
                "out_of_stock": product_stats["out_of_stock"] or 0,
                "total_active_stock_units": product_stats["total_units"],
            },
            "customers": customers,
            "comments": comments,
        }

    def query_catalogue(
        query: str = "",
        category: str = "",
        brand: str = "",
        stock_filter: str = "",
        include_archived: bool = False,
        limit: int = 20,
        offset: int = 0,
    ) -> dict[str, Any]:
        """
        Review catalogue products and stock quantities with optional filtering and pagination.
        stock_filter can be '', 'in-stock', 'low-stock', 'out-of-stock', or 'attention' (low or out of stock).
        """

        capped_limit = max(1, min(int(limit), 50))
        safe_offset = max(0, int(offset))
        conditions: list[str] = []
        values: list[Any] = []

        if not include_archived:
            conditions.append("archived = 0")
        if query.strip():
            like = f"%{query.strip()}%"
            conditions.append("(LOWER(name) LIKE LOWER(?) OR LOWER(brand) LIKE LOWER(?) OR LOWER(id) = LOWER(?))")
            values.extend([like, like, query.strip()])
        if category.strip():
            conditions.append("LOWER(category) = LOWER(?)")
            values.append(category.strip())
        if brand.strip():
            conditions.append("LOWER(brand) = LOWER(?)")
            values.append(brand.strip())

        sf = stock_filter.strip().lower()
        if sf == "attention":
            conditions.append("stock != 'in-stock'")
        elif sf in ("in-stock", "low-stock", "out-of-stock"):
            conditions.append("stock = ?")
            values.append(sf)

        where_sql = f"WHERE {' AND '.join(conditions)}" if conditions else ""
        total = db.execute(
            f"SELECT COUNT(*) AS count FROM products {where_sql}",
            values,
        ).fetchone()["count"]

        rows = db.execute(
            f"""
            SELECT id, slug, name, brand, category, price_cents, stock, stock_qty, featured, archived
            FROM products
            {where_sql}
            ORDER BY archived ASC, stock_qty ASC, name ASC
            LIMIT ? OFFSET ?
            """,
            [*values, capped_limit, safe_offset],
        ).fetchall()

        return {
            "total_matching": total,
            "offset": safe_offset,
            "limit": capped_limit,
            "products": [
                {
                    "id": row["id"],
                    "slug": row["slug"],
                    "name": row["name"],
                    "brand": row["brand"],
                    "category": row["category"],
                    "price_inr": row["price_cents"] / 100,
                    "stock": row["stock"],
                    "stock_qty": row["stock_qty"],
                    "featured": bool(row["featured"]),
                    "archived": bool(row["archived"]),
                }
                for row in rows
            ],
        }

    def get_daily_sales_report(day: str = "today") -> dict[str, Any]:
        """
        Calculate exact sales metrics (orders, revenue, items sold) for one requested UTC day.
        Accepts 'today', 'yesterday', 'YYYY-MM-DD', or month-day text like 'Dec 4'.
        """

        target_date = _parse_requested_day(day)
        if target_date is None:
            return {
                "ok": False,
                "error": f"Could not parse date '{day}'. Use YYYY-MM-DD (for example 2026-12-09), 'today', or 'yesterday'.",
            }

        day_iso = target_date.isoformat()
        order_rows = db.execute(
            """
            SELECT id, status, total_cents, customer_name, created_at
            FROM orders
            WHERE substr(created_at, 1, 10) = ?
            ORDER BY id DESC
            """,
            (day_iso,),
        ).fetchall()

        revenue_cents = sum(row["total_cents"] for row in order_rows)
        order_count = len(order_rows)

        item_rows = db.execute(
            """
            SELECT order_items.product_name,
                   SUM(order_items.quantity) AS units,
                   SUM(order_items.line_total_cents) AS revenue_cents
            FROM order_items
            JOIN orders ON orders.id = order_items.order_id
            WHERE substr(orders.created_at, 1, 10) = ?
            GROUP BY order_items.product_id, order_items.product_name
            ORDER BY units DESC, revenue_cents DESC
            LIMIT 10
            """,
            (day_iso,),
        ).fetchall()

        oldest = db.execute("SELECT MIN(substr(created_at, 1, 10)) AS min_day, MAX(substr(created_at, 1, 10)) AS max_day FROM orders").fetchone()
        return {
            "ok": True,
            "date_utc": day_iso,
            "order_count": order_count,
            "revenue_inr": revenue_cents / 100,
            "average_order_value_inr": round((revenue_cents / order_count) / 100, 2) if order_count else 0,
            "data_coverage": {
                "earliest_order_date": oldest["min_day"] if oldest else None,
                "latest_order_date": oldest["max_day"] if oldest else None,
                "is_demo_data": True,
                "note": "Calculated from local demo SQLite order records (no live payment processor connected).",
            },
            "orders": [
                {
                    "order_code": f"TW-{row['id']:05d}",
                    "customer_name": row["customer_name"],
                    "status": row["status"],
                    "total_inr": row["total_cents"] / 100,
                    "created_at": row["created_at"],
                }
                for row in order_rows[:15]
            ],
            "top_items": [
                {
                    "product_name": row["product_name"],
                    "units": row["units"],
                    "revenue_inr": row["revenue_cents"] / 100,
                }
                for row in item_rows
            ],
        }

    def calculate_goal_progress(
        target_amount_inr: float | None = None,
        period: str = "month",
    ) -> dict[str, Any]:
        """
        Calculate exact progress toward a financial revenue goal from SQLite order records.
        period: 'today', 'week' (last 7 days), 'month' (last 30 days), or 'all_time'.
        """

        clean_period = period.strip().lower()
        if clean_period not in GOAL_PERIOD_LABELS:
            clean_period = "month"

        saved_goal_row = db.execute(
            "SELECT value FROM app_metadata WHERE key = 'financial_goal_cents'"
        ).fetchone()
        saved_period_row = db.execute(
            "SELECT value FROM app_metadata WHERE key = 'financial_goal_period'"
        ).fetchone()

        if target_amount_inr is None and saved_goal_row is not None:
            target_amount_inr = int(saved_goal_row["value"]) / 100
            if saved_period_row is not None and saved_period_row["value"] in GOAL_PERIOD_LABELS:
                clean_period = saved_period_row["value"]

        now = datetime.now(timezone.utc)
        today_iso = now.date().isoformat()
        week_iso = (now - timedelta(days=7)).strftime("%Y-%m-%dT%H:%M:%SZ")
        month_iso = (now - timedelta(days=30)).strftime("%Y-%m-%dT%H:%M:%SZ")

        today_stats = db.execute(
            "SELECT COUNT(*) AS n, COALESCE(SUM(total_cents), 0) AS rev FROM orders WHERE substr(created_at, 1, 10) = ?",
            (today_iso,),
        ).fetchone()
        week_stats = db.execute(
            "SELECT COUNT(*) AS n, COALESCE(SUM(total_cents), 0) AS rev FROM orders WHERE created_at >= ?",
            (week_iso,),
        ).fetchone()
        month_stats = db.execute(
            "SELECT COUNT(*) AS n, COALESCE(SUM(total_cents), 0) AS rev FROM orders WHERE created_at >= ?",
            (month_iso,),
        ).fetchone()
        all_stats = db.execute(
            "SELECT COUNT(*) AS n, COALESCE(SUM(total_cents), 0) AS rev FROM orders"
        ).fetchone()

        stats_by_period = {
            "today": today_stats,
            "week": week_stats,
            "month": month_stats,
            "all_time": all_stats,
        }

        if target_amount_inr is None or target_amount_inr <= 0:
            return {
                "goal_configured": False,
                "message": "No financial goal amount was specified or saved yet.",
                "available_revenue": {
                    "today_inr": today_stats["rev"] / 100,
                    "last_7_days_inr": week_stats["rev"] / 100,
                    "last_30_days_inr": month_stats["rev"] / 100,
                    "all_time_inr": all_stats["rev"] / 100,
                },
            }

        selected = stats_by_period[clean_period]
        actual_inr = selected["rev"] / 100
        pct = round((actual_inr / target_amount_inr) * 100, 1)
        remaining = max(0.0, target_amount_inr - actual_inr)
        surplus = max(0.0, actual_inr - target_amount_inr)

        return {
            "goal_configured": True,
            "period": clean_period,
            "period_label": GOAL_PERIOD_LABELS[clean_period],
            "target_amount_inr": target_amount_inr,
            "actual_revenue_inr": actual_inr,
            "order_count": selected["n"],
            "percent_achieved": pct,
            "remaining_inr": remaining,
            "surplus_inr": surplus,
            "goal_reached": actual_inr >= target_amount_inr,
            "is_demo_data": True,
            "note": "Calculated from local demo SQLite order records (no live payment processor connected).",
        }

    def query_orders(status: str = "", search: str = "", limit: int = 15) -> dict[str, Any]:
        """List recent orders or filter by status/order code/customer name."""

        capped = max(1, min(int(limit), 30))
        conditions: list[str] = []
        values: list[Any] = []

        clean_status = status.strip().lower()
        if clean_status in ORDER_STATUSES:
            conditions.append("status = ?")
            values.append(clean_status)

        clean_search = search.strip()
        if clean_search:
            order_match = re.match(r"^(?:tw-)?0*(\d+)$", clean_search.lower())
            if order_match:
                conditions.append("id = ?")
                values.append(int(order_match.group(1)))
            else:
                like = f"%{clean_search}%"
                conditions.append("(LOWER(customer_name) LIKE LOWER(?) OR LOWER(email) LIKE LOWER(?))")
                values.extend([like, like])

        where_sql = f"WHERE {' AND '.join(conditions)}" if conditions else ""
        total = db.execute(f"SELECT COUNT(*) AS count FROM orders {where_sql}", values).fetchone()["count"]
        rows = db.execute(
            f"""
            SELECT id, status, total_cents, customer_name, email,
                   created_at, accepted_at, shipped_at, out_for_delivery_at,
                   delivered_at, estimated_arrival
            FROM orders
            {where_sql}
            ORDER BY id DESC
            LIMIT ?
            """,
            [*values, capped],
        ).fetchall()

        return {
            "total_matching": total,
            "orders": [
                {
                    "order_code": f"TW-{row['id']:05d}",
                    "status": row["status"],
                    "status_label": STATUS_LABELS.get(row["status"], row["status"]),
                    "total_inr": row["total_cents"] / 100,
                    "customer_name": row["customer_name"],
                    "email": row["email"],
                    "created_at": row["created_at"],
                    "estimated_arrival": row["estimated_arrival"],
                }
                for row in rows
            ],
        }

    def query_customer_feedback(product_query: str = "", limit: int = 15) -> dict[str, Any]:
        """Retrieve customer comments from product pages, optionally filtered by product name."""

        capped = max(1, min(int(limit), 30))
        conditions: list[str] = []
        values: list[Any] = []
        if product_query.strip():
            like = f"%{product_query.strip()}%"
            conditions.append("(LOWER(products.name) LIKE LOWER(?) OR LOWER(products.slug) LIKE LOWER(?))")
            values.extend([like, like])

        where_sql = f"WHERE {' AND '.join(conditions)}" if conditions else ""
        total = db.execute(
            f"""
            SELECT COUNT(*) AS count
            FROM comments
            JOIN products ON products.id = comments.product_id
            {where_sql}
            """,
            values,
        ).fetchone()["count"]

        rows = db.execute(
            f"""
            SELECT comments.id, comments.body, comments.created_at, comments.session_id,
                   users.name AS user_name, products.name AS product_name, products.slug AS product_slug
            FROM comments
            JOIN users ON users.id = comments.user_id
            JOIN products ON products.id = comments.product_id
            {where_sql}
            ORDER BY comments.id DESC
            LIMIT ?
            """,
            [*values, capped],
        ).fetchall()

        return {
            "total_matching": total,
            "comments": [
                {
                    "id": row["id"],
                    "product_name": row["product_name"],
                    "product_slug": row["product_slug"],
                    "customer_name": row["user_name"],
                    "session_id": row["session_id"],
                    "body": row["body"],
                    "created_at": row["created_at"],
                }
                for row in rows
            ],
        }

    def _resolve_single_product(identifier: str) -> tuple[sqlite3.Row | None, list[dict[str, Any]]]:
        """Find one unambiguous product by ID, slug, exact name, or substring."""

        needle = identifier.strip()
        if not needle:
            return None, []

        exact = db.execute(
            """
            SELECT * FROM products
            WHERE LOWER(id) = LOWER(?) OR LOWER(slug) = LOWER(?) OR LOWER(name) = LOWER(?)
            """,
            (needle, needle, needle),
        ).fetchall()
        if len(exact) == 1:
            return exact[0], []
        if len(exact) > 1:
            return None, [{"id": r["id"], "name": r["name"], "price_inr": r["price_cents"] / 100} for r in exact[:6]]

        like = f"%{needle}%"
        partial = db.execute(
            "SELECT * FROM products WHERE LOWER(name) LIKE LOWER(?) ORDER BY archived ASC, name ASC LIMIT 8",
            (like,),
        ).fetchall()
        if len(partial) == 1:
            return partial[0], []
        return None, [{"id": r["id"], "name": r["name"], "price_inr": r["price_cents"] / 100} for r in partial[:6]]

    def propose_add_product(
        name: str,
        brand: str,
        category: str,
        price: float,
        stock_qty: int = 10,
        summary: str = "",
        description: str = "",
        featured: bool = False,
    ) -> dict[str, Any]:
        """Validate and stage a new product addition for explicit admin confirmation."""

        payload = {
            "name": name,
            "brand": brand,
            "category": category.lower().strip(),
            "price": price,
            "stock_qty": stock_qty,
            "summary": summary,
            "description": description,
            "featured": featured,
        }
        try:
            validated = ProductCreateRequest(**payload)
        except ValidationError as exc:
            return {
                "status": "validation_error",
                "error": _validation_error_text(exc),
                "valid_categories": list(PRODUCT_CATEGORIES),
            }

        summary_text = (
            f"Add new product '{validated.name}' ({validated.brand}, category: {validated.category}) "
            f"at {format_inr(validated.price)} with stock qty {validated.stock_qty}"
            + (" (featured)" if validated.featured else "")
            + "."
        )
        staged = _stage_pending_action(
            db,
            admin_session_id,
            "add_product",
            validated.model_dump(),
            summary_text,
        )
        staged_holder["pending_action"] = staged
        return {"status": "pending_confirmation", "pending_action": staged}

    def propose_update_product(
        product_identifier: str,
        price: float | None = None,
        stock_qty: int | None = None,
        stock: str | None = None,
        featured: bool | None = None,
        archived: bool | None = None,
        name: str | None = None,
        summary: str | None = None,
    ) -> dict[str, Any]:
        """Resolve an exact product, validate requested edits, and stage for admin confirmation."""

        product, candidates = _resolve_single_product(product_identifier)
        if product is None:
            if candidates:
                return {
                    "status": "ambiguous",
                    "error": "Multiple products match that name. Ask the admin to specify which exact product.",
                    "candidates": candidates,
                }
            return {
                "status": "not_found",
                "error": f"No product matched '{product_identifier}'.",
            }

        updates: dict[str, Any] = {}
        diff_parts: list[str] = []

        if name is not None and name.strip() != product["name"]:
            updates["name"] = name.strip()
            diff_parts.append(f"name: {product['name']} -> {updates['name']}")
        if price is not None:
            updates["price"] = float(price)
            diff_parts.append(f"price: {format_inr(product['price_cents'] / 100)} -> {format_inr(price)}")
        if stock_qty is not None:
            updates["stock_qty"] = int(stock_qty)
            diff_parts.append(f"stock qty: {product['stock_qty']} -> {int(stock_qty)}")
        elif stock is not None:
            updates["stock"] = stock.strip().lower()
            diff_parts.append(f"stock status: {product['stock']} -> {updates['stock']}")
        if featured is not None and bool(featured) != bool(product["featured"]):
            updates["featured"] = bool(featured)
            diff_parts.append(f"featured: {bool(product['featured'])} -> {bool(featured)}")
        if archived is not None and bool(archived) != bool(product["archived"]):
            updates["archived"] = bool(archived)
            diff_parts.append(f"archived: {bool(product['archived'])} -> {bool(archived)}")
        if summary is not None and summary.strip() != product["summary"]:
            updates["summary"] = summary.strip()
            diff_parts.append("summary updated")

        if not updates:
            return {
                "status": "no_changes",
                "error": "Specify at least one new field value (price, stock_qty, stock, featured, archived, or summary).",
            }

        try:
            validated = ProductUpdateRequest(**updates)
        except ValidationError as exc:
            return {"status": "validation_error", "error": _validation_error_text(exc)}

        clean_updates = validated.model_dump(exclude_none=True)
        summary_text = f"Update {product['name']} ({product['id']}): " + "; ".join(diff_parts) + "."
        staged = _stage_pending_action(
            db,
            admin_session_id,
            "update_product",
            {"product_id": product["id"], "updates": clean_updates},
            summary_text,
        )
        staged_holder["pending_action"] = staged
        return {"status": "pending_confirmation", "pending_action": staged}

    def propose_archive_product(product_identifier: str) -> dict[str, Any]:
        """Validate and stage archiving a product for explicit admin confirmation."""

        product, candidates = _resolve_single_product(product_identifier)
        if product is None:
            if candidates:
                return {"status": "ambiguous", "candidates": candidates}
            return {"status": "not_found", "error": f"No product matched '{product_identifier}'."}

        summary_text = (
            f"Archive {product['name']} ({product['id']}) from the public storefront "
            "(past orders remain intact)."
        )
        staged = _stage_pending_action(
            db,
            admin_session_id,
            "archive_product",
            {"product_id": product["id"]},
            summary_text,
        )
        staged_holder["pending_action"] = staged
        return {"status": "pending_confirmation", "pending_action": staged}

    def propose_update_order_status(
        order_ref: str,
        status: str,
        estimated_arrival: str | None = None,
    ) -> dict[str, Any]:
        """Validate and stage an order progress update for explicit admin confirmation."""

        match = re.search(r"(\d+)", order_ref)
        if not match:
            return {"status": "validation_error", "error": "Provide a valid order ID like TW-00005."}

        order_id = int(match.group(1))
        order = db.execute("SELECT id, status FROM orders WHERE id = ?", (order_id,)).fetchone()
        if order is None:
            return {"status": "not_found", "error": f"Order TW-{order_id:05d} was not found."}

        try:
            validated = OrderStatusUpdateRequest(status=status, estimated_arrival=estimated_arrival)
        except ValidationError as exc:
            return {"status": "validation_error", "error": _validation_error_text(exc)}

        summary_text = (
            f"Update order TW-{order_id:05d} status: {STATUS_LABELS.get(order['status'], order['status'])} "
            f"-> {STATUS_LABELS.get(validated.status or '', validated.status)}"
            + (f" (demo arrival estimate: {validated.estimated_arrival})" if validated.estimated_arrival else "")
            + "."
        )
        staged = _stage_pending_action(
            db,
            admin_session_id,
            "update_order_status",
            {"order_id": order_id, "updates": validated.model_dump(exclude_none=True)},
            summary_text,
        )
        staged_holder["pending_action"] = staged
        return {"status": "pending_confirmation", "pending_action": staged}

    def propose_set_financial_goal(
        target_amount_inr: float,
        period: str = "month",
    ) -> dict[str, Any]:
        """Stage saving a store financial goal in app_metadata."""

        if target_amount_inr <= 0 or target_amount_inr > 1_000_000_000:
            return {"status": "validation_error", "error": "Goal amount must be positive."}
        clean_period = period.strip().lower()
        if clean_period not in GOAL_PERIOD_LABELS:
            clean_period = "month"

        summary_text = (
            f"Set store financial goal to {format_inr(target_amount_inr)} "
            f"for {GOAL_PERIOD_LABELS[clean_period]}."
        )
        staged = _stage_pending_action(
            db,
            admin_session_id,
            "set_financial_goal",
            {"target_amount_inr": float(target_amount_inr), "period": clean_period},
            summary_text,
        )
        staged_holder["pending_action"] = staged
        return {"status": "pending_confirmation", "pending_action": staged}

    return {
        "get_store_summary": get_store_summary,
        "query_catalogue": query_catalogue,
        "get_daily_sales_report": get_daily_sales_report,
        "calculate_goal_progress": calculate_goal_progress,
        "query_orders": query_orders,
        "query_customer_feedback": query_customer_feedback,
        "propose_add_product": propose_add_product,
        "propose_update_product": propose_update_product,
        "propose_archive_product": propose_archive_product,
        "propose_update_order_status": propose_update_order_status,
        "propose_set_financial_goal": propose_set_financial_goal,
    }


def _fallback_riko_reply(
    db: sqlite3.Connection,
    message: str,
    tools: dict[str, Any],
) -> tuple[str, dict[str, Any] | None]:
    """Deterministic Python handler for Riko when Gemini is unconfigured or unavailable."""

    lower = message.lower().strip()

    # 1. Order status update intents (e.g., "update order TW-00005 to shipped")
    order_cmd = re.search(
        r"(?:update|set|mark|advance|move)\s+order\s+(?:tw-|#)?0*(\d+)\s+(?:status\s+)?(?:to\s+)?(accepted|shipped|out[- ]for[- ]delivery|delivered)",
        lower,
    )
    if order_cmd:
        status_norm = order_cmd.group(2).replace(" ", "-")
        eta_match = re.search(r"(\d{4}-\d{2}-\d{2})", lower)
        res = tools["propose_update_order_status"](
            order_ref=f"TW-{int(order_cmd.group(1)):05d}",
            status=status_norm,
            estimated_arrival=eta_match.group(1) if eta_match else None,
        )
        if res.get("status") == "pending_confirmation":
            pa = res["pending_action"]
            return f"Please confirm this order update:\n• {pa['summary']}", pa
        return res.get("error", "Could not stage that order update."), None

    # 2. Product update / archive intents
    if any(verb in lower for verb in ("update", "change", "set", "edit", "archive", "restore")) and any(
        field in lower for field in ("price", "stock", "quantity", "qty", "archive", "restore", "feature", "unfeature")
    ):
        price_match = re.search(r"price\s+(?:to\s+)?₹?\s*([\d,]+(?:\.\d+)?)", lower)
        qty_match = re.search(r"(?:stock(?:\s*(?:qty|quantity))?|quantity|qty)\s+(?:to\s+)?(\d+)", lower)
        stock_word_match = re.search(r"\b(in-stock|low-stock|out-of-stock)\b", lower)
        wants_archive = "archive" in lower and "unarchive" not in lower and "restore" not in lower
        wants_restore = "restore" in lower or "unarchive" in lower
        wants_feature = True if re.search(r"\bfeature\b", lower) else (False if "unfeature" in lower else None)

        product_rows = db.execute("SELECT id, name FROM products ORDER BY LENGTH(name) DESC").fetchall()
        matched_row = next(
            (r for r in product_rows if r["name"].lower() in lower or r["id"].lower() in lower.split()),
            None,
        )

        if matched_row is None:
            ignored = {
                "update", "change", "set", "edit", "archive", "restore", "unarchive",
                "feature", "unfeature", "price", "stock", "quantity", "qty", "to",
                "of", "the", "product", "status",
            }
            words = [w for w in re.findall(r"[a-z0-9]{3,}", lower) if w not in ignored]
            if words:
                res = tools["query_catalogue"](query=words[0], include_archived=True, limit=6)
                if res["total_matching"] > 1:
                    names = ", ".join(f"{p['name']} ({p['id']})" for p in res["products"])
                    return (
                        f"Several products matched '{words[0]}': {names}. "
                        "Which exact product name or ID should I update?",
                        None,
                    )
                if res["total_matching"] == 1:
                    matched_row = res["products"][0]

        if not matched_row:
            return (
                "I couldn't find a matching product to update. Please specify the exact product name or ID (for example, p01).",
                None,
            )

        if wants_archive:
            res = tools["propose_archive_product"](product_identifier=matched_row["id"])
        elif price_match or qty_match or stock_word_match or wants_restore or wants_feature is not None:
            res = tools["propose_update_product"](
                product_identifier=matched_row["id"],
                price=float(price_match.group(1).replace(",", "")) if price_match else None,
                stock_qty=int(qty_match.group(1)) if qty_match else None,
                stock=stock_word_match.group(1) if stock_word_match else None,
                featured=wants_feature,
                archived=False if wants_restore else None,
            )
        else:
            res = {"error": "Tell me which field to update (price, stock quantity, featured, or archive)."}

        if res.get("status") == "pending_confirmation":
            pa = res["pending_action"]
            return (
                f"Please confirm this change before I save it:\n• {pa['summary']}",
                pa,
            )
        return res.get("error", "Could not stage that product update."), None

    # 2. Add product intent in plain text (guided)
    if lower.startswith("add product") or "add a new product" in lower:
        # Support key=value or structured phrasing, otherwise ask cleanly for missing fields.
        name_m = re.search(r"name\s*[:=]\s*([^,;]+)", message, re.I)
        brand_m = re.search(r"brand\s*[:=]\s*([^,;]+)", message, re.I)
        cat_m = re.search(r"category\s*[:=]\s*([^,;]+)", message, re.I)
        price_m = re.search(r"price\s*[:=]\s*₹?\s*([\d,]+(?:\.\d+)?)", message, re.I)
        qty_m = re.search(r"(?:qty|stock_qty|quantity)\s*[:=]\s*(\d+)", message, re.I)

        if name_m and brand_m and cat_m and price_m:
            res = tools["propose_add_product"](
                name=name_m.group(1).strip(),
                brand=brand_m.group(1).strip(),
                category=cat_m.group(1).strip().lower(),
                price=float(price_m.group(1).replace(",", "")),
                stock_qty=int(qty_m.group(1)) if qty_m else 10,
            )
            if res.get("status") == "pending_confirmation":
                pa = res["pending_action"]
                return (
                    f"Please confirm adding this product:\n• {pa['summary']}",
                    pa,
                )
            return res.get("error", "Could not validate that product."), None

        return (
            "I can add a product for you. Please provide: Name, Brand, Category "
            f"({', '.join(PRODUCT_CATEGORIES)}), Price in ₹, and optional Stock quantity.\n"
            "Example: `Add product Name: Keychron Q1 Pro, Brand: Keychron, Category: keyboards, Price: 18999, Qty: 12`",
            None,
        )

    # 3. Financial goal progress
    if any(w in lower for w in ("goal", "target", "milestone", "objective")):
        target, period = _extract_goal_from_text(message)
        if any(w in lower for w in ("set goal", "set financial goal", "save goal")) and target:
            res = tools["propose_set_financial_goal"](target_amount_inr=target, period=period)
            if res.get("status") == "pending_confirmation":
                pa = res["pending_action"]
                return f"Please confirm saving this store goal:\n• {pa['summary']}", pa
            return res.get("error", "Invalid goal."), None

        report = tools["calculate_goal_progress"](target_amount_inr=target, period=period)
        if not report["goal_configured"]:
            rev = report["available_revenue"]
            return (
                "No target amount was specified or saved yet. Here is your current revenue:\n"
                f"• Today (UTC): {format_inr(rev['today_inr'], 2)}\n"
                f"• Last 7 days: {format_inr(rev['last_7_days_inr'], 2)}\n"
                f"• Last 30 days: {format_inr(rev['last_30_days_inr'], 2)}\n"
                f"• All time: {format_inr(rev['all_time_inr'], 2)}\n\n"
                "Tell me a target amount and period (for example: 'Calculate progress toward a ₹10,00,000 goal this month').",
                None,
            )

        status_line = (
            f"Goal reached with a surplus of {format_inr(report['surplus_inr'], 2)}."
            if report["goal_reached"]
            else f"{format_inr(report['remaining_inr'], 2)} remaining to hit the goal."
        )
        return (
            f"Financial goal progress ({report['period_label']}):\n"
            f"• Target: {format_inr(report['target_amount_inr'], 2)}\n"
            f"• Actual revenue: {format_inr(report['actual_revenue_inr'], 2)} across {report['order_count']} order(s)\n"
            f"• Progress: {report['percent_achieved']}%\n"
            f"• {status_line}\n"
            f"• Note: Figures come from local demo SQLite order records (incomplete if external payments or offline sales are outside this demo database).",
            None,
        )

    # 4. Daily sales report (specific day or general sales)
    requested_day = _parse_requested_day(message)
    if requested_day is not None or any(w in lower for w in ("sale", "revenue", "report", "money", "earnings")):
        if requested_day is not None:
            daily = tools["get_daily_sales_report"](day=requested_day.isoformat())
            cov = daily.get("data_coverage") or {}
            span = (
                f" Recorded demo orders span {cov.get('earliest_order_date')} to {cov.get('latest_order_date')}."
                if cov.get("earliest_order_date")
                else " No orders are recorded in the demo database yet."
            )
            if not daily["order_count"]:
                return (
                    f"Sales report for {daily['date_utc']} (UTC): 0 orders and ₹0.00 revenue.\n"
                    f"Note: Based on local demo SQLite order records.{span}",
                    None,
                )
            order_lines = [
                f"• {o['order_code']} · {o['customer_name']} · {o['status']} · {format_inr(o['total_inr'], 2)}"
                for o in daily["orders"]
            ]
            item_lines = [
                f"• {i['product_name']} × {i['units']} ({format_inr(i['revenue_inr'], 2)})"
                for i in daily["top_items"][:5]
            ]
            return (
                f"Sales report for {daily['date_utc']} (UTC):\n"
                f"• Orders: {daily['order_count']}\n"
                f"• Revenue: {format_inr(daily['revenue_inr'], 2)} "
                f"(avg {format_inr(daily['average_order_value_inr'], 2)})\n"
                + ("Orders:\n" + "\n".join(order_lines) + "\n" if order_lines else "")
                + ("Items sold:\n" + "\n".join(item_lines) + "\n" if item_lines else "")
                + "Note: Figures are calculated from local demo SQLite order records (no live payment processor connected).",
                None,
            )

        summary = tools["get_store_summary"]()
        return (
            f"Store sales overview (local demo records):\n"
            f"• Total revenue: {format_inr(summary['total_revenue_inr'], 2)} across {summary['total_orders']} order(s)\n"
            f"• Last 7 days revenue: {format_inr(summary['last_7_days_revenue_inr'], 2)}\n"
            "Ask about a specific day (e.g. 'Sales report for today' or 'Sales on 2026-12-04') "
            "or a financial goal (e.g. 'Progress toward a ₹10,00,000 goal').",
            None,
        )

    # 5. Stock quantities & catalogue review
    if any(w in lower for w in ("stock", "quantity", "quantities", "inventory", "restock", "catalogue", "catalog", "product")):
        stock_filter = ""
        if "out of stock" in lower or "out-of-stock" in lower:
            stock_filter = "out-of-stock"
        elif "low" in lower or "restock" in lower or "attention" in lower:
            stock_filter = "attention"

        matched_cat = next((c for c in PRODUCT_CATEGORIES if c in lower or c.rstrip("s") in lower), "")
        cat_res = tools["query_catalogue"](
            category=matched_cat,
            stock_filter=stock_filter,
            include_archived=("archived" in lower),
            limit=20,
        )
        if not cat_res["products"]:
            return "No matching products found for that inventory filter.", None

        lines = [
            f"• {p['id']} · {p['name']} ({p['category']}) — {format_inr(p['price_inr'])} · qty {p['stock_qty']} ({p['stock']})"
            + (" [archived]" if p["archived"] else "")
            for p in cat_res["products"]
        ]
        heading = (
            f"Showing {len(cat_res['products'])} of {cat_res['total_matching']} matching products:"
        )
        return heading + "\n" + "\n".join(lines), None

    # 6. Orders
    if any(w in lower for w in ("order", "shipping", "delivery", "tracking")):
        ord_res = tools["query_orders"](limit=10)
        if not ord_res["orders"]:
            return "There are no orders in the database yet.", None
        lines = [
            f"• {o['order_code']} · {o['customer_name']} · {o['status_label']} · {format_inr(o['total_inr'], 2)}"
            + (f" · demo ETA {o['estimated_arrival']}" if o["estimated_arrival"] else "")
            for o in ord_res["orders"]
        ]
        return f"Latest orders ({ord_res['total_matching']} total):\n" + "\n".join(lines), None

    # 7. Customer feedback
    if any(w in lower for w in ("comment", "feedback", "review", "customer")):
        fb = tools["query_customer_feedback"](limit=10)
        if not fb["comments"]:
            return "There are no customer comments recorded yet.", None
        lines = [
            f"• {c['product_name']} — {c['customer_name']} ({c['session_id']}): “{c['body']}”"
            for c in fb["comments"]
        ]
        return f"Customer feedback ({fb['total_matching']} total):\n" + "\n".join(lines), None

    summary = tools["get_store_summary"]()
    return (
        f"Hello, I'm Riko. Store snapshot: {summary['catalogue']['active']} active products "
        f"({summary['catalogue']['low_stock']} low stock, {summary['catalogue']['out_of_stock']} out of stock), "
        f"{summary['total_orders']} orders totaling {format_inr(summary['total_revenue_inr'], 2)}, "
        f"and {summary['comments']} customer comments.\n\n"
        "Ask me for stock quantities, a specific day's sales report, financial goal progress, "
        "customer feedback, or to add/update a product.",
        None,
    )


def handle_riko_message(
    db: sqlite3.Connection,
    *,
    admin_session_id: str,
    message: str,
    history: list[dict[str, str]],
    confirm_action_id: str | None = None,
    cancel_action_id: str | None = None,
) -> dict[str, Any]:
    """Process an authenticated admin request to Riko."""

    if confirm_action_id:
        outcome = execute_pending_action(db, admin_session_id, confirm_action_id, "confirm")
        return {
            "reply": outcome["reply"],
            "source": "validated-action",
            "mode": "validated-action",
            "note": "Explicit admin confirmation processed.",
            "pending_action": None,
            "action_result": outcome,
        }

    if cancel_action_id:
        outcome = execute_pending_action(db, admin_session_id, cancel_action_id, "cancel")
        return {
            "reply": outcome["reply"],
            "source": "validated-action",
            "mode": "validated-action",
            "note": "Pending action cancelled by admin.",
            "pending_action": None,
            "action_result": outcome,
        }

    # Allow typed "confirm" / "cancel" when a pending action exists for this session.
    normalized = message.strip().lower().rstrip(".!")
    pending_row = db.execute(
        """
        SELECT id FROM admin_pending_actions
        WHERE admin_session_id = ? AND status = 'pending' AND expires_at > ?
        ORDER BY created_at DESC LIMIT 1
        """,
        (admin_session_id, now_iso()),
    ).fetchone()

    if pending_row is not None and normalized in CONFIRM_WORDS:
        outcome = execute_pending_action(db, admin_session_id, pending_row["id"], "confirm")
        return {
            "reply": outcome["reply"],
            "source": "validated-action",
            "mode": "validated-action",
            "note": "Explicit admin confirmation processed.",
            "pending_action": None,
            "action_result": outcome,
        }

    if pending_row is not None and normalized in CANCEL_WORDS:
        outcome = execute_pending_action(db, admin_session_id, pending_row["id"], "cancel")
        return {
            "reply": outcome["reply"],
            "source": "validated-action",
            "mode": "validated-action",
            "note": "Pending action cancelled by admin.",
            "pending_action": None,
            "action_result": outcome,
        }

    staged_holder: dict[str, Any] = {"pending_action": None}
    tools = _build_riko_tools(db, admin_session_id, staged_holder)
    bounded_history = history[-8:]

    ai_result = run_gemini_with_tools(
        system_instruction=RIKO_SYSTEM_INSTRUCTION,
        user_prompt=message,
        tools=tools,
        history=bounded_history,
        temperature=0.2,
    )

    if ai_result.ok and ai_result.text:
        return {
            "reply": ai_result.text,
            "source": "gemini",
            "mode": "gemini",
            "note": "Riko (Gemini AI + validated store queries).",
            "pending_action": staged_holder["pending_action"],
            "action_result": None,
        }

    fallback_text, fallback_pending = _fallback_riko_reply(db, message, tools)
    mode = {
        "unconfigured": "local-fallback",
        "timeout": "timeout-fallback",
    }.get(ai_result.mode, "unavailable-fallback")
    note = (
        "Local SQLite mode (set GEMINI_API_KEY in the backend environment for Gemini AI)."
        if mode == "local-fallback"
        else "Gemini AI temporarily unavailable; answered from validated local SQLite queries."
    )
    return {
        "reply": fallback_text,
        "source": mode,
        "mode": mode,
        "note": note,
        "pending_action": staged_holder["pending_action"] or fallback_pending,
        "action_result": None,
    }
