"""
customer_chat.py — grounded storefront sales assistant service.

Strictly scoped to public non-archived catalogue data, validated cart items,
general PC/tech explanations, and (when authenticated) ONLY the signed-in
customer's own orders. Never exposes admin data or performs mutations.
"""

import json
import re
import sqlite3
from typing import Any

from app.schemas import CustomerChatContext
from app.services.ai_client import run_gemini_text
from app.services.store_ops import format_inr

STATUS_LABELS = {
    "accepted": "Accepted",
    "shipped": "Shipped",
    "out-for-delivery": "Out for delivery",
    "delivered": "Delivered",
}

CATEGORY_HINTS: dict[str, str] = {
    "gaming laptop": "gaming-laptops",
    "gaming": "gaming-laptops",
    "laptop": "laptops",
    "ultrabook": "laptops",
    "notebook": "laptops",
    "macbook": "laptops",
    "desktop": "desktops",
    "desktops": "desktops",
    "all-in-one": "desktops",
    "aio": "desktops",
    "imac": "desktops",
    "mac mini": "desktops",
    "tower pc": "desktops",
    "thinkcentre": "desktops",
    "optiplex": "desktops",
    "monitor": "monitors",
    "display": "monitors",
    "screen": "monitors",
    "keyboard": "keyboards",
    "mouse": "mice",
    "mice": "mice",
    "headphone": "headphones",
    "headphones": "headphones",
    "earbud": "headphones",
    "airpods": "headphones",
    "audio": "headphones",
    "ssd": "storage",
    "hdd": "storage",
    "hard drive": "storage",
    "storage": "storage",
    "hub": "accessories",
    "dock": "accessories",
    "docking": "accessories",
    "charger": "accessories",
    "adapter": "accessories",
    "webcam": "accessories",
    "backpack": "accessories",
    "cooling": "accessories",
    "stand": "accessories",
    "accessory": "accessories",
    "accessories": "accessories",
    "gadget": "gadgets",
    "gadgets": "gadgets",
    "tablet": "gadgets",
    "wacom": "gadgets",
    "stylus": "gadgets",
    "stream deck": "gadgets",
    "microphone": "gadgets",
    "mic": "gadgets",
    "router": "gadgets",
    "wifi": "gadgets",
    "wi-fi": "gadgets",
    "light bar": "gadgets",
    "screenbar": "gadgets",
    "yubikey": "gadgets",
    "security key": "gadgets",
}

KNOWN_BRANDS = (
    "asus",
    "lenovo",
    "hp",
    "dell",
    "acer",
    "apple",
    "msi",
    "samsung",
    "microsoft",
    "lg",
    "keychron",
    "logitech",
    "razer",
    "sony",
    "sandisk",
    "wd",
    "seagate",
    "anker",
    "belkin",
    "tp-link",
    "targus",
    "cooler master",
    "wacom",
    "elgato",
    "hyperx",
    "benq",
    "yubico",
)

STOPWORDS = {
    "a", "an", "and", "are", "about", "any", "at", "best", "budget", "buy",
    "can", "compare", "cost", "do", "does", "for", "from", "get", "good",
    "have", "help", "how", "i", "in", "is", "it", "looking", "me", "more",
    "my", "need", "of", "on", "or", "please", "price", "recommend", "show",
    "some", "tell", "than", "that", "the", "this", "to", "under", "want",
    "what", "which", "with", "would", "you", "your",
}

COMPONENT_EXPLANATIONS: dict[str, str] = {
    "gpu": (
        "A GPU (graphics processing unit) renders 3D games, shaders, video effects, and "
        "GPU-accelerated AI/creative tasks. Dedicated GPUs like NVIDIA RTX 4050/4060/4070 "
        "deliver much higher frame rates and VRAM than integrated graphics."
    ),
    "cpu": (
        "A CPU (processor) runs your operating system, apps, code builds, and multitasking. "
        "More cores and newer architectures (like Intel Core Ultra, AMD Ryzen 7, or Apple M3/M4 Pro) "
        "speed up compilation, spreadsheets, and responsiveness."
    ),
    "ram": (
        "RAM (memory) holds active apps and browser tabs. 8GB covers light study and browsing; "
        "16GB is the sweet spot for coding, multitasking, and gaming; 24GB–32GB benefits heavy "
        "video editing, VMs, and 3D work."
    ),
    "storage": (
        "Storage holds your OS, apps, and files. NVMe SSDs (up to ~1050MB/s on portable USB-C "
        "models or faster internally) boot and load apps far quicker than mechanical HDDs, while "
        "portable HDDs give affordable capacity for cold backups."
    ),
    "oled": (
        "OLED displays light each pixel individually for true blacks, high contrast, and vivid "
        "colour—great for media and low-light work. IPS panels avoid burn-in worry and offer "
        "sharp text and consistent viewing angles."
    ),
    "refresh": (
        "Refresh rate (Hz) is how many times per second a screen updates. 60Hz suits office work, "
        "while 120Hz–165Hz makes motion and competitive gaming noticeably smoother."
    ),
    "usb-c": (
        "USB-C Power Delivery (PD) lets one cable carry display video, data, and up to 85W–100W "
        "charging between a hub/monitor and a compatible laptop."
    ),
}

