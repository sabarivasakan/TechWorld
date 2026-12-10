"""
loaders.py — read every public TechWorld source into `Document` objects.

Each loader returns a list of `Document`. A document is still whole at this
stage; `chunker.py` cuts it into pieces later. Keeping loading separate means
we can add a new source (for example a help centre page) without touching the
embedding or database code.

Sources:
    load_products()  -> catalogue JSON files
    load_reviews()   -> SQLite `comments` table
    load_docs()      -> project markdown files
    load_policies()  -> backend/data/knowledge/store_faq.md
"""

import json
import re
import sqlite3
from pathlib import Path

from app.database import DB_PATH
from app.services.rag import config
from app.services.rag.types import Document
from app.services.store_ops import format_inr


# ---------------------------------------------------------------------------
# Where the source files are
# ---------------------------------------------------------------------------

INDIA_CATALOG = config.PROJECT_ROOT / "src" / "data" / "indiaCatalog.json"
EXTRA_PRODUCTS = config.PROJECT_ROOT / "src" / "data" / "extraProducts.json"
SEED_DATA = config.BACKEND_DIR / "app" / "seed_data.json"

PROJECT_DOCS = (
    config.PROJECT_ROOT / "README.md",
    config.PROJECT_ROOT / "TECHWORLD_PLAN.md",
    config.PROJECT_ROOT / "TECHWORLD_BACKEND_PLAN.md",
    config.PROJECT_ROOT / "TECHWORLD_UI_AUDIT.md",
    config.PROJECT_ROOT / "TECHWORLD_WORKFLOW.md",
    config.BACKEND_DIR / "README.md",
)

POLICY_DOC = config.BACKEND_DIR / "data" / "knowledge" / "store_faq.md"

STOCK_LABELS = {
    "in-stock": "In stock",
    "low-stock": "Low stock",
    "out-of-stock": "Out of stock",
}


# ---------------------------------------------------------------------------
# Small helpers
# ---------------------------------------------------------------------------

def _read_json(path: Path) -> list[dict]:
    """Read a JSON file that contains either a list or {"products": [...]}."""

    if not path.is_file():
        return []

    data = json.loads(path.read_text(encoding="utf-8"))
    if isinstance(data, dict):
        products = data.get("products", [])
    else:
        products = data
    return products if isinstance(products, list) else []


def _read_text(path: Path) -> str:
    """Read a UTF-8 text file, returning an empty string when it is missing."""

    if not path.is_file():
        return ""
    return path.read_text(encoding="utf-8", errors="replace")


def _catalog_title(text: str, fallback: str) -> str:
    """Use the first markdown H1 as the document title when it exists."""

    for line in text.splitlines():
        if line.startswith("# "):
            return line[2:].strip() or fallback
    return fallback


def _without_first_heading(text: str) -> str:
    """Drop the first H1 so the title is not repeated inside every chunk."""

    lines = text.splitlines()
    for index, line in enumerate(lines):
        if line.startswith("# "):
            return "\n".join(lines[index + 1:]).strip()
    return text.strip()


def _price_text(product: dict) -> str:
    """Format the price and say how confident we are about it."""

    try:
        amount = float(product.get("price") or 0)
    except (TypeError, ValueError):
        amount = 0

    if amount <= 0:
        return "Price not listed"

    status = str(product.get("priceStatus") or "indicative").strip()
    return f"{format_inr(amount)} ({status})"


def _product_text(product: dict) -> str:
    """Turn one product record into readable paragraphs for embedding."""

    stock = str(product.get("stock") or "").strip()
    stock_label = STOCK_LABELS.get(stock, stock or "Unknown")
    stock_qty = product.get("stock_qty")
    if isinstance(stock_qty, int) and stock_qty > 0:
        stock_label = f"{stock_label} ({stock_qty} units)"

    lines = [
        f"Product: {product.get('name', 'Unnamed product')}",
        f"Brand: {product.get('brand', 'Unknown')}",
        f"Category: {product.get('category', 'uncategorised')}",
        f"Price: {_price_text(product)}",
        f"Stock: {stock_label}",
    ]

    summary = str(product.get("summary") or "").strip()
    if summary:
        lines.append(f"Summary: {summary}")

    description = str(product.get("description") or "").strip()
    if description:
        lines.append(f"Description: {description}")

    specs = product.get("specs") or []
    spec_lines = []
    for spec in specs:
        if not isinstance(spec, dict):
            continue
        label = str(spec.get("label") or "").strip()
        value = str(spec.get("value") or "").strip()
        if label and value:
            spec_lines.append(f"- {label}: {value}")

    if spec_lines:
        lines.append("Specifications:")
        lines.extend(spec_lines)

    insight = product.get("insight")
    if isinstance(insight, str) and insight.strip():
        lines.append(f"Editor note: {insight.strip()}")
    elif isinstance(insight, dict) and insight:
        lines.append(f"Editor note: {json.dumps(insight, ensure_ascii=False)}")

    source_url = str(product.get("sourceUrl") or "").strip()
    if source_url:
        lines.append(f"Source page: {source_url}")

    docs_url = str(product.get("docsUrl") or "").strip()
    if docs_url:
        lines.append(f"Documentation: {docs_url}")

    return "\n".join(lines)


