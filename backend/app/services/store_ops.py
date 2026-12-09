"""
store_ops.py — shared, validated database mutations for products and orders.

Both the REST admin endpoints (`routers/admin.py`) and Riko's confirmed actions
(`services/riko_assistant.py`) call these exact functions so validation,
timestamps, and stock synchronization always stay consistent.
"""

import json
import re
import sqlite3
from datetime import datetime, timezone

from fastapi import HTTPException, status

from app.database import default_qty_for_stock, sync_stock_label
from app.routers.orders import _order_dict
from app.routers.products import _product_dict
from app.schemas import (
    ORDER_STATUSES,
    OrderStatusUpdateRequest,
    ProductCreateRequest,
    ProductUpdateRequest,
)
from app.security import now_iso


def format_inr(amount: float, decimals: int = 0) -> str:
    """Format an INR amount cleanly for human-readable replies."""

    if decimals > 0:
        return f"₹{amount:,.{decimals}f}"
    if float(amount).is_integer():
        return f"₹{amount:,.0f}"
    return f"₹{amount:,.2f}"


def admin_product_dict(row: sqlite3.Row) -> dict:
    """Serialize a product row with the admin-only archived flag."""

    product = _product_dict(row)
    product["archived"] = bool(row["archived"])
    return product


def resolve_stock_and_qty(
    stock: str | None,
    stock_qty: int | None,
    current_qty: int | None = None,
) -> tuple[str, int]:
    """
    Keep qualitative stock badge (`in-stock` / `low-stock` / `out-of-stock`)
    and numeric `stock_qty` synchronized.
    """

    if stock_qty is not None:
        qty = max(0, int(stock_qty))
        return sync_stock_label(qty), qty

    if stock is not None:
        if stock == "out-of-stock":
            return "out-of-stock", 0
        if stock == "low-stock":
            qty = current_qty if (current_qty is not None and 1 <= current_qty <= 5) else 3
            return "low-stock", qty
        qty = current_qty if (current_qty is not None and current_qty > 5) else 15
        return "in-stock", qty

    qty = current_qty if current_qty is not None else 12
    return sync_stock_label(qty), qty


def _next_product_id(db: sqlite3.Connection) -> str:
    """Find the next free product id such as p49."""

    numbers = []
    for row in db.execute("SELECT id FROM products").fetchall():
        product_id = row["id"]
        if product_id.startswith("p") and product_id[1:].isdigit():
            numbers.append(int(product_id[1:]))

    return f"p{max(numbers, default=0) + 1:02d}"


def _unique_slug(db: sqlite3.Connection, name: str) -> str:
    """Turn a product name into a slug that is not already used."""

    base = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or "product"
    slug = base
    suffix = 2

    while db.execute("SELECT 1 FROM products WHERE slug = ?", (slug,)).fetchone():
        slug = f"{base}-{suffix}"
        suffix += 1

    return slug


def create_product_record(
    db: sqlite3.Connection,
    payload: ProductCreateRequest,
) -> dict:
    """Validate and insert a new product row into SQLite."""

    product_id = _next_product_id(db)
    slug = _unique_slug(db, payload.name)
    image_url = payload.image_url or "/placeholder.svg"
    images = [{"src": image_url, "alt": payload.name}]

    if payload.stock is None and payload.stock_qty is None:
        stock_label, stock_qty = "in-stock", default_qty_for_stock("in-stock", product_id)
    else:
        stock_label, stock_qty = resolve_stock_and_qty(payload.stock, payload.stock_qty)

    summary = payload.summary.strip() or payload.description.strip()[:140] or (
        f"{payload.brand} {payload.name} in {payload.category}."
    )
    description = payload.description.strip() or summary

    db.execute(
        """
        INSERT INTO products
            (id, slug, name, brand, category, price_cents, stock, stock_qty, summary,
             description, specs_json, images_json, featured, archived, released_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
        """,
        (
            product_id,
            slug,
            payload.name,
            payload.brand,
            payload.category,
            round(payload.price * 100),
            stock_label,
            stock_qty,
            summary,
            description,
            "[]",
            json.dumps(images),
            1 if payload.featured else 0,
            datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        ),
    )
    db.commit()

    row = db.execute("SELECT * FROM products WHERE id = ?", (product_id,)).fetchone()
    return admin_product_dict(row)