DOMAIN_KEYWORDS = (
    "techworld", "rioto", "laptop", "notebook", "ultrabook", "macbook", "zenbook", "legion",
    "victus", "nitro", "inspiron", "pavilion", "ideapad", "thinkpad", "xps", "desktop",
    "aio", "imac", "mac mini", "thinkcentre", "ideacentre", "monitor", "display", "screen",
    "keyboard", "mouse", "mice", "headphone", "earbud", "airpods", "ssd", "hdd", "storage",
    "drive", "webcam", "backpack", "stand", "hub", "dock", "charger", "adapter", "cooler",
    "gadget", "gadgets", "wacom", "stream deck", "microphone", "mic", "router", "screenbar",
    "yubikey", "gpu", "graphics", "rtx", "cpu", "processor", "ram", "memory", "nvme", "oled",
    "ips", "hz", "refresh", "dpi", "usb", "thunderbolt", "battery", "weight", "spec",
    "specs", "specification", "hardware", "pc", "computer", "gaming", "work", "office",
    "general", "study", "coding", "editing", "product", "price", "rupee", "inr", "₹",
    "stock", "cart", "checkout", "order", "delivery", "shipping", "track", "tracking",
    "arrival", "status", "comment", "review", "opinion", "feedback", "compare", "recommend",
    "alternative", "accessories", "buy", "shop", "hi", "hello", "hey", *KNOWN_BRANDS,
)

OFF_TOPIC_PATTERNS = (
    r"\bpalindrome\b",
    r"\bfibonacci\b",
    r"\bprime number\b",
    r"\bfactorial\b",
    r"\bsorting algorithm\b",
    r"\brecipe\b|\bweather\b|\bhoroscope\b|\bjoke\b|\bpoem\b|\bessay\b|\bstory\b",
    r"\bwrite (a|me|an) (python|java|c\+\+|javascript|sql|code|program|script)\b",
    r"\bhomework\b|\bcalculus\b|\balgebra\b|\bphotosynthesis\b|\bpresident of\b|\bcapital of\b",
)

OFF_TOPIC_REPLY = (
    "I'm Rioto, TechWorld's storefront assistant. I only handle TechWorld products, specs, "
    "gear recommendations, and your orders—what hardware can I help you compare?"
)

CUSTOMER_SYSTEM_INSTRUCTION = """You are Rioto, TechWorld's sharp, knowledgeable technology salesperson for the TechWorld India hardware storefront.

Voice & style rules:
1. Be direct, clear, and confident like a skilled salesperson—skip fluffy filler phrases ("I'd be glad to help", "To get started, could you share a bit about..."). Unless the user asks for a deep explanation, keep replies tight and focused.
2. Always clarify purpose first on broad requests: if the customer names a general product type (for example "looking for a mouse", "need a laptop", "show desktops", "headphones") without stating their purpose (such as everyday office work, travel, coding, creator work, or competitive gaming) or an INR budget, ask ONE concise question about their use case and budget before recommending models. Never dump products prematurely.
3. Once purpose or budget is known, recommend 2 to 3 verified matches from the catalog facts below. Put each product on its OWN separate paragraph separated by a blank line, ending cleanly with a period, followed by a brief line on tradeoffs if useful.
4. Stay strictly within TechWorld products, hardware specs, PC components, cart details, and the signed-in customer's own orders. Never invent prices, stock, specs, or delivery dates.
5. Output plain conversational text ONLY—no Markdown markers like **, *, __, ##, backticks, code fences, or raw JSON."""


def _format_catalog_price(price: float, price_status: str = "verified") -> str:
    """Format INR cleanly, handling unavailable or indicative entries honestly."""

    if price_status == "unavailable" or price <= 0:
        return "Price unavailable in India"
    if price_status == "indicative":
        return f"~{format_inr(price)} (indicative)"
    return format_inr(price)


def _product_mentioned_in_reply(product: dict[str, Any], reply_text: str) -> bool:
    """Return True only when the assistant explicitly referenced this product in prose."""

    hay = reply_text.lower()
    name_l = product["name"].lower()
    base_name = re.sub(r"\s*\([^)]*\)", "", name_l).strip()
    short_no_brand = base_name.removeprefix(product["brand"].lower()).strip()

    # Prevent matching Air M4 when reply specifies Air M5 (and vice versa).
    paren_match = re.search(r"\(([^)]+)\)", name_l)
    if paren_match:
        chip_tokens = [t for t in ("m3", "m4", "m5", "m6") if t in paren_match.group(1)]
        if chip_tokens and not any(t in hay for t in chip_tokens):
            return False

    return any(
        phrase and len(phrase) >= 5 and phrase in hay
        for phrase in (name_l, base_name, short_no_brand, product["slug"].replace("-", " "))
    )


def _product_card_dict(row: sqlite3.Row) -> dict[str, Any]:
    """Return safe public storefront fields for a product."""

    images = json.loads(row["images_json"]) if row["images_json"] else []
    raw_meta = row["metadata_json"] if "metadata_json" in row.keys() and row["metadata_json"] else "{}"
    try:
        metadata = json.loads(raw_meta)
    except json.JSONDecodeError:
        metadata = {}

    price = row["price_cents"] / 100
    price_status = metadata.get("priceStatus", "verified")
    if price <= 0:
        price_status = "unavailable"

    primary_image = (
        images[0]["src"]
        if isinstance(images, list) and images and isinstance(images[0], dict) and images[0].get("src")
        else "/placeholder.svg"
    )

    return {
        "id": row["id"],
        "slug": row["slug"],
        "name": row["name"],
        "brand": row["brand"],
        "category": row["category"],
        "price": price,
        "price_status": price_status,
        "stock": row["stock"],
        "summary": row["summary"],
        "specs": json.loads(row["specs_json"]),
        "image": primary_image,
        "insight": metadata.get("insight"),
        "featured": bool(row["featured"]),
    }