# ---------------------------------------------------------------------------
# Loaders
# ---------------------------------------------------------------------------

def load_products() -> list[Document]:
    """Load active catalogue products from SQLite (with JSON seed fallback)."""

    documents: list[Document] = []
    seen_slugs: set[str] = set()

    if DB_PATH.is_file():
        connection = sqlite3.connect(DB_PATH)
        connection.row_factory = sqlite3.Row
        try:
            rows = connection.execute(
                "SELECT * FROM products WHERE archived = 0 ORDER BY id ASC"
            ).fetchall()
            for row in rows:
                slug = str(row["slug"] or row["id"] or "").strip()
                if not slug or slug in seen_slugs:
                    continue
                seen_slugs.add(slug)
                raw_meta = row["metadata_json"] if "metadata_json" in row.keys() and row["metadata_json"] else "{}"
                try:
                    metadata = json.loads(raw_meta)
                except json.JSONDecodeError:
                    metadata = {}
                product = {
                    "id": row["id"],
                    "slug": slug,
                    "name": row["name"],
                    "brand": row["brand"],
                    "category": row["category"],
                    "price": row["price_cents"] / 100,
                    "stock": row["stock"],
                    "stock_qty": row["stock_qty"],
                    "summary": row["summary"],
                    "description": row["description"],
                    "specs": json.loads(row["specs_json"] or "[]"),
                    "priceStatus": metadata.get("priceStatus", "verified"),
                    "insight": metadata.get("insight"),
                    "sourceUrl": metadata.get("sourceUrl", ""),
                    "docsUrl": metadata.get("docsUrl", ""),
                }
                documents.append(
                    Document(
                        doc_id=slug,
                        title=str(product["name"] or slug),
                        text=_product_text(product),
                        source="sqlite:products",
                        source_type="product",
                        url=str(product.get("sourceUrl") or ""),
                        product_id=str(product.get("id") or ""),
                        category=str(product.get("category") or ""),
                    )
                )
        finally:
            connection.close()

    for path in (INDIA_CATALOG, EXTRA_PRODUCTS, SEED_DATA):
        for product in _read_json(path):
            slug = str(product.get("slug") or product.get("id") or "").strip()
            if not slug or slug in seen_slugs:
                continue
            seen_slugs.add(slug)

            documents.append(
                Document(
                    doc_id=slug,
                    title=str(product.get("name") or slug),
                    text=_product_text(product),
                    source=str(path.relative_to(config.PROJECT_ROOT)),
                    source_type="product",
                    url=str(product.get("sourceUrl") or ""),
                    product_id=str(product.get("id") or ""),
                    category=str(product.get("category") or ""),
                )
            )

    return documents


def load_reviews() -> list[Document]:
    """Group the public product comments into one document per product."""

    if not DB_PATH.is_file():
        return []

    connection = sqlite3.connect(DB_PATH)
    connection.row_factory = sqlite3.Row

    try:
        rows = connection.execute(
            """
            SELECT
                c.body,
                c.created_at,
                p.id          AS product_id,
                p.slug        AS slug,
                p.name        AS product_name,
                p.category    AS category,
                u.name        AS author
            FROM comments c
            JOIN products p ON p.id = c.product_id
            JOIN users    u ON u.id = c.user_id
            WHERE p.archived = 0
            ORDER BY p.id, c.created_at
            """
        ).fetchall()
    finally:
        connection.close()

    # Group rows by product while keeping the query order.
    grouped: dict[str, list[sqlite3.Row]] = {}
    for row in rows:
        grouped.setdefault(row["product_id"], []).append(row)

    documents: list[Document] = []
    for product_id, product_rows in grouped.items():
        first = product_rows[0]
        lines = [
            f"Customer reviews for {first['product_name']} "
            f"({first['category']})",
            "",
        ]
        for row in product_rows:
            date = str(row["created_at"])[:10]
            lines.append(f"- {row['author']} ({date}): {row['body']}")

        documents.append(
            Document(
                doc_id=f"{first['slug']}-reviews",
                title=f"Customer reviews: {first['product_name']}",
                text="\n".join(lines),
                source="sqlite:comments",
                source_type="review",
                product_id=product_id,
                category=str(first["category"] or ""),
            )
        )

    return documents


def load_docs() -> list[Document]:
    """Load the project markdown files (README, plans, audits, workflow)."""

    documents: list[Document] = []

    for path in PROJECT_DOCS:
        text = _read_text(path)
        if not text.strip():
            continue

        fallback_title = path.stem.replace("_", " ").title()
        title = _catalog_title(text, fallback_title)

        documents.append(
            Document(
                doc_id=path.stem,
                title=title,
                text=_without_first_heading(text),
                source=str(path.relative_to(config.PROJECT_ROOT)),
                source_type="doc",
            )
        )

    return documents


def load_policies() -> list[Document]:
    """Load the store FAQ / policy markdown file."""

    text = _read_text(POLICY_DOC)
    if not text.strip():
        return []

    fallback_title = "TechWorld store policy and FAQ"
    title = _catalog_title(text, fallback_title)

    return [
        Document(
            doc_id="store_faq",
            title=title,
            text=_without_first_heading(text),
            source=str(POLICY_DOC.relative_to(config.PROJECT_ROOT)),
            source_type="policy",
        )
    ]