def update_product_record(
    db: sqlite3.Connection,
    product_id: str,
    payload: ProductUpdateRequest,
) -> dict:
    """Validate and apply partial updates to an existing product."""

    row = db.execute("SELECT * FROM products WHERE id = ?", (product_id,)).fetchone()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Product not found.",
        )

    changes: list[str] = []
    values: list[object] = []

    if payload.name is not None:
        changes.append("name = ?")
        values.append(payload.name)

    if payload.brand is not None:
        changes.append("brand = ?")
        values.append(payload.brand)

    if payload.category is not None:
        changes.append("category = ?")
        values.append(payload.category)

    if payload.price is not None:
        changes.append("price_cents = ?")
        values.append(round(payload.price * 100))

    if payload.stock is not None or payload.stock_qty is not None:
        stock_label, stock_qty = resolve_stock_and_qty(
            payload.stock,
            payload.stock_qty,
            row["stock_qty"],
        )
        changes.extend(["stock = ?", "stock_qty = ?"])
        values.extend([stock_label, stock_qty])

    if payload.summary is not None:
        changes.append("summary = ?")
        values.append(payload.summary.strip())

    if payload.description is not None:
        changes.append("description = ?")
        values.append(payload.description.strip())

    if payload.featured is not None:
        changes.append("featured = ?")
        values.append(1 if payload.featured else 0)

    if payload.archived is not None:
        changes.append("archived = ?")
        values.append(1 if payload.archived else 0)

    if not changes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Send at least one field to update.",
        )

    db.execute(
        f"UPDATE products SET {', '.join(changes)} WHERE id = ?",
        [*values, product_id],
    )
    db.commit()

    updated = db.execute("SELECT * FROM products WHERE id = ?", (product_id,)).fetchone()
    return admin_product_dict(updated)


def archive_product_record(db: sqlite3.Connection, product_id: str) -> dict:
    """Archive a product while preserving past order line items."""

    row = db.execute("SELECT * FROM products WHERE id = ?", (product_id,)).fetchone()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Product not found.",
        )

    db.execute(
        "UPDATE products SET archived = 1, stock = 'out-of-stock', stock_qty = 0 WHERE id = ?",
        (product_id,),
    )
    db.commit()
    return {"message": f"{row['name']} has been removed from the shop."}


def update_order_tracking_record(
    db: sqlite3.Connection,
    order_id: int,
    payload: OrderStatusUpdateRequest,
) -> dict:
    """
    Update an order's fulfillment stage and/or demo arrival estimate.

    Stage timestamps stay consistent with the order's current stage:
    advancing fills any earlier missing stage timestamps, and stepping back
    clears later stage timestamps.
    """

    order = db.execute("SELECT * FROM orders WHERE id = ?", (order_id,)).fetchone()
    if order is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Order not found.",
        )

    if (
        payload.status is None
        and payload.estimated_arrival is None
        and not payload.clear_estimated_arrival
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Provide a new status or arrival estimate.",
        )

    now = now_iso()
    current_status = "accepted" if order["status"] == "placed" else order["status"]
    if current_status not in ORDER_STATUSES:
        current_status = "accepted"

    next_status = payload.status or current_status
    if next_status not in ORDER_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported order status.",
        )

    current_index = ORDER_STATUSES.index(current_status)
    stage_index = ORDER_STATUSES.index(next_status)
    if stage_index < current_index:
        stage_names = {
            "accepted": "Accepted",
            "shipped": "Shipped",
            "out-for-delivery": "Out for delivery",
            "delivered": "Delivered",
        }
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Cannot move order backwards from {stage_names[current_status]} "
                f"to {stage_names[next_status]}. Orders advance forward: "
                "Accepted → Shipped → Out for delivery → Delivered."
            ),
        )

    accepted_at = order["accepted_at"] or order["created_at"] or now
    shipped_at = order["shipped_at"]
    out_at = order["out_for_delivery_at"]
    delivered_at = order["delivered_at"]

    if stage_index >= 1:
        shipped_at = shipped_at or now
    else:
        shipped_at = None

    if stage_index >= 2:
        out_at = out_at or now
    else:
        out_at = None

    if stage_index >= 3:
        delivered_at = delivered_at or now
    else:
        delivered_at = None

    estimated_arrival = order["estimated_arrival"]
    if payload.clear_estimated_arrival:
        estimated_arrival = None
    elif payload.estimated_arrival is not None:
        estimated_arrival = payload.estimated_arrival

    db.execute(
        """
        UPDATE orders
        SET status = ?,
            accepted_at = ?,
            shipped_at = ?,
            out_for_delivery_at = ?,
            delivered_at = ?,
            estimated_arrival = ?,
            updated_at = ?
        WHERE id = ?
        """,
        (
            next_status,
            accepted_at,
            shipped_at,
            out_at,
            delivered_at,
            estimated_arrival,
            now,
            order_id,
        ),
    )
    db.commit()

    updated = db.execute("SELECT * FROM orders WHERE id = ?", (order_id,)).fetchone()
    return _order_dict(db, updated)