def _describe_page(db: sqlite3.Connection, path: str, product_slug: str | None) -> dict[str, Any]:
    """Identify the customer's current page using validated database rows."""

    clean_path = (path or "/").strip() or "/"

    if product_slug:
        row = db.execute(
            "SELECT * FROM products WHERE slug = ? AND archived = 0",
            (product_slug.strip(),),
        ).fetchone()
        if row is not None:
            product = _product_card_dict(row)
            comment_count = db.execute(
                "SELECT COUNT(*) AS count FROM comments WHERE product_id = ?",
                (row["id"],),
            ).fetchone()["count"]
            return {
                "page_type": "product",
                "page_label": product["name"],
                "product": product,
                "comment_count": comment_count,
            }

    if clean_path.startswith("/cart"):
        return {"page_type": "cart", "page_label": "Shopping Cart"}
    if clean_path.startswith("/checkout"):
        return {"page_type": "checkout", "page_label": "Checkout"}
    if clean_path.startswith("/account"):
        return {"page_type": "account", "page_label": "Account & Orders"}
    if clean_path.startswith("/shop"):
        return {"page_type": "shop", "page_label": "Shop Catalogue"}
    if clean_path.startswith("/wishlist"):
        return {"page_type": "wishlist", "page_label": "Wishlist"}
    return {"page_type": "storefront", "page_label": "TechWorld Store"}


def build_page_context_response(
    db: sqlite3.Connection,
    path: str = "/",
    product_slug: str | None = None,
) -> dict[str, Any]:
    """Build the opening context and short product intro for the chat drawer."""

    info = _describe_page(db, path, product_slug)

    if info["page_type"] == "product":
        product = info["product"]
        specs = product["specs"][:4]
        spec_line = ", ".join(f"{s['label']}: {s['value']}" for s in specs)
        stock_text = {
            "in-stock": "currently in stock",
            "low-stock": "listed as low stock",
            "out-of-stock": "currently out of stock",
        }.get(product["stock"], product["stock"])

        comment_count = info["comment_count"]
        comment_note = (
            f" There are also {comment_count} local community {'note' if comment_count == 1 else 'notes'}."
            if comment_count > 0
            else ""
        )

        price_label = _format_catalog_price(
            product["price"],
            product.get("price_status", "verified"),
        )
        intro = (
            f"Looking at the {product['name']} by {product['brand']} ({price_label}, {stock_text}). "
            f"{product['summary']}"
            + (f" Key specs: {spec_line}." if spec_line else "")
            + comment_note
            + " Want me to break down its specs or compare alternatives?"
        )
        suggestions = [
            "Explain specs",
            "Pros & tradeoffs",
            "Does this fit me?",
            "Compare alternatives",
        ]
        if comment_count > 0:
            suggestions[1] = "Community notes"
        return {
            "page_type": "product",
            "page_label": product["name"],
            "product": product,
            "intro": intro,
            "suggestions": suggestions,
        }

    suggestions_by_page = {
        "cart": [
            "Review cart",
            "Compatibility check",
            "Order tracking",
        ],
        "checkout": [
            "Cart summary",
            "Order stages",
        ],
        "account": [
            "Latest order status",
            "Arrival estimate",
            "Delivery stages",
        ],
        "shop": [
            "Pick a laptop",
            "Mouse for work vs gaming",
            "OLED vs IPS",
        ],
    }
    return {
        "page_type": info["page_type"],
        "page_label": info["page_label"],
        "product": None,
        "intro": None,
        "suggestions": suggestions_by_page.get(
            info["page_type"],
            ["Pick a laptop", "Mouse for work vs gaming", "OLED vs IPS"],
        ),
    }


def _extract_budget_inr(text: str) -> float | None:
    """Parse an upper budget limit such as 'under ₹70,000', 'below 80k', or '1 lakh'."""

    lower = text.lower().replace(",", "")
    lakh_match = re.search(r"(?:under|below|max|within|around|up to)?\s*(\d+(?:\.\d+)?)\s*lakh", lower)
    if lakh_match:
        return float(lakh_match.group(1)) * 100_000

    k_match = re.search(r"(?:under|below|max|within|around|up to|budget)?\s*₹?\s*(\d+(?:\.\d+)?)\s*k\b", lower)
    if k_match:
        return float(k_match.group(1)) * 1_000

    num_match = re.search(r"(?:under|below|max|within|around|up to|budget\s*(?:of|is)?)\s*₹?\s*(\d{4,7})", lower)
    if num_match:
        return float(num_match.group(1))

    return None


def _has_keyword(text: str, keyword: str) -> bool:
    """Match a keyword as a whole word (or currency symbol) to avoid substring false hits."""

    if keyword == "₹":
        return "₹" in text
    return bool(re.search(rf"\b{re.escape(keyword)}\b", text))


def _is_clearly_off_topic(message: str, context: CustomerChatContext | None) -> bool:
    """Reject blatantly unrelated requests while allowing follow-ups on TechWorld pages."""

    lower = message.lower().strip()
    if any(_has_keyword(lower, kw) for kw in DOMAIN_KEYWORDS):
        return False

    if any(re.search(pattern, lower) for pattern in OFF_TOPIC_PATTERNS):
        return True

    return False


def _search_similar_products(
    db: sqlite3.Connection,
    current_product: dict[str, Any],
) -> list[dict[str, Any]]:
    """Return up to 4 comparable non-archived items in the same category."""

    rows = db.execute(
        """
        SELECT *
        FROM products
        WHERE archived = 0 AND category = ? AND id != ?
        ORDER BY ABS(price_cents - ?) ASC, featured DESC
        LIMIT 4
        """,
        (
            current_product["category"],
            current_product["id"],
            round(current_product["price"] * 100),
        ),
    ).fetchall()
    return [_product_card_dict(row) for row in rows]


