"""
products.py — read-only catalogue endpoints.

The React site currently uses its local catalogue for browsing. These public
endpoints expose the catalogue for admin and cloud integration work.

Routes:
    GET /api/products
    GET /api/products/{slug}
    GET /api/categories
    GET /api/brands
"""

import json
import sqlite3

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import Response

from app.database import get_db

router = APIRouter(prefix="/api", tags=["catalogue"])


def _product_dict(row: sqlite3.Row) -> dict:
    """Convert a product row into JSON-friendly values."""

    raw_meta = (
        row["metadata_json"]
        if "metadata_json" in row.keys() and row["metadata_json"]
        else "{}"
    )
    try:
        metadata = json.loads(raw_meta)
    except json.JSONDecodeError:
        metadata = {}

    return {
        "id": row["id"],
        "slug": row["slug"],
        "name": row["name"],
        "brand": row["brand"],
        "category": row["category"],
        "price": row["price_cents"] / 100,
        "stock": row["stock"],
        "stock_qty": row["stock_qty"],
        "summary": row["summary"],
        "description": row["description"],
        "specs": json.loads(row["specs_json"]),
        "images": json.loads(row["images_json"]),
        "featured": bool(row["featured"]),
        "released_at": row["released_at"],
        "priceStatus": metadata.get("priceStatus", "verified"),
        "verifiedDate": metadata.get("verifiedDate", ""),
        "sourceUrl": metadata.get("sourceUrl", ""),
        "docsUrl": metadata.get("docsUrl", ""),
        "imageSource": metadata.get("imageSource", ""),
        "sku": metadata.get("sku", ""),
        "missingFields": metadata.get("missingFields", []),
        "insight": metadata.get("insight"),
    }


@router.get("/products")
def list_products(
    q: str | None = Query(default=None, max_length=100),
    category: str | None = Query(default=None, max_length=40),
    brand: str | None = Query(default=None, max_length=60),
    featured: bool | None = Query(default=None),
    sort: str = Query(default="name"),
    limit: int = Query(default=24, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: sqlite3.Connection = Depends(get_db),
):
    """Return active products with optional search, filters and sorting."""

    conditions = ["archived = 0"]
    values: list[object] = []

    if q:
        conditions.append("(name LIKE ? OR brand LIKE ? OR summary LIKE ?)")
        search = f"%{q.strip()}%"
        values.extend([search, search, search])

    if category:
        conditions.append("category = ?")
        values.append(category)

    if brand:
        conditions.append("brand = ?")
        values.append(brand)

    if featured is not None:
        conditions.append("featured = ?")
        values.append(1 if featured else 0)

    where_sql = f"WHERE {' AND '.join(conditions)}"

    # Only allow known sort values. Never paste raw user input into SQL.
    order_by = {
        "name": "name ASC",
        "price-asc": "price_cents ASC",
        "price-desc": "price_cents DESC",
        "newest": "released_at DESC",
    }.get(sort, "name ASC")

    total = db.execute(
        f"SELECT COUNT(*) AS count FROM products {where_sql}",
        values,
    ).fetchone()["count"]

    rows = db.execute(
        f"""
        SELECT *
        FROM products
        {where_sql}
        ORDER BY {order_by}
        LIMIT ? OFFSET ?
        """,
        [*values, limit, offset],
    ).fetchall()

    return {
        "products": [_product_dict(row) for row in rows],
        "total": total,
        "limit": limit,
        "offset": offset,
    }


@router.get("/products/{slug}")
def get_product(slug: str, db: sqlite3.Connection = Depends(get_db)):
    """Return one active product by its URL-friendly slug."""

    row = db.execute(
        "SELECT * FROM products WHERE slug = ? AND archived = 0",
        (slug,),
    ).fetchone()

    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Product not found.",
        )

    return _product_dict(row)


@router.get("/categories")
def list_categories(db: sqlite3.Connection = Depends(get_db)):
    """Return the category cards used by the shop navigation."""

    rows = db.execute("SELECT * FROM categories ORDER BY name ASC").fetchall()

    return [
        {
            "id": row["id"],
            "name": row["name"],
            "short_name": row["short_name"],
            "description": row["description"],
            "image": json.loads(row["image_json"]),
            "mood": row["mood"],
        }
        for row in rows
    ]


@router.get("/brands")
def list_brands(db: sqlite3.Connection = Depends(get_db)):
    """Return a simple sorted list of active brand names."""

    rows = db.execute(
        "SELECT DISTINCT brand FROM products WHERE archived = 0 ORDER BY brand ASC"
    ).fetchall()
    return [row["brand"] for row in rows]


@router.get("/media/{asset_id}")
def get_media_asset(asset_id: str, db: sqlite3.Connection = Depends(get_db)):
    """Serve an uploaded product image stored in SQLite media storage."""

    row = db.execute(
        "SELECT content_type, data FROM media_assets WHERE id = ?",
        (asset_id,),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Image not found.")

    return Response(
        content=bytes(row["data"]),
        media_type=row["content_type"],
        headers={
            "Cache-Control": "public, max-age=31536000, immutable",
            "X-Content-Type-Options": "nosniff",
        },
    )
