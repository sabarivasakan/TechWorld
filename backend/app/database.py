"""
database.py — all of the SQLite setup lives here.

The whole database is one file:

    backend/data/techworld.db

SQLite is perfect for learning because there is no separate database server
to install. Python's built-in `sqlite3` module opens the file and runs SQL.

The `init_db()` function runs when FastAPI starts. It creates tables, adds any
new demo catalogue entries, and applies one-time data upgrades.
"""

import json
import os
import sqlite3
import threading
from datetime import datetime, timedelta, timezone
from pathlib import Path

from app.db_sync import ensure_local_db, is_vercel_runtime, publish_local_db
from app.security import hash_password

# ---------------------------------------------------------------------------
# Where is the database file?
# ---------------------------------------------------------------------------

# `__file__` is this file (backend/app/database.py).
# .parent        -> backend/app
# .parent.parent -> backend
BACKEND_DIR = Path(__file__).resolve().parent.parent
BUNDLED_DB_PATH = BACKEND_DIR / "data" / "techworld.db"

# Locally the database lives at `backend/data/techworld.db`.
# On Vercel serverless runtimes only `/tmp` is writable, so use `/tmp/techworld.db`
# synced with private Vercel Blob when configured.
_DEFAULT_DB_PATH = Path("/tmp/techworld.db") if is_vercel_runtime() else BUNDLED_DB_PATH
DB_PATH = Path(os.getenv("TECHWORLD_DB_PATH", str(_DEFAULT_DB_PATH)))

# Base demo catalogue plus extra products shared with the frontend.
SEED_FILE = Path(__file__).resolve().parent / "seed_data.json"
EXTRA_SEED_FILE = BACKEND_DIR.parent / "src" / "data" / "extraProducts.json"

_INIT_LOCK = threading.Lock()
_INITIALIZED_DB_PATHS: set[str] = set()


# ---------------------------------------------------------------------------
# Database connection
# ---------------------------------------------------------------------------

def ensure_schema_ready() -> None:
    """Run one-time schema/migration initialization for the active DB_PATH."""

    resolved = str(DB_PATH.resolve())
    if resolved in _INITIALIZED_DB_PATHS and DB_PATH.is_file():
        return

    with _INIT_LOCK:
        if resolved in _INITIALIZED_DB_PATHS and DB_PATH.is_file():
            return
        ensure_local_db(DB_PATH, BUNDLED_DB_PATH)
        init_db()
        from app.india_catalog import apply_india_catalog_v1
        apply_india_catalog_v1()
        _INITIALIZED_DB_PATHS.add(resolved)


def get_db():
    """
    FastAPI "dependency" that gives each request its own database connection.

    A new connection per request is simple and safe. `yield` hands the
    connection to the route, then the code after `yield` closes it when the
    request is finished.

    Use it in a route like this:

        def my_route(db = Depends(get_db)):
            db.execute("SELECT ...")
    """

    ensure_local_db(DB_PATH, BUNDLED_DB_PATH)
    ensure_schema_ready()

    # Make sure the data folder exists before SQLite tries to create the file.
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)

    # FastAPI runs sync routes in a worker thread and may close the connection
    # from a different thread, so the same-thread check has to be off. Each
    # request still gets its own connection and only one request uses it.
    connection = sqlite3.connect(DB_PATH, check_same_thread=False)

    # Row objects let us read columns by name: row["email"] instead of row[2].
    connection.row_factory = sqlite3.Row

    # SQLite does not enforce foreign keys unless we turn this on.
    connection.execute("PRAGMA foreign_keys = ON")

    initial_changes = connection.total_changes
    try:
        yield connection
    finally:
        mutated = connection.total_changes > initial_changes
        connection.close()
        if mutated:
            publish_local_db(DB_PATH)