def _is_current_product_followup(
    message: str,
    current_product: dict[str, Any],
) -> bool:
    """Return True when a product-page question is about the viewed item itself."""

    lower = message.lower()
    if any(
        w in lower
        for w in ("compare", "similar", "alternative", "alternatives", "other ", "under ", "below ", "budget")
    ):
        return False

    for brand in KNOWN_BRANDS:
        if brand != current_product["brand"].lower() and _has_keyword(lower, brand):
            return False

    name_tokens = [
        tok for tok in re.findall(r"[a-z0-9]{2,}", current_product["name"].lower())
        if tok not in STOPWORDS
    ]
    mentions_current_name = sum(1 for tok in name_tokens[:4] if tok in lower) >= 2

    if mentions_current_name or any(
        _has_keyword(lower, tok)
        for tok in (
            "this", "it", "spec", "specs", "specification", "explain", "processor",
            "cpu", "gpu", "graphics", "memory", "ram", "storage", "ssd", "display",
            "screen", "oled", "ips", "battery", "weight", "port", "ports", "switch",
            "switches", "sensor", "dpi", "good", "coding", "gaming", "work", "study",
            "editing", "worth", "noise", "cancelling", "review", "reviews", "comment",
            "comments", "feedback", "opinion", "opinions", "owners", "rating",
        )
    ):
        return True

    return False


def _search_relevant_products(db: sqlite3.Connection, message: str) -> list[dict[str, Any]]:
    """Run a targeted, bounded SQLite product search for the customer's question."""

    lower = message.lower()
    budget = _extract_budget_inr(lower)

    matched_category = None
    for phrase, category_id in CATEGORY_HINTS.items():
        if phrase in lower:
            matched_category = category_id
            break

    matched_brand = None
    for brand in KNOWN_BRANDS:
        if re.search(rf"\b{re.escape(brand)}\b", lower):
            matched_brand = brand
            break

    tokens = [
        tok
        for tok in re.findall(r"[a-z0-9]{2,}", lower)
        if tok not in STOPWORDS and tok not in CATEGORY_HINTS and tok != matched_brand
    ]

    conditions = ["archived = 0"]
    values: list[Any] = []

    if matched_category:
        conditions.append("category = ?")
        values.append(matched_category)

    if matched_brand:
        conditions.append("LOWER(brand) = ?")
        values.append(matched_brand)

    if budget is not None:
        conditions.append("price_cents > 0 AND price_cents <= ?")
        values.append(round(budget * 100))

    if tokens:
        token_clauses = []
        for tok in tokens[:4]:
            like = f"%{tok}%"
            token_clauses.append(
                "(LOWER(name) LIKE ? OR LOWER(summary) LIKE ? OR LOWER(description) LIKE ? OR LOWER(specs_json) LIKE ?)"
            )
            values.extend([like, like, like, like])
        conditions.append("(" + " OR ".join(token_clauses) + ")")

    # Only run a general query when at least one search signal exists.
    if len(conditions) == 1:
        return []

    where_sql = " AND ".join(conditions)
    rows = db.execute(
        f"""
        SELECT *
        FROM products
        WHERE {where_sql}
        ORDER BY CASE WHEN stock = 'out-of-stock' THEN 1 ELSE 0 END ASC,
                 featured DESC,
                 price_cents ASC
        LIMIT 6
        """,
        values,
    ).fetchall()

    # If strict AND with tokens returned nothing, relax token filter while keeping budget/category/brand.
    if not rows and (matched_category or matched_brand or budget is not None):
        relaxed = ["archived = 0"]
        relaxed_values: list[Any] = []
        if matched_category:
            relaxed.append("category = ?")
            relaxed_values.append(matched_category)
        if matched_brand:
            relaxed.append("LOWER(brand) = ?")
            relaxed_values.append(matched_brand)
        if budget is not None:
            relaxed.append("price_cents > 0 AND price_cents <= ?")
            relaxed_values.append(round(budget * 100))
        rows = db.execute(
            f"""
            SELECT *
            FROM products
            WHERE {' AND '.join(relaxed)}
            ORDER BY CASE WHEN stock = 'out-of-stock' THEN 1 ELSE 0 END ASC,
                     featured DESC,
                     price_cents DESC
            LIMIT 6
            """,
            relaxed_values,
        ).fetchall()

    return [_product_card_dict(row) for row in rows]


def _fetch_product_comments(
    db: sqlite3.Connection,
    product_ids: list[str],
    limit_per_product: int = 5,
) -> dict[str, list[dict[str, str]]]:
    """Retrieve bounded public comments for specific product IDs only."""

    result: dict[str, list[dict[str, str]]] = {}
    for product_id in product_ids[:3]:
        rows = db.execute(
            """
            SELECT comments.body, comments.created_at, users.name AS user_name
            FROM comments
            JOIN users ON users.id = comments.user_id
            WHERE comments.product_id = ?
            ORDER BY comments.id DESC
            LIMIT ?
            """,
            (product_id, limit_per_product),
        ).fetchall()
        if rows:
            result[product_id] = [
                {
                    "author": row["user_name"],
                    "body": row["body"],
                    "created_at": row["created_at"],
                }
                for row in rows
            ]
    return result


