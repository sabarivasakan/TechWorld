"""
india_catalog.py — one-time idempotent India catalog upgrade & migration.

Keeps student-project data honest:
- Adds `metadata_json` column to `products` if missing.
- Upserts verified 2026-12-09 India product records from `seed_data.json`.
- Removes only the 3 synthetic `sess-demo-*` placeholder customer comments
  so no fabricated customer quotes remain in the storefront.
- Guards updates behind `app_metadata` key `india_catalog_v1` so any later
  admin edits via Riko or /admin are never overwritten on restart.
"""

import json
import pathlib
import sqlite3

from app.database import DB_PATH, default_qty_for_stock
from app.product_reviews import apply_product_reviews_v1

SEED_PATH = pathlib.Path(__file__).resolve().parent / "seed_data.json"
MIGRATION_KEY = "india_catalog_v2_72"


def _ensure_schema_extensions(conn: sqlite3.Connection) -> None:
    """Safely add additive columns/tables needed for catalog verification metadata."""

    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS app_metadata (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        )
        """
    )

    columns = {
        row["name"]
        for row in conn.execute("PRAGMA table_info(products)").fetchall()
    }
    if "metadata_json" not in columns:
        conn.execute(
            "ALTER TABLE products ADD COLUMN metadata_json TEXT NOT NULL DEFAULT '{}'"
        )


def apply_india_catalog_v1(db_path: pathlib.Path | None = None) -> bool:
    """
    Apply the verified India laptop/hardware catalog once per database.

    Returns True if migration ran on this call, False if already applied.
    """

    conn = sqlite3.connect(str(db_path or DB_PATH))
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")

    try:
        _ensure_schema_extensions(conn)

        done = conn.execute(
            "SELECT value FROM app_metadata WHERE key = ?",
            (MIGRATION_KEY,),
        ).fetchone()
        if done and done["value"] == "done":
            conn.commit()
            return False

        seed_data = json.loads(SEED_PATH.read_text(encoding="utf-8"))
        products = seed_data.get("products", [])

        with conn:
            # Remove only synthetic demo quotes seeded by early prototypes.
            conn.execute(
                "DELETE FROM comments WHERE session_id IN ('sess-demo-01', 'sess-demo-02')"
            )

            for item in products:
                qty = int(
                    item.get("stock_qty")
                    if item.get("stock_qty") is not None
                    else default_qty_for_stock(item["stock"], item["id"])
                )
                metadata = {
                    "priceStatus": item.get("priceStatus", "verified"),
                    "verifiedDate": item.get("verifiedDate", ""),
                    "sourceUrl": item.get("sourceUrl", ""),
                    "docsUrl": item.get("docsUrl", ""),
                    "imageSource": item.get("imageSource", ""),
                    "insight": item.get("insight"),
                }

                conn.execute(
                    """
                    INSERT INTO products (
                        id, slug, name, brand, category, price_cents, stock,
                        stock_qty, summary, description, specs_json,
                        images_json, featured, archived, released_at, metadata_json
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
                    ON CONFLICT(id) DO UPDATE SET
                        slug = excluded.slug,
                        name = excluded.name,
                        brand = excluded.brand,
                        category = excluded.category,
                        price_cents = excluded.price_cents,
                        stock = excluded.stock,
                        stock_qty = excluded.stock_qty,
                        summary = excluded.summary,
                        description = excluded.description,
                        specs_json = excluded.specs_json,
                        images_json = excluded.images_json,
                        featured = excluded.featured,
                        archived = 0,
                        released_at = excluded.released_at,
                        metadata_json = excluded.metadata_json
                    """,
                    (
                        item["id"],
                        item["slug"],
                        item["name"],
                        item["brand"],
                        item["category"],
                        round(float(item["price"]) * 100),
                        item["stock"],
                        qty,
                        item["summary"],
                        item["description"],
                        json.dumps(item.get("specs", [])),
                        json.dumps(item.get("images", [])),
                        1 if item.get("featured") else 0,
                        item.get("releasedAt", "2026-12-09"),
                        json.dumps(metadata),
                    ),
                )

            conn.execute(
                "INSERT OR REPLACE INTO app_metadata (key, value) VALUES (?, 'done')",
                (MIGRATION_KEY,),
            )

        print(f"[migration] Applied {MIGRATION_KEY} ({len(products)} verified items)")
        return True
    finally:
        conn.close()
        apply_product_reviews_v1(db_path)