# ---------------------------------------------------------------------------
# Table definitions
# ---------------------------------------------------------------------------

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    name          TEXT    NOT NULL,
    email         TEXT    NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT    NOT NULL,
    is_admin      INTEGER NOT NULL DEFAULT 0,
    is_banned     INTEGER NOT NULL DEFAULT 0,
    created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE IF NOT EXISTS sessions (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL,
    token      TEXT    NOT NULL UNIQUE,
    created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    expires_at TEXT    NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions (token);

CREATE TABLE IF NOT EXISTS categories (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    short_name  TEXT NOT NULL,
    description TEXT NOT NULL,
    image_json  TEXT NOT NULL,
    mood        TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS products (
    id          TEXT PRIMARY KEY,
    slug        TEXT NOT NULL UNIQUE,
    name        TEXT NOT NULL,
    brand       TEXT NOT NULL,
    category    TEXT NOT NULL,
    price_cents INTEGER NOT NULL,
    stock       TEXT NOT NULL,
    stock_qty   INTEGER NOT NULL DEFAULT 10,
    summary     TEXT NOT NULL,
    description TEXT NOT NULL,
    specs_json  TEXT NOT NULL,
    images_json TEXT NOT NULL,
    featured      INTEGER NOT NULL DEFAULT 0,
    archived      INTEGER NOT NULL DEFAULT 0,
    released_at   TEXT,
    metadata_json TEXT NOT NULL DEFAULT '{}'
);

CREATE INDEX IF NOT EXISTS idx_products_category ON products (category);
CREATE INDEX IF NOT EXISTS idx_products_brand    ON products (brand);
CREATE INDEX IF NOT EXISTS idx_products_featured ON products (featured);
CREATE INDEX IF NOT EXISTS idx_products_archived ON products (archived);

CREATE TABLE IF NOT EXISTS orders (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id             INTEGER NOT NULL,
    status              TEXT    NOT NULL DEFAULT 'accepted',
    subtotal_cents      INTEGER NOT NULL,
    shipping_cents      INTEGER NOT NULL DEFAULT 0,
    total_cents         INTEGER NOT NULL,
    customer_name       TEXT    NOT NULL,
    email               TEXT    NOT NULL,
    phone               TEXT,
    address             TEXT    NOT NULL,
    city                TEXT    NOT NULL,
    postal_code         TEXT    NOT NULL,
    country             TEXT    NOT NULL,
    created_at          TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    accepted_at         TEXT,
    shipped_at          TEXT,
    out_for_delivery_at TEXT,
    delivered_at        TEXT,
    estimated_arrival   TEXT,
    updated_at          TEXT,
    FOREIGN KEY (user_id) REFERENCES users (id)
);

CREATE INDEX IF NOT EXISTS idx_orders_user ON orders (user_id, id);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders (created_at);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders (status);

CREATE TABLE IF NOT EXISTS order_items (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id         INTEGER NOT NULL,
    product_id       TEXT    NOT NULL,
    product_name     TEXT    NOT NULL,
    unit_price_cents INTEGER NOT NULL,
    quantity         INTEGER NOT NULL,
    line_total_cents INTEGER NOT NULL,
    FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products (id)
);

CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items (order_id);

CREATE TABLE IF NOT EXISTS comments (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id TEXT    NOT NULL,
    user_id    INTEGER NOT NULL,
    session_id TEXT    NOT NULL,
    body       TEXT    NOT NULL,
    created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE CASCADE,
    FOREIGN KEY (user_id)    REFERENCES users (id)    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_comments_product ON comments (product_id, id);

CREATE TABLE IF NOT EXISTS admin_sessions (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    token      TEXT    NOT NULL UNIQUE,
    session_id TEXT    NOT NULL UNIQUE,
    created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    expires_at TEXT    NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_admin_sessions_token ON admin_sessions (token);

CREATE TABLE IF NOT EXISTS admin_pending_actions (
    id               TEXT PRIMARY KEY,
    admin_session_id TEXT NOT NULL,
    action_type      TEXT NOT NULL,
    payload_json     TEXT NOT NULL,
    summary          TEXT NOT NULL,
    status           TEXT NOT NULL DEFAULT 'pending',
    created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    expires_at       TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_admin_pending_session ON admin_pending_actions (admin_session_id, status);

CREATE TABLE IF NOT EXISTS customer_pending_orders (
    id             TEXT PRIMARY KEY,
    user_id        INTEGER NOT NULL,
    session_id     TEXT NOT NULL,
    product_id     TEXT NOT NULL,
    quantity       INTEGER NOT NULL DEFAULT 1,
    stage          TEXT NOT NULL DEFAULT 'review',
    shipping_json  TEXT NOT NULL DEFAULT '{}',
    summary        TEXT NOT NULL,
    created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    expires_at     TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products (id)
);

CREATE INDEX IF NOT EXISTS idx_customer_pending_user ON customer_pending_orders (user_id, session_id, stage);

CREATE TABLE IF NOT EXISTS app_metadata (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS revoked_tokens (
    token_key  TEXT PRIMARY KEY,
    expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS media_assets (
    id           TEXT PRIMARY KEY,
    content_type TEXT NOT NULL,
    data         BLOB NOT NULL,
    created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
"""


# ---------------------------------------------------------------------------
# Starting the database
# ---------------------------------------------------------------------------

def sync_stock_label(qty: int) -> str:
    """Keep the qualitative stock badge aligned with numeric inventory."""

    if qty <= 0:
        return "out-of-stock"
    if qty <= 5:
        return "low-stock"
    return "in-stock"


def default_qty_for_stock(stock: str, seed_key: str = "") -> int:
    """Choose a sensible demo quantity for a stock status string."""

    offset = sum(ord(ch) for ch in seed_key) if seed_key else 0
    if stock == "out-of-stock":
        return 0
    if stock == "low-stock":
        return 2 + (offset % 4)
    return 10 + (offset % 18)


def _parse_utc_iso(value: str | None) -> datetime:
    """Parse stored UTC ISO strings safely, falling back to current UTC time."""

    if value:
        try:
            return datetime.strptime(value, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
        except ValueError:
            pass
    return datetime.now(timezone.utc)


def init_db() -> None:
    """
    Create the tables and synchronize new demo catalogue entries.

    This function is safe to call every time the server starts:
    `CREATE TABLE IF NOT EXISTS` leaves existing tables intact, and
    `INSERT OR IGNORE` adds new products without replacing admin edits.
    """

    DB_PATH.parent.mkdir(parents=True, exist_ok=True)

    connection = sqlite3.connect(DB_PATH)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")

    connection.executescript(SCHEMA)
    _add_missing_columns(connection)
    _seed_products(connection)
    _upgrade_stock_quantities(connection)
    _migrate_demo_prices_to_inr(connection)
    _seed_demo_activity(connection)
    _upgrade_order_tracking(connection)

    connection.commit()
    connection.close()


def _add_missing_columns(connection: sqlite3.Connection) -> None:
    """
    Upgrade an older database file without deleting it.

    `CREATE TABLE IF NOT EXISTS` never changes a table that already exists,
    so when we add a new column to SCHEMA we also need this small migration.
    It checks which columns are present and adds the missing ones.
    """

    upgrades = {
        "users": {
            "is_banned": "INTEGER NOT NULL DEFAULT 0",
        },
        "products": {
            "archived": "INTEGER NOT NULL DEFAULT 0",
            "stock_qty": "INTEGER NOT NULL DEFAULT 10",
            "metadata_json": "TEXT NOT NULL DEFAULT '{}'",
        },
        "orders": {
            "accepted_at": "TEXT",
            "shipped_at": "TEXT",
            "out_for_delivery_at": "TEXT",
            "delivered_at": "TEXT",
            "estimated_arrival": "TEXT",
            "updated_at": "TEXT",
        },
    }

    for table, columns in upgrades.items():
        existing = {
            row["name"]
            for row in connection.execute(f"PRAGMA table_info({table})").fetchall()
        }
        for column, definition in columns.items():
            if column not in existing:
                connection.execute(f"ALTER TABLE {table} ADD COLUMN {column} {definition}")
                print(f"[database] Added column {table}.{column}")


def _seed_products(connection: sqlite3.Connection) -> None:
    """Insert any new sample catalogue entries without overwriting admin edits."""

    if not SEED_FILE.exists():
        print(f"[database] Seed file not found: {SEED_FILE}")
        return

    data = json.loads(SEED_FILE.read_text(encoding="utf-8"))
    extra_products = []
    if EXTRA_SEED_FILE.exists():
        extra_products = json.loads(EXTRA_SEED_FILE.read_text(encoding="utf-8"))
    products = [*data.get("products", []), *extra_products]

    for category in data.get("categories", []):
        connection.execute(
            """
            INSERT OR IGNORE INTO categories
                (id, name, short_name, description, image_json, mood)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                category["id"],
                category["name"],
                category["shortName"],
                category["description"],
                json.dumps(category["image"]),
                category["mood"],
            ),
        )

    for product in products:
        qty = product.get("stockQty")
        if qty is None:
            qty = default_qty_for_stock(product["stock"], product["id"])

        connection.execute(
            """
            INSERT OR IGNORE INTO products
                (id, slug, name, brand, category, price_cents, stock, stock_qty, summary,
                 description, specs_json, images_json, featured, released_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                product["id"],
                product["slug"],
                product["name"],
                product["brand"],
                product["category"],
                round(product["price"] * 100),  # INR amounts stored as whole paise
                product["stock"],
                qty,
                product["summary"],
                product["description"],
                json.dumps(product["specs"]),
                json.dumps(product["images"]),
                1 if product.get("featured") else 0,
                product.get("releasedAt"),
            ),
        )

    print(f"[database] Catalogue ready: {len(products)} sample products ({DB_PATH})")


def _upgrade_stock_quantities(connection: sqlite3.Connection) -> None:
    """Backfill numeric stock_qty on pre-existing products once without overwriting edits."""

    marker = connection.execute(
        "SELECT value FROM app_metadata WHERE key = 'stock_qty_version'"
    ).fetchone()
    if marker is not None:
        return

    rows = connection.execute("SELECT id, stock FROM products").fetchall()
    for row in rows:
        qty = default_qty_for_stock(row["stock"], row["id"])
        connection.execute(
            "UPDATE products SET stock_qty = ? WHERE id = ?",
            (qty, row["id"]),
        )

    connection.execute(
        "INSERT INTO app_metadata (key, value) VALUES ('stock_qty_version', '1')"
    )


def _upgrade_order_tracking(connection: sqlite3.Connection) -> None:
    """
    Migrate legacy 'placed' statuses to 'accepted' and backfill tracking dates
    for existing orders without discarding any history.
    """

    connection.execute("UPDATE orders SET status = 'accepted' WHERE status = 'placed'")

    rows = connection.execute(
        """
        SELECT id, status, created_at, accepted_at, shipped_at,
               out_for_delivery_at, delivered_at, estimated_arrival, updated_at
        FROM orders
        """
    ).fetchall()

    now = datetime.now(timezone.utc)
    for row in rows:
        created_dt = _parse_utc_iso(row["created_at"])
        status = row["status"]
        accepted_at = row["accepted_at"] or row["created_at"]
        shipped_at = row["shipped_at"]
        out_at = row["out_for_delivery_at"]
        delivered_at = row["delivered_at"]
        estimated_arrival = row["estimated_arrival"]

        if status in ("shipped", "out-for-delivery", "delivered") and not shipped_at:
            shipped_dt = min(now, created_dt + timedelta(days=1))
            shipped_at = shipped_dt.strftime("%Y-%m-%dT%H:%M:%SZ")

        if status in ("out-for-delivery", "delivered") and not out_at:
            out_dt = min(now, created_dt + timedelta(days=2))
            out_at = out_dt.strftime("%Y-%m-%dT%H:%M:%SZ")

        if status == "delivered" and not delivered_at:
            delivered_dt = min(now, created_dt + timedelta(days=3))
            delivered_at = delivered_dt.strftime("%Y-%m-%dT%H:%M:%SZ")

        # Only populate a demo arrival estimate for active in-transit orders
        # when upgrading legacy rows that have not been tagged yet.
        if (
            row["updated_at"] is None
            and estimated_arrival is None
            and status in ("shipped", "out-for-delivery")
        ):
            eta_dt = max(now + timedelta(days=2), created_dt + timedelta(days=5))
            estimated_arrival = eta_dt.strftime("%Y-%m-%d")

        updated_at = (
            row["updated_at"]
            or delivered_at
            or out_at
            or shipped_at
            or accepted_at
            or row["created_at"]
        )

        connection.execute(
            """
            UPDATE orders
            SET accepted_at = ?,
                shipped_at = ?,
                out_for_delivery_at = ?,
                delivered_at = ?,
                estimated_arrival = ?,
                updated_at = ?
            WHERE id = ?
            """,
            (
                accepted_at,
                shipped_at,
                out_at,
                delivered_at,
                estimated_arrival,
                updated_at,
                row["id"],
            ),
        )


def _migrate_demo_prices_to_inr(connection: sqlite3.Connection) -> None:
    """Switch the existing sample catalogue and seeded reports from USD to INR once."""

    marker = connection.execute(
        "SELECT value FROM app_metadata WHERE key = 'catalog_currency'"
    ).fetchone()
    if marker is not None:
        return

    for product in _load_seed_products():
        connection.execute(
            "UPDATE products SET price_cents = ? WHERE id = ?",
            (round(product["price"] * 100), product["id"]),
        )

    # These orders are generated sample records, so refresh their snapshots and
    # totals from the newly seeded INR catalogue as part of the one-time switch.
    items = connection.execute(
        """
        SELECT order_items.id, order_items.quantity, products.price_cents
        FROM order_items JOIN products ON products.id = order_items.product_id
        """
    ).fetchall()
    for item in items:
        line_total = item["price_cents"] * item["quantity"]
        connection.execute(
            "UPDATE order_items SET unit_price_cents = ?, line_total_cents = ? WHERE id = ?",
            (item["price_cents"], line_total, item["id"]),
        )
    connection.execute(
        """
        UPDATE orders
        SET subtotal_cents = (
              SELECT COALESCE(SUM(line_total_cents), 0)
              FROM order_items WHERE order_items.order_id = orders.id
            ),
            total_cents = shipping_cents + (
              SELECT COALESCE(SUM(line_total_cents), 0)
              FROM order_items WHERE order_items.order_id = orders.id
            )
        """
    )
    connection.execute(
        "INSERT INTO app_metadata (key, value) VALUES ('catalog_currency', 'INR-v1')"
    )


def _load_seed_products() -> list[dict]:
    """Read both shared sample catalog files for one-time data migrations."""

    if not SEED_FILE.exists():
        return []
    data = json.loads(SEED_FILE.read_text(encoding="utf-8"))
    products = list(data.get("products", []))
    if EXTRA_SEED_FILE.exists():
        products.extend(json.loads(EXTRA_SEED_FILE.read_text(encoding="utf-8")))
    return products


# ---------------------------------------------------------------------------
# Demo activity for the admin dashboard
# ---------------------------------------------------------------------------
# The admin console needs orders, customers and comments to show charts and
# reports. This adds a tiny demo dataset the first time the database is
# created. Delete backend/data/techworld.db to start completely empty.

DEMO_USERS = [
    ("Arjun Patel", "arjun@techworld.in", "techworld123"),
    ("Maya Chen", "maya@techworld.in", "techworld123"),
]

# (customer index, days ago, product ids, quantities, status)
DEMO_ORDERS = [
    (0, 9, ["p01"], [1], "delivered"),
    (1, 7, ["p05", "p12"], [1, 1], "delivered"),
    (0, 5, ["p07"], [2], "shipped"),
    (1, 3, ["p01", "p20"], [1, 1], "out-for-delivery"),
    (0, 2, ["p16"], [1], "accepted"),
    (1, 1, ["p03", "p09"], [1, 1], "accepted"),
    (0, 0, ["p12", "p24"], [1, 2], "accepted"),
]

DEMO_COMMENTS = [
    ("p01", 0, "sess-demo-01", "The OLED screen is genuinely excellent for writing at night."),
    ("p01", 1, "sess-demo-02", "Battery easily lasts my whole workday. Very happy with it."),
    ("p05", 1, "sess-demo-02", "Paired this with the Zenbook and the colours match nicely."),
]


def _seed_demo_activity(connection: sqlite3.Connection) -> None:
    """Create demo customers, orders and comments if there are no orders yet."""

    order_count = connection.execute("SELECT COUNT(*) AS count FROM orders").fetchone()["count"]
    if order_count > 0:
        return

    product_count = connection.execute("SELECT COUNT(*) AS count FROM products").fetchone()["count"]
    if product_count == 0:
        return

    # --- customers ---------------------------------------------------------
    customer_ids: list[int] = []

    for name, email, password in DEMO_USERS:
        row = connection.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone()
        if row is None:
            cursor = connection.execute(
                "INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)",
                (name, email, hash_password(password)),
            )
            customer_ids.append(cursor.lastrowid)
        else:
            customer_ids.append(row["id"])

    # --- products (for prices) --------------------------------------------
    products = {
        row["id"]: row
        for row in connection.execute(
            "SELECT id, name, price_cents FROM products"
        ).fetchall()
    }

    # --- orders ------------------------------------------------------------
    for customer_index, days_ago, product_ids, quantities, order_status in DEMO_ORDERS:
        lines = []
        subtotal_cents = 0

        for product_id, quantity in zip(product_ids, quantities):
            product = products.get(product_id)
            if product is None:
                continue
            line_total = product["price_cents"] * quantity
            subtotal_cents += line_total
            lines.append((product, quantity, line_total))

        if not lines:
            continue

        created_at = (
            datetime.now(timezone.utc) - timedelta(days=days_ago, hours=customer_index)
        ).strftime("%Y-%m-%dT%H:%M:%SZ")

        user_id = customer_ids[customer_index]
        user = connection.execute("SELECT name, email FROM users WHERE id = ?", (user_id,)).fetchone()

        cursor = connection.execute(
            """
            INSERT INTO orders
                (user_id, status, subtotal_cents, shipping_cents, total_cents,
                 customer_name, email, phone, address, city, postal_code, country, created_at)
            VALUES (?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                user_id,
                order_status,
                subtotal_cents,
                subtotal_cents,
                user["name"],
                user["email"],
                None,
                "12 Market Street",
                "Portland",
                "97201",
                "United States",
                created_at,
            ),
        )

        for product, quantity, line_total in lines:
            connection.execute(
                """
                INSERT INTO order_items
                    (order_id, product_id, product_name, unit_price_cents,
                     quantity, line_total_cents)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    cursor.lastrowid,
                    product["id"],
                    product["name"],
                    product["price_cents"],
                    quantity,
                    line_total,
                ),
            )

    # --- comments ----------------------------------------------------------
    comment_count = connection.execute("SELECT COUNT(*) AS count FROM comments").fetchone()["count"]
    if comment_count == 0:
        for product_id, customer_index, session_id, body in DEMO_COMMENTS:
            connection.execute(
                """
                INSERT INTO comments (product_id, user_id, session_id, body)
                VALUES (?, ?, ?, ?)
                """,
                (product_id, customer_ids[customer_index], session_id, body),
            )

    print("[database] Seeded demo customers, orders and comments for the admin dashboard")