def _resolve_cart_items(
    db: sqlite3.Connection,
    context: CustomerChatContext | None,
) -> list[dict[str, Any]]:
    """Resolve real DB product details for cart IDs sent by the browser."""

    if not context or not context.cart_items:
        return []

    qty_by_id: dict[str, int] = {}
    for line in context.cart_items:
        qty_by_id[line.product_id] = qty_by_id.get(line.product_id, 0) + line.quantity

    placeholders = ", ".join("?" for _ in qty_by_id)
    rows = db.execute(
        f"""
        SELECT id, slug, name, brand, category, price_cents, stock
        FROM products
        WHERE id IN ({placeholders}) AND archived = 0
        """,
        tuple(qty_by_id.keys()),
    ).fetchall()

    resolved = []
    for row in rows:
        qty = qty_by_id[row["id"]]
        unit_price = row["price_cents"] / 100
        resolved.append(
            {
                "id": row["id"],
                "slug": row["slug"],
                "name": row["name"],
                "brand": row["brand"],
                "stock": row["stock"],
                "quantity": qty,
                "unit_price": unit_price,
                "line_total": unit_price * qty,
            }
        )
    return resolved


def _fetch_customer_orders(
    db: sqlite3.Connection,
    user_id: int,
    message: str,
) -> list[dict[str, Any]]:
    """Fetch only the authenticated customer's own relevant orders."""

    order_ref = re.search(r"(?:tw-|#)\s*0*(\d+)", message.lower())
    if order_ref:
        order_id = int(order_ref.group(1))
        rows = db.execute(
            "SELECT * FROM orders WHERE id = ? AND user_id = ?",
            (order_id, user_id),
        ).fetchall()
    else:
        rows = db.execute(
            "SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 5",
            (user_id,),
        ).fetchall()

    orders: list[dict[str, Any]] = []
    for row in rows:
        items = db.execute(
            "SELECT product_name, quantity, line_total_cents FROM order_items WHERE order_id = ? ORDER BY id ASC",
            (row["id"],),
        ).fetchall()
        orders.append(
            {
                "order_code": f"TW-{row['id']:05d}",
                "status": row["status"],
                "status_label": STATUS_LABELS.get(row["status"], row["status"]),
                "total": row["total_cents"] / 100,
                "created_at": row["created_at"],
                "accepted_at": row["accepted_at"] or row["created_at"],
                "shipped_at": row["shipped_at"],
                "out_for_delivery_at": row["out_for_delivery_at"],
                "delivered_at": row["delivered_at"],
                "estimated_arrival": row["estimated_arrival"],
                "items": [
                    {
                        "name": item["product_name"],
                        "quantity": item["quantity"],
                        "line_total": item["line_total_cents"] / 100,
                    }
                    for item in items
                ],
            }
        )
    return orders


def _build_grounding_prompt(
    *,
    message: str,
    page_info: dict[str, Any],
    current_product_full: dict[str, Any] | None,
    matched_products: list[dict[str, Any]],
    comments_by_product: dict[str, list[dict[str, str]]],
    cart_items: list[dict[str, Any]],
    user: sqlite3.Row | None,
    orders: list[dict[str, Any]],
    asks_about_orders: bool,
    asks_about_cart: bool,
) -> str:
    """Assemble compact, verified context for Gemini without dumping whole tables."""

    sections: list[str] = [f"Customer message: {message}"]
    sections.append(f"Current page: {page_info['page_label']} ({page_info['page_type']})")

    if current_product_full:
        p = current_product_full
        sections.append(
            "Current product being viewed (verified catalogue data):\n"
            + json.dumps(
                {
                    "id": p["id"],
                    "name": p["name"],
                    "brand": p["brand"],
                    "category": p["category"],
                    "price_display": _format_catalog_price(
                        p["price"], p.get("price_status", "verified")
                    ),
                    "stock": p["stock"],
                    "summary": p["summary"],
                    "description": p["description"],
                    "specs": p["specs"],
                    "editorial_insight": p.get("insight"),
                    "customer_comments": comments_by_product.get(p["id"], []),
                },
                ensure_ascii=False,
            )
        )

    if matched_products:
        compact_matches = []
        for p in matched_products:
            if current_product_full and p["id"] == current_product_full["id"]:
                continue
            compact_matches.append(
                {
                    "id": p["id"],
                    "name": p["name"],
                    "brand": p["brand"],
                    "category": p["category"],
                    "price_display": _format_catalog_price(
                        p["price"], p.get("price_status", "verified")
                    ),
                    "stock": p["stock"],
                    "summary": p["summary"],
                    "specs": p["specs"],
                    "editorial_insight": p.get("insight"),
                    "customer_comments": comments_by_product.get(p["id"], []),
                }
            )
        if compact_matches:
            sections.append(
                "Matching TechWorld products (verified catalogue data):\n"
                + json.dumps(compact_matches, ensure_ascii=False)
            )

    if cart_items and (asks_about_cart or page_info["page_type"] in ("cart", "checkout")):
        subtotal = sum(item["line_total"] for item in cart_items)
        sections.append(
            f"Customer cart (verified DB prices, subtotal {format_inr(subtotal)}):\n"
            + json.dumps(cart_items, ensure_ascii=False)
        )

    if user is not None:
        sections.append(f"Signed-in customer: {user['name']}")
        if asks_about_orders or page_info["page_type"] == "account":
            if orders:
                sections.append(
                    "Customer's own orders:\n"
                    + json.dumps(orders, ensure_ascii=False)
                )
            else:
                sections.append("Customer's own orders: No matching orders found on this account.")
    elif asks_about_orders:
        sections.append("Customer authentication: Guest (not signed in; cannot view personal orders).")

    matching_concepts = [
        desc
        for key, desc in COMPONENT_EXPLANATIONS.items()
        if _has_keyword(message.lower(), key)
    ]
    if matching_concepts:
        sections.append("Hardware specification reference:\n" + "\n".join(matching_concepts))

    return "\n\n".join(sections)


