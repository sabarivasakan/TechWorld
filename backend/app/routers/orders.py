"""
orders.py — checkout and order history.

Checkout requires a login. That is enforced by `Depends(get_current_user)`,
which returns 401 when the request has no valid session token.

Important: the browser only sends product IDs and quantities. The backend
looks up the real prices in the database and calculates the total itself.
Never trust a price sent by a browser.
"""

import sqlite3

from fastapi import APIRouter, Depends, HTTPException, status

from app.database import get_db, sync_stock_label
from app.dependencies import get_current_user
from app.schemas import OrderCreateRequest, OrderResponse
from app.security import now_iso

router = APIRouter(prefix="/api/orders", tags=["orders"])

# Free shipping in this demo. Change it here if you want to practise totals.
SHIPPING_CENTS = 0


def _order_dict(db: sqlite3.Connection, order: sqlite3.Row) -> dict:
    """Build the JSON response for one order, including its line items."""

    item_rows = db.execute(
        """
        SELECT product_id, product_name, unit_price_cents, quantity, line_total_cents
        FROM order_items
        WHERE order_id = ?
        ORDER BY id ASC
        """,
        (order["id"],),
    ).fetchall()

    return {
        "id": order["id"],
        "status": order["status"],
        "subtotal": order["subtotal_cents"] / 100,
        "shipping": order["shipping_cents"] / 100,
        "total": order["total_cents"] / 100,
        "customer_name": order["customer_name"],
        "email": order["email"],
        "phone": order["phone"],
        "address": order["address"],
        "city": order["city"],
        "postal_code": order["postal_code"],
        "country": order["country"],
        "created_at": order["created_at"],
        "accepted_at": order["accepted_at"] or order["created_at"],
        "shipped_at": order["shipped_at"],
        "out_for_delivery_at": order["out_for_delivery_at"],
        "delivered_at": order["delivered_at"],
        "estimated_arrival": order["estimated_arrival"],
        "updated_at": order["updated_at"] or order["created_at"],
        "is_demo_tracking": True,
        "items": [
            {
                "product_id": row["product_id"],
                "product_name": row["product_name"],
                "unit_price": row["unit_price_cents"] / 100,
                "quantity": row["quantity"],
                "line_total": row["line_total_cents"] / 100,
            }
            for row in item_rows
        ],
    }


def create_customer_order_record(
    db: sqlite3.Connection,
    user: sqlite3.Row,
    payload: OrderCreateRequest,
) -> dict:
    """Validate cart/item quantities, check stock, deduct inventory, and insert an order atomically."""

    quantities: dict[str, int] = {}
    for item in payload.items:
        quantities[item.product_id] = quantities.get(item.product_id, 0) + item.quantity

    placeholders = ", ".join("?" for _ in quantities)
    product_rows = db.execute(
        f"""
        SELECT id, name, price_cents, stock, stock_qty, archived
        FROM products
        WHERE id IN ({placeholders})
        """,
        tuple(quantities.keys()),
    ).fetchall()

    products = {row["id"]: row for row in product_rows}

    if len(products) != len(quantities):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="One or more products in your order are no longer available.",
        )

    subtotal_cents = 0
    order_items = []

    for product_id, quantity in quantities.items():
        product = products[product_id]

        if product["archived"]:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"{product['name']} is no longer available.",
            )

        if quantity > 99:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Maximum quantity per product is 99 ({product['name']}).",
            )

        if product["stock"] == "out-of-stock" or product["stock_qty"] <= 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"{product['name']} is out of stock.",
            )

        if quantity > product["stock_qty"]:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"Only {product['stock_qty']} unit(s) of {product['name']} "
                    "are currently available."
                ),
            )

        line_total_cents = product["price_cents"] * quantity
        subtotal_cents += line_total_cents

        order_items.append(
            {
                "product_id": product["id"],
                "product_name": product["name"],
                "unit_price_cents": product["price_cents"],
                "quantity": quantity,
                "line_total_cents": line_total_cents,
                "remaining_qty": product["stock_qty"] - quantity,
            }
        )

    shipping_cents = SHIPPING_CENTS
    total_cents = subtotal_cents + shipping_cents
    timestamp = now_iso()

    with db:
        cursor = db.execute(
            """
            INSERT INTO orders
                (user_id, status, subtotal_cents, shipping_cents, total_cents,
                 customer_name, email, phone, address, city, postal_code, country,
                 created_at, accepted_at, updated_at)
            VALUES (?, 'accepted', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                user["id"],
                subtotal_cents,
                shipping_cents,
                total_cents,
                payload.customer_name,
                payload.email,
                payload.phone,
                payload.address,
                payload.city,
                payload.postal_code,
                payload.country,
                timestamp,
                timestamp,
                timestamp,
            ),
        )

        order_id = cursor.lastrowid

        for item in order_items:
            db.execute(
                """
                INSERT INTO order_items
                    (order_id, product_id, product_name, unit_price_cents,
                     quantity, line_total_cents)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    order_id,
                    item["product_id"],
                    item["product_name"],
                    item["unit_price_cents"],
                    item["quantity"],
                    item["line_total_cents"],
                ),
            )
            db.execute(
                "UPDATE products SET stock_qty = ?, stock = ? WHERE id = ?",
                (
                    item["remaining_qty"],
                    sync_stock_label(item["remaining_qty"]),
                    item["product_id"],
                ),
            )

    order = db.execute("SELECT * FROM orders WHERE id = ?", (order_id,)).fetchone()
    return _order_dict(db, order)


@router.post("", response_model=OrderResponse, status_code=status.HTTP_201_CREATED)
def create_order(
    payload: OrderCreateRequest,
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    """
    Place an order for the logged-in user.

    The request contains:
        items: [{ "product_id": "p01", "quantity": 1 }]
        customer_name, email, phone, address, city, postal_code, country
    """

    return create_customer_order_record(db, user, payload)


@router.get("", response_model=list[OrderResponse])
def list_my_orders(
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    """Return every order belonging to the logged-in user, newest first."""

    rows = db.execute(
        "SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC",
        (user["id"],),
    ).fetchall()

    return [_order_dict(db, row) for row in rows]


@router.get("/{order_id}", response_model=OrderResponse)
def get_my_order(
    order_id: int,
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    """Return one order, but only if it belongs to the current user."""

    row = db.execute(
        "SELECT * FROM orders WHERE id = ? AND user_id = ?",
        (order_id, user["id"]),
    ).fetchone()

    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Order not found.",
        )

    return _order_dict(db, row)