USECASE_KEYWORDS = (
    "gaming", "game", "fps", "esports", "general", "everyday", "office", "work",
    "daily", "casual", "basic", "study", "student", "college", "coding", "code",
    "programming", "developer", "travel", "lightweight", "light", "portable",
    "creator", "editing", "video", "design", "3d", "silent", "quiet", "wireless",
    "wired", "ergonomic", "compact", "mac", "apple", "oled", "ips", "rtx", "4k",
    "ultrawide", "ssd", "hdd", "dock", "hub", "charger", "backpack", "webcam",
    "cooling", "router", "microphone", "mic", "stream deck", "wacom", "yubikey",
    "all-in-one", "aio", "imac", "mac mini", "tower", "compare", "alternative",
    "recommend", "pick", "cheap",
)

CLARIFY_BY_CATEGORY: dict[str, str] = {
    "mice": "What will you mainly use the mouse for: general office/everyday work, compact travel, or gaming? Any budget in mind?",
    "laptops": "What's your main use for the laptop—coding, study, everyday portability, or heavy work—and roughly what INR budget?",
    "gaming-laptops": "What games or creative apps (like 3D/ML) are you targeting, and what's your INR budget?",
    "desktops": "Do you want an all-in-one desktop, a compact Mac mini, or an expandable tower—and what will you use it for?",
    "monitors": "Will you use the monitor mainly for coding/office productivity, color-accurate design, or high-refresh gaming?",
    "keyboards": "Do you prefer a compact mechanical wireless board or a quiet slim scissor keyboard, and what layout?",
    "headphones": "Are you after wireless ANC headphones for travel/calls or a wired gaming headset with a boom mic?",
    "storage": "What capacity (1TB or 2TB) and workload do you need—fast video editing over NVMe or budget cold backups?",
    "accessories": "Which laptop accessory do you need—a USB-C dock/hub, 65W–70W charger, backpack, webcam, or cooling pad?",
    "gadgets": "Which desk gadget are you looking at—a Wacom pen tablet, Stream Deck, USB mic, Wi-Fi 6 router, monitor light bar, or YubiKey?",
}


def _build_usecase_clarification(
    *,
    message: str,
    page_info: dict[str, Any],
    asks_about_orders: bool,
    asks_about_cart: bool,
    asks_about_comments: bool,
    matched_brand: str,
) -> str | None:
    """Return a concise Rioto greeting or clarifying question before dumping products."""

    cleaned = message.strip()
    lower = cleaned.lower()
    if re.match(r"^(hi+|hello+|hey+|good\s+(morning|afternoon|evening))[\s!?.]*$", lower):
        return (
            "Hi, I'm Rioto from TechWorld. Tell me what gear you're shopping for—"
            "laptop, desktop, mouse, monitor, or gadget."
        )

    if page_info.get("page_type") == "product" or asks_about_orders or asks_about_cart or asks_about_comments:
        return None
    if matched_brand or _extract_budget_inr(cleaned) is not None:
        return None
    if any(_has_keyword(lower, k) for k in COMPONENT_EXPLANATIONS):
        return None

    # Only match specific category request without a purpose/use-case keyword
    matched_cat = ""
    for phrase, cat_id in sorted(CATEGORY_HINTS.items(), key=lambda x: -len(x[0])):
        if _has_keyword(lower, phrase):
            matched_cat = cat_id
            break
    if not matched_cat:
        return None

    has_specific_usecase = any(_has_keyword(lower, k) for k in USECASE_KEYWORDS)
    # Note: words like 'laptop'/'desktop'/'mouse' alone aren't in USECASE_KEYWORDS, except sub-devices like 'webcam'/'hub' in accessories.
    if matched_cat in ("accessories", "gadgets") and any(
        _has_keyword(lower, sub)
        for sub in ("hub", "dock", "charger", "webcam", "backpack", "cooling", "wacom", "stream deck", "microphone", "mic", "router", "screenbar", "yubikey")
    ):
        return None

    if not has_specific_usecase:
        return CLARIFY_BY_CATEGORY.get(
            matched_cat,
            "What will you mainly use this hardware for, and roughly what budget in INR are you targeting?",
        )
    return None


def _fallback_customer_reply(
    *,
    message: str,
    page_info: dict[str, Any],
    current_product_full: dict[str, Any] | None,
    matched_products: list[dict[str, Any]],
    comments_by_product: dict[str, list[dict[str, str]]],
    cart_items: list[dict[str, Any]],
    user: sqlite3.Row | None,
    orders: list[dict[str, Any]],
    asks_about_orders: bool,
    asks_about_cart: bool,
    asks_about_comments: bool,
) -> str:
    """Deterministic Python salesperson response when Gemini is unconfigured or unavailable."""

    lower = message.lower()

    if asks_about_orders:
        if user is None:
            return (
                "You'll need to sign in to check your orders. Once signed in, ask me about "
                "your order status or visit your Account page to see your progress track."
            )
        if not orders:
            return (
                f"I checked your account ({user['name']}), and I couldn't find any matching orders. "
                "Once you place an order at checkout, its progress will appear here."
            )
        lines = []
        for order in orders[:3]:
            items_text = ", ".join(f"{i['name']} × {i['quantity']}" for i in order["items"])
            eta = (
                f"Estimated arrival: {order['estimated_arrival']}."
                if order["estimated_arrival"]
                else "No arrival estimate has been set yet."
            )
            lines.append(
                f"• {order['order_code']} — {order['status_label']} ({format_inr(order['total'])}) "
                f"· {items_text}. {eta}"
            )
        return (
            "Here are your recent orders:\n"
            + "\n".join(lines)
        )

    if asks_about_cart:
        if not cart_items:
            return (
                "Your cart is currently empty. Tell me what you're shopping for—such as a laptop, "
                "monitor, or keyboard—and your budget, and I can suggest options."
            )
        subtotal = sum(item["line_total"] for item in cart_items)
        lines = [
            f"• {item['name']} × {item['quantity']} — {format_inr(item['line_total'])} ({item['stock']})"
            for item in cart_items
        ]
        return (
            f"Here is what's in your cart (subtotal {format_inr(subtotal)}):\n"
            + "\n".join(lines)
            + "\nAre you looking to add any accessories like a USB-C hub, mouse, or monitor?"
        )

    # Explain requested hardware concepts if asked.
    concept_notes = [
        note for key, note in COMPONENT_EXPLANATIONS.items() if _has_keyword(lower, key)
    ]
    if _has_keyword(lower, "memory") and COMPONENT_EXPLANATIONS["ram"] not in concept_notes:
        concept_notes.append(COMPONENT_EXPLANATIONS["ram"])
    if _has_keyword(lower, "processor") and COMPONENT_EXPLANATIONS["cpu"] not in concept_notes:
        concept_notes.append(COMPONENT_EXPLANATIONS["cpu"])
    if _has_keyword(lower, "graphics") and COMPONENT_EXPLANATIONS["gpu"] not in concept_notes:
        concept_notes.append(COMPONENT_EXPLANATIONS["gpu"])
    if (_has_keyword(lower, "ssd") or _has_keyword(lower, "hdd")) and COMPONENT_EXPLANATIONS["storage"] not in concept_notes:
        concept_notes.append(COMPONENT_EXPLANATIONS["storage"])

    # Current product page handling
    if current_product_full and not matched_products:
        p = current_product_full
        comments = comments_by_product.get(p["id"], [])
        if asks_about_comments:
            if not comments:
                return (
                    f"There are no customer comments recorded for the {p['name']} yet. "
                    "Verified specs list "
                    + ", ".join(f"{s['label']}: {s['value']}" for s in p["specs"][:4])
                    + "."
                )
            quotes = "\n".join(f"• {c['author']}: “{c['body']}”" for c in comments[:4])
            return (
                f"Here is what owners wrote in customer notes for {p['name']} "
                "(personal opinions, separate from official specs):\n"
                + quotes
            )

        specs_text = ", ".join(f"{s['label']}: {s['value']}" for s in p["specs"])
        price_text = _format_catalog_price(p["price"], p.get("price_status", "verified"))
        reply = (
            f"The {p['name']} by {p['brand']} is listed at {price_text} ({p['stock']}). "
            f"Key specifications include {specs_text}."
        )
        ins = p.get("insight")
        if isinstance(ins, dict) and ins.get("whoItSuits"):
            reply += f" TechWorld editorial summary notes it suits {ins['whoItSuits'].lower()} Tradeoff: {ins.get('tradeoff', '')}"
        if comments:
            reply += f" Local community note from {comments[0]['author']}: {comments[0]['body']}"
        if concept_notes:
            reply += " " + " ".join(concept_notes[:2])
        reply += " What will you mainly use it for so I can check if it matches your needs?"
        return reply

    if matched_products:
        if asks_about_comments:
            top = matched_products[0]
            comments = comments_by_product.get(top["id"], [])
            if comments:
                quotes = "\n".join(f"• {c['author']}: “{c['body']}”" for c in comments[:4])
                return (
                    f"Customer reviews for {top['name']} "
                    "(user feedback, separate from official specs):\n"
                    + quotes
                )
            return (
                f"There are no customer reviews recorded for the {top['name']} yet. "
                "Verified specs list "
                + ", ".join(f"{s['label']}: {s['value']}" for s in top["specs"][:4])
                + "."
            )

        budget_mentioned = _extract_budget_inr(message)
        lowered = message.lower()
        specific_need = any(
            _has_keyword(lowered, k)
            for k in (*USECASE_KEYWORDS, *(b for b in KNOWN_BRANDS))
        )
        if not budget_mentioned and not specific_need:
            return (
                "What will you mainly use this gear for, and roughly what INR budget "
                "do you have in mind?"
            )

        lines = []
        for p in matched_products[:3]:
            key_specs = "; ".join(f"{s['label']}: {s['value']}" for s in p["specs"][:3])
            price_text = _format_catalog_price(p["price"], p.get("price_status", "verified"))
            lines.append(
                f"• {p['name']} — {price_text} ({p['stock']}).\n  Specs: {key_specs}."
            )
        prefix = (" ".join(concept_notes[:2]) + "\n\n") if concept_notes else ""
        return (
            prefix
            + "Top matches from the TechWorld catalog:\n\n"
            + "\n\n".join(lines)
            + "\n\nWant me to compare two of these or narrow by price?"
        )

    if concept_notes:
        return (
            " ".join(concept_notes[:2])
            + "\n\nTell me your use case and INR budget, and I'll match exact options."
        )

    return (
        "Hi, I'm Rioto from TechWorld. Tell me what device you need—laptop, desktop, "
        "mouse, accessory, or gadget—and your budget."
    )


def handle_customer_chat(
    db: sqlite3.Connection,
    *,
    message: str,
    history: list[dict[str, str]],
    session_id: str,
    context: CustomerChatContext | None,
    user: sqlite3.Row | None,
) -> dict[str, Any]:
    """Process a storefront customer chat request safely and efficiently."""

    if _is_clearly_off_topic(message, context):
        return {
            "reply": OFF_TOPIC_REPLY,
            "session_id": session_id,
            "mode": "policy-guard",
            "recommended_products": [],
        }

    lower = message.lower()
    page_info = _describe_page(
        db,
        context.path if context else "/",
        context.product_slug if context else None,
    )

    matched_brand_early = next((b for b in KNOWN_BRANDS if _has_keyword(lower, b)), "")
    asks_orders_early = bool(
        re.search(r"\border|orders|tracking|track|delivery|arrival|shipped|status\b", lower)
    )
    asks_cart_early = bool(
        re.search(r"\bcart|bag|checkout|subtotal\b", lower)
    ) or page_info["page_type"] in ("cart", "checkout")
    asks_comments_early = bool(
        re.search(r"\bcomment|comments|review|reviews|opinion|feedback|notes\b", lower)
    )

    clarify = _build_usecase_clarification(
        message=message,
        page_info=page_info,
        asks_about_orders=asks_orders_early,
        asks_about_cart=asks_cart_early,
        asks_about_comments=asks_comments_early,
        matched_brand=matched_brand_early,
    )
    if clarify:
        return {
            "reply": clarify,
            "session_id": session_id,
            "mode": "clarify-first",
            "recommended_products": [],
        }

    search_message = message
    if re.search(r"\b(general|everyday|daily|basic|regular|normal|casual|office|work)\b", lower):
        search_message = f"{message} wireless ergonomic bluetooth quiet office travel productivity"
    elif re.search(r"\b(gaming|gamer|esports|fps|valorant|cs2)\b", lower):
        search_message = f"{message} gaming esports optical rtx"

    current_product_full: dict[str, Any] | None = None
    if page_info["page_type"] == "product":
        row = db.execute(
            "SELECT * FROM products WHERE id = ? AND archived = 0",
            (page_info["product"]["id"],),
        ).fetchone()
        if row:
            current_product_full = _product_card_dict(row)
            current_product_full["description"] = row["description"]

    asks_about_orders = any(
        w in lower
        for w in (
            "order", "delivery", "deliver", "shipping", "ship",
            "track", "tracking", "arrival", "arrive", "status", "package", "eta",
        )
    )
    asks_about_cart = any(
        w in lower for w in ("cart", "bag", "basket", "checkout", "my items")
    )
    asks_about_comments = any(
        w in lower
        for w in ("comment", "review", "feedback", "opinion", "owners", "people say", "worth")
    )

    asks_similar = any(
        w in lower for w in ("compare", "similar", "alternative", "alternatives", "instead")
    )

    if current_product_full and asks_similar:
        matched_products = _search_similar_products(db, current_product_full)
    elif current_product_full and _is_current_product_followup(message, current_product_full):
        matched_products = []
    else:
        search_query = search_message
        if history and not any(_has_keyword(lower, cat_kw) for cat_kw in CATEGORY_HINTS):
            recent_user = " ".join(
                t.get("content", "")
                for t in history[-4:]
                if t.get("role") == "user"
            ).lower()
            if recent_user:
                for phrase in sorted(CATEGORY_HINTS, key=len, reverse=True):
                    if _has_keyword(recent_user, phrase):
                        search_query = f"{phrase} {search_message}"
                        break
        matched_products = _search_relevant_products(db, search_query)
    comment_target_ids: list[str] = []
    if current_product_full:
        comment_target_ids.append(current_product_full["id"])
    if asks_about_comments or not current_product_full:
        for p in matched_products:
            if p["id"] not in comment_target_ids:
                comment_target_ids.append(p["id"])

    comments_by_product = (
        _fetch_product_comments(db, comment_target_ids)
        if (comment_target_ids and (asks_about_comments or current_product_full or matched_products))
        else {}
    )

    cart_items = _resolve_cart_items(db, context)
    orders = (
        _fetch_customer_orders(db, user["id"], message)
        if (user is not None and (asks_about_orders or page_info["page_type"] == "account"))
        else []
    )

    prompt = _build_grounding_prompt(
        message=message,
        page_info=page_info,
        current_product_full=current_product_full,
        matched_products=matched_products,
        comments_by_product=comments_by_product,
        cart_items=cart_items,
        user=user,
        orders=orders,
        asks_about_orders=asks_about_orders,
        asks_about_cart=asks_about_cart,
    )

    bounded_history = history[-8:]
    ai_result = run_gemini_text(
        system_instruction=CUSTOMER_SYSTEM_INSTRUCTION,
        user_prompt=prompt,
        history=bounded_history,
        temperature=0.35,
    )

    if ai_result.ok and ai_result.text:
        reply_text = ai_result.text
        mode = "gemini"
    else:
        reply_text = _fallback_customer_reply(
            message=message,
            page_info=page_info,
            current_product_full=current_product_full,
            matched_products=matched_products,
            comments_by_product=comments_by_product,
            cart_items=cart_items,
            user=user,
            orders=orders,
            asks_about_orders=asks_about_orders,
            asks_about_cart=asks_about_cart,
            asks_about_comments=asks_about_comments,
        )
        mode = {
            "unconfigured": "local-fallback",
            "timeout": "timeout-fallback",
        }.get(ai_result.mode, "unavailable-fallback")

    named_cards = [
        {
            "id": p["id"],
            "slug": p["slug"],
            "name": p["name"],
            "brand": p["brand"],
            "price": p["price"],
            "price_status": p.get("price_status", "verified"),
            "stock": p["stock"],
            "image": p.get("image", "/placeholder.svg"),
        }
        for p in matched_products
        if (not current_product_full or p["id"] != current_product_full["id"])
        and _product_mentioned_in_reply(p, reply_text)
    ][:3]

    return {
        "reply": reply_text,
        "session_id": session_id,
        "mode": mode,
        "recommended_products": named_cards,
    }
