"""
customer_chat.py — grounded storefront sales & double-confirmed order assistant.

Features:
- Uses hybrid SQLite queries + Chroma/Gemini embedding RAG (`services/rag/retriever.py`)
  to match specific models (even with typos/variants) and store policies/reviews.
- Clarifies use-case first ONLY for broad category requests (never blocking specific
  product requests and never repeating the same clarification question twice).
- Supports signed-in customer order placement strictly via a backend-enforced two-step
  double confirmation (`review` -> `final_confirm` -> `executed`) backed by
  `customer_pending_orders` and `create_customer_order_record`.
- Strictly customer-scoped: never exposes admin endpoints or another customer's data.
"""

from __future__ import annotations

import json
import re
import secrets
import sqlite3
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import HTTPException
from pydantic import ValidationError

from app.routers.orders import create_customer_order_record
from app.schemas import CustomerChatContext, CustomerChatOrderConfirmRequest, OrderCreateRequest
from app.security import now_iso
from app.services.ai_client import run_gemini_text
from app.services.rag.retriever import retrieve
from app.services.store_ops import format_inr

STATUS_LABELS = {
    "accepted": "Accepted",
    "shipped": "Shipped",
    "out-for-delivery": "Out for delivery",
    "delivered": "Delivered",
}

CONFIRM_WORDS = {"yes", "y", "confirm", "proceed", "go ahead", "do it", "place order", "confirm order", "ok", "book it"}
CANCEL_WORDS = {"no", "n", "cancel", "abort", "stop", "nevermind", "reject"}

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
    "asus", "lenovo", "hp", "dell", "acer", "apple", "msi", "samsung",
    "microsoft", "lg", "keychron", "logitech", "razer", "sony", "sandisk",
    "wd", "seagate", "anker", "belkin", "tp-link", "targus", "cooler master",
    "wacom", "elgato", "hyperx", "benq", "yubico",
)

# Specific product model series / variant indicators that mean the user already named a product.
SPECIFIC_MODEL_TOKENS = (
    "macbook", "zenbook", "vivobook", "rog", "zephyrus", "tuf", "inspiron",
    "xps", "victus", "omnibook", "pavilion", "ideapad", "thinkpad", "thinkcentre",
    "legion", "nitro", "swift", "aspire", "surface", "gram", "imac", "mac mini",
    "optiplex", "ultrasharp", "keychron", "pebble", "mx master", "mx anywhere",
    "deathadder", "g502", "viper", "wh-1000xm5", "xm5", "airpods", "cloud iii",
    "t7", "passport", "stream deck", "screenbar", "yubikey", "wacom", "intuos",
    "streamcam", "brio", "wd19s", "da310", "m350s", "512gb", "256gb", "1tb",
    "2tb", "512", "256", "m3", "m4", "m5", "rtx",
)

STOPWORDS = {
    "a", "an", "and", "are", "about", "any", "at", "best", "book", "budget", "buy",
    "can", "compare", "cost", "do", "does", "for", "from", "get", "good",
    "gp", "have", "help", "how", "i", "in", "is", "it", "looking", "me", "more",
    "my", "need", "of", "on", "or", "order", "please", "price", "recommend", "show",
    "some", "tell", "than", "that", "the", "this", "to", "u", "under", "varient",
    "variant", "want", "what", "which", "with", "would", "you", "your",
}

COMPONENT_EXPLANATIONS: dict[str, str] = {
    "gpu": (
        "A GPU renders 3D games, shaders, video effects, and GPU-accelerated workloads. "
        "Dedicated GPUs like NVIDIA RTX 4050/4060/4070 deliver much higher frame rates than integrated graphics."
    ),
    "cpu": (
        "A CPU runs your OS, apps, code builds, and multitasking. Newer multi-core chips "
        "(Intel Core Ultra, AMD Ryzen 7/AI, Apple M4/M5) keep heavy workloads snappy."
    ),
    "ram": (
        "RAM holds active apps and tabs. 8GB fits light study; 16GB is the sweet spot for coding "
        "and multitasking; 24GB–32GB suits heavy editing, VMs, and 3D work."
    ),
    "storage": (
        "NVMe SSDs boot and load apps far faster than mechanical HDDs, while portable HDDs offer "
        "lower cost per TB for cold backups."
    ),
    "oled": (
        "OLED displays deliver deep blacks and vivid contrast for media and low-light work; IPS panels "
        "avoid burn-in risk with crisp text and consistent viewing angles."
    ),
    "refresh": (
        "Refresh rate (Hz) sets how many times a screen updates per second—60Hz for office work, "
        "120Hz–165Hz for smooth motion and competitive gaming."
    ),
    "usb-c": (
        "USB-C Power Delivery (PD) carries display video, data, and 65W–100W charging over one cable."
    ),
}

DOMAIN_KEYWORDS = (
    "techworld", "rioto", "laptop", "notebook", "ultrabook", "macbook", "zenbook", "legion",
    "victus", "nitro", "inspiron", "pavilion", "ideapad", "thinkpad", "xps", "desktop",
    "aio", "imac", "mac mini", "thinkcentre", "optiplex", "monitor", "display", "screen",
    "keyboard", "mouse", "mice", "headphone", "earbud", "airpods", "ssd", "hdd", "storage",
    "drive", "webcam", "backpack", "stand", "hub", "dock", "charger", "adapter", "cooler",
    "gadget", "gadgets", "wacom", "stream deck", "microphone", "mic", "router", "screenbar",
    "yubikey", "gpu", "graphics", "rtx", "cpu", "processor", "ram", "memory", "nvme", "oled",
    "ips", "hz", "refresh", "dpi", "usb", "thunderbolt", "battery", "weight", "spec",
    "specs", "specification", "hardware", "pc", "computer", "gaming", "work", "office",
    "general", "study", "coding", "editing", "product", "price", "rupee", "inr", "₹",
    "stock", "cart", "checkout", "order", "book", "delivery", "shipping", "track", "tracking",
    "arrival", "status", "comment", "review", "opinion", "feedback", "compare", "recommend",
    "alternative", "accessories", "buy", "shop", "policy", "return", "refund", "warranty",
    "support", "hours", "faq", "hi", "hello", "hey", "another", "confirm", "yes", "no",
    *KNOWN_BRANDS,
)

OFF_TOPIC_PATTERNS = (
    r"\bpalindrome\b", r"\bfibonacci\b", r"\bprime number\b", r"\bfactorial\b",
    r"\bsorting algorithm\b", r"\brecipe\b|\bweather\b|\bhoroscope\b|\bjoke\b|\bpoem\b|\bessay\b|\bstory\b",
    r"\bwrite (a|me|an) (python|java|c\+\+|javascript|sql|code|program|script)\b",
    r"\bhomework\b|\bcalculus\b|\balgebra\b|\bphotosynthesis\b|\bpresident of\b|\bcapital of\b",
)

OFF_TOPIC_REPLY = (
    "I'm Rioto, TechWorld's storefront assistant. I only handle TechWorld products, specs, "
    "policies, gear recommendations, and your orders—what hardware can I help you with?"
)

CUSTOMER_SYSTEM_INSTRUCTION = """You are Rioto, TechWorld's sharp, flexible sales and order assistant for the TechWorld India hardware storefront.

Rules:
1. Be direct, clear, and concise—zero fluffy filler phrases ("I'd be glad to help", "Could you share a bit about...").
2. Broad browse vs. specific product:
   - If the customer only names a broad category (like "mouse" or "laptop") without stating a purpose, budget, or specific model—AND you didn't already ask in the previous turn—ask ONE crisp clarifying question first about purpose and budget.
   - If the customer names a specific product, model, or configuration (e.g., "MacBook Air 13", "512GB", "Zenbook 14"), NEVER ask a generic preference gate before showing it: immediately present the matching product(s) from the catalog facts with INR price, stock, and 2–3 key specs, then ask ONE short closing question about their intended purpose or whether they want to book/compare it.
3. Keep the conversation natural across turns: use recent chat history so follow-ups like "coding" or "512gb" continue smoothly on the discussed product rather than switching topics or repeating a previous question.
4. Store policies & reviews: distinguish customer comments/opinions from verified specifications, and cite policy facts from the retrieved RAG passages when asked about shipping, returns, warranty, or support hours.
5. Stay strictly within retrieved TechWorld catalog facts, verified specs, store policies, customer comments, cart, and the signed-in customer's own orders. Do NOT give unrelated general/external web advice, invent prices/stock/SKUs/dates, or recommend unlisted hardware not present in the provided TechWorld context.
6. Output clean plain text only—no Markdown asterisks (**), hashes (##), backticks, code fences, or raw JSON."""

USECASE_KEYWORDS = (
    "gaming", "game", "fps", "esports", "general", "everyday", "office", "work",
    "daily", "casual", "basic", "study", "student", "college", "coding", "code",
    "programming", "developer", "travel", "lightweight", "light", "portable",
    "creator", "editing", "video", "design", "3d", "silent", "quiet", "wireless",
    "wired", "ergonomic", "compact", "oled", "ips", "rtx", "4k", "ultrawide",
    "ssd", "hdd", "dock", "hub", "charger", "backpack", "webcam", "cooling",
    "router", "microphone", "mic", "stream deck", "wacom", "yubikey",
    "all-in-one", "aio", "imac", "mac mini", "tower", "compare", "alternative",
    "recommend", "pick", "cheap", "under", "below", "budget",
)

CLARIFY_BY_CATEGORY: dict[str, str] = {
    "mice": "What will you mainly use the mouse for—office/everyday work, travel, or gaming—and any INR budget?",
    "laptops": "What's your main use for the laptop—coding, study, everyday portability, or heavy work—and roughly what INR budget?",
    "gaming-laptops": "What games or creator apps are you targeting, and what's your INR budget?",
    "desktops": "Do you want an all-in-one desktop, compact Mac mini, or expandable tower—and what will you use it for?",
    "monitors": "Will you use the monitor mainly for coding/office, colour work, or high-refresh gaming?",
    "keyboards": "Do you prefer a compact mechanical wireless board or a quiet slim scissor keyboard?",
    "headphones": "Are you after wireless ANC headphones for travel/calls or a wired gaming headset?",
    "storage": "What capacity (1TB or 2TB) and workload do you need—fast NVMe editing or cold backups?",
    "accessories": "Which laptop accessory do you need—USB-C dock/hub, 65W–70W charger, backpack, webcam, or cooling pad?",
    "gadgets": "Which desk gadget are you after—Wacom tablet, Stream Deck, USB mic, Wi-Fi 6 router, light bar, or YubiKey?",
}


# ---------------------------------------------------------------------------
# Basic formatting & parsing helpers
# ---------------------------------------------------------------------------

def _format_catalog_price(price: float, price_status: str = "verified") -> str:
    if price_status == "unavailable" or price <= 0:
        return "Price unavailable in India"
    if price_status == "indicative":
        return f"~{format_inr(price)} (indicative)"
    return format_inr(price)


def _has_keyword(text: str, keyword: str) -> bool:
    if keyword == "₹":
        return "₹" in text
    return bool(re.search(rf"\b{re.escape(keyword)}\b", text))


def _extract_budget_inr(text: str) -> float | None:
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


def _extract_quantity(text: str) -> int:
    match = re.search(r"\b(\d{1,2})\s*(?:units?|pcs?|pieces?|qty|quantity|x|laptops?|mice|items?)\b", text.lower())
    if match:
        return max(1, min(99, int(match.group(1))))
    return 1


def _product_card_dict(row: sqlite3.Row) -> dict[str, Any]:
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
        "stock_qty": row["stock_qty"],
        "summary": row["summary"],
        "specs": json.loads(row["specs_json"] or "[]"),
        "image": primary_image,
        "insight": metadata.get("insight"),
        "featured": bool(row["featured"]),
    }


def _product_mentioned_in_reply(product: dict[str, Any], reply_text: str) -> bool:
    hay = reply_text.lower()
    name_l = product["name"].lower()
    base_name = re.sub(r"\s*\([^)]*\)", "", name_l).strip()
    short_no_brand = base_name.removeprefix(product["brand"].lower()).strip()

    paren_match = re.search(r"\(([^)]+)\)", name_l)
    if paren_match:
        chip_tokens = [t for t in ("m3", "m4", "m5", "m6") if t in paren_match.group(1)]
        if chip_tokens and not any(t in hay for t in chip_tokens):
            return False

    return any(
        phrase and len(phrase) >= 5 and phrase in hay
        for phrase in (name_l, base_name, short_no_brand, product["slug"].replace("-", " "))
    )


def _describe_page(db: sqlite3.Connection, path: str, product_slug: str | None) -> dict[str, Any]:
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
    """Build opening context and short product intro for Rioto."""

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
            f" ({comment_count} customer {'note' if comment_count == 1 else 'notes'} on page.)"
            if comment_count > 0
            else ""
        )
        price_label = _format_catalog_price(product["price"], product.get("price_status", "verified"))
        intro = (
            f"{product['name']} by {product['brand']} — {price_label} ({stock_text}). "
            f"{product['summary']}"
            + (f" Key specs: {spec_line}." if spec_line else "")
            + comment_note
            + " What will you use it for, or would you like me to book an order for you?"
        )
        suggestions = ["Explain specs", "Book this item", "Does this fit coding?", "Compare alternatives"]
        return {
            "page_type": "product",
            "page_label": product["name"],
            "product": product,
            "intro": intro,
            "suggestions": suggestions,
        }

    suggestions_by_page = {
        "cart": ["Review cart", "Compatibility check", "Order tracking"],
        "checkout": ["Cart summary", "Order stages"],
        "account": ["Latest order status", "Arrival estimate", "Delivery stages"],
        "shop": ["Pick a laptop", "Mouse for work vs gaming", "OLED vs IPS"],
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


# ---------------------------------------------------------------------------
# Intent & Hybrid RAG + SQLite Search
# ---------------------------------------------------------------------------

def _is_clearly_off_topic(message: str, _context: CustomerChatContext | None) -> bool:
    lower = message.lower().strip()
    if any(_has_keyword(lower, kw) for kw in DOMAIN_KEYWORDS):
        return False
    return any(re.search(pattern, lower) for pattern in OFF_TOPIC_PATTERNS)


def _is_specific_product_query(message: str) -> bool:
    """Return True when the user already named a specific product model, variant, or capacity."""

    lower = message.lower()
    if any(tok in lower for tok in SPECIFIC_MODEL_TOKENS):
        return True
    if re.search(r"\b(air|pro|slim|nitro|victus|ideapad|thinkpad|inspiron|zenbook)\s*\d{2}\b", lower):
        return True
    if any(_has_keyword(lower, brand) for brand in KNOWN_BRANDS) and len(lower.split()) >= 2:
        return True
    return False


def _already_asked_clarification(history: list[dict[str, str]]) -> bool:
    """Avoid repeating a clarifying preference prompt on back-to-back turns."""

    for item in reversed(history[-4:]):
        if item.get("role") == "assistant":
            txt = (item.get("content") or "").lower()
            if any(phrase in txt for phrase in ("main use", "what will you mainly use", "inr budget", "do you prefer", "what games", "which laptop accessory")):
                return True
            return False
    return False


def _is_booking_intent(message: str) -> bool:
    """Detect intent to place/book a new order (distinct from status/tracking checks)."""

    lower = message.lower().strip()
    if re.search(r"\b(cancel|track|tracking|status|where is my order|arrival|eta|stages)\b", lower):
        return False
    if re.search(r"\b(book|place\s+(an?\s+)?order|buy\s+(it|this|that|now|one|another)|want\s+another\s+one)\b", lower):
        return True
    if re.search(r"\border\s+(it|this|that|one|another|a\s+[a-z0-9]+|for\s+me)\b", lower):
        return True
    return False


def _build_usecase_clarification(
    *,
    message: str,
    history: list[dict[str, str]],
    page_info: dict[str, Any],
    asks_about_orders: bool,
    asks_about_cart: bool,
    asks_about_comments: bool,
    asks_about_policy: bool,
    matched_brand: str,
) -> str | None:
    cleaned = message.strip()
    lower = cleaned.lower()

    if re.match(r"^(hi+|hello+|hey+|good\s+(morning|afternoon|evening))[\s!?.]*$", lower):
        return (
            "Hi, I'm Rioto from TechWorld. Tell me what you're looking for—"
            "laptop, desktop, mouse, monitor, or a specific model name."
        )

    # Never block specific product requests, order/cart/policy queries, or back-to-back replies!
    if (
        page_info.get("page_type") == "product"
        or _is_specific_product_query(cleaned)
        or _already_asked_clarification(history)
        or asks_about_orders
        or asks_about_cart
        or asks_about_comments
        or asks_about_policy
        or matched_brand
        or _extract_budget_inr(cleaned) is not None
        or any(_has_keyword(lower, k) for k in COMPONENT_EXPLANATIONS)
    ):
        return None

    matched_cat = ""
    for phrase, cat_id in sorted(CATEGORY_HINTS.items(), key=lambda x: -len(x[0])):
        if _has_keyword(lower, phrase):
            matched_cat = cat_id
            break
    if not matched_cat:
        return None

    if matched_cat in ("accessories", "gadgets") and any(
        _has_keyword(lower, sub)
        for sub in ("hub", "dock", "charger", "webcam", "backpack", "cooling", "wacom", "stream deck", "microphone", "mic", "router", "screenbar", "yubikey")
    ):
        return None

    if not any(_has_keyword(lower, k) for k in USECASE_KEYWORDS):
        return CLARIFY_BY_CATEGORY.get(
            matched_cat,
            "What will you mainly use this hardware for, and roughly what budget in INR are you targeting?",
        )
    return None


def _retrieve_rag_context(search_query: str) -> dict[str, Any]:
    """Safely query the Chroma + Gemini embedding RAG index (non-fatal fallback)."""

    if not search_query or len(search_query.strip()) < 3:
        return {"product_scores": {}, "passages": []}
    try:
        hits = retrieve(search_query, top_k=6)
    except Exception:
        return {"product_scores": {}, "passages": []}

    product_scores: dict[str, float] = {}
    passages: list[dict[str, Any]] = []
    for hit in hits:
        stype = str(hit.metadata.get("source_type") or "")
        pid = str(hit.metadata.get("product_id") or "").strip()
        if stype == "product" and pid:
            prev = product_scores.get(pid, 0.0)
            if hit.score > prev:
                product_scores[pid] = hit.score
        elif stype in ("policy", "doc", "review"):
            passages.append(
                {
                    "source_type": stype,
                    "title": str(hit.metadata.get("title") or "TechWorld Knowledge"),
                    "text": hit.text[:700],
                    "score": round(hit.score, 4),
                }
            )

    return {"product_scores": product_scores, "passages": passages[:4]}


def _score_product_match(product: dict[str, Any], tokens: list[str], rag_score: float) -> tuple[int, float, int, int]:
    hay = f"{product['name']} {product['brand']} {product['category']} {product['summary']}".lower()
    spec_text = " ".join(f"{s['label']} {s['value']}" for s in product.get("specs", [])).lower()
    full_hay = f"{hay} {spec_text}"

    # Normalize common user typos/spacing variants (512gb / 512 gp -> 512)
    expanded_tokens: list[str] = []
    for tok in tokens:
        expanded_tokens.append(tok)
        m = re.match(r"^(\d+)(gb|tb|gp)$", tok)
        if m:
            expanded_tokens.append(m.group(1))

    token_hits = sum(1 for tok in set(expanded_tokens) if tok in full_hay)
    name_hits = sum(1 for tok in set(expanded_tokens) if tok in product["name"].lower())
    in_stock_flag = 0 if product["stock"] == "out-of-stock" else 1
    featured_flag = 1 if product.get("featured") else 0
    return (name_hits * 2 + token_hits, round(rag_score, 3), in_stock_flag, featured_flag)


def _search_relevant_products(
    db: sqlite3.Connection,
    query_text: str,
    rag_product_scores: dict[str, float] | None = None,
) -> list[dict[str, Any]]:
    """Combine SQLite filtering and RAG embedding candidates cleanly."""

    lower = query_text.lower()
    budget = _extract_budget_inr(lower)

    matched_category = None
    for phrase, category_id in sorted(CATEGORY_HINTS.items(), key=lambda x: -len(x[0])):
        if _has_keyword(lower, phrase):
            matched_category = category_id
            break

    matched_brand = None
    for brand in KNOWN_BRANDS:
        if _has_keyword(lower, brand):
            matched_brand = brand
            break

    raw_tokens = re.findall(r"[a-z0-9]{2,}", lower)
    tokens: list[str] = []
    for tok in raw_tokens:
        if tok in STOPWORDS or tok == matched_brand:
            continue
        if tok in CATEGORY_HINTS and not any(t.isdigit() for t in tok) and tok != "macbook":
            continue
        tokens.append(tok)

    candidates_by_id: dict[str, dict[str, Any]] = {}

    # 1. Load live SQLite records for RAG semantic product hits first (authoritative DB prices & stock).
    if rag_product_scores:
        placeholders = ", ".join("?" for _ in rag_product_scores)
        rag_rows = db.execute(
            f"SELECT * FROM products WHERE archived = 0 AND id IN ({placeholders})",
            tuple(rag_product_scores.keys()),
        ).fetchall()
        for row in rag_rows:
            card = _product_card_dict(row)
            if budget is not None and (card["price"] <= 0 or card["price"] > budget):
                continue
            if matched_brand and card["brand"].lower() != matched_brand:
                continue
            candidates_by_id[card["id"]] = card

    # 2. Targeted SQLite query for explicit keyword/brand/category/budget signals.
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
        for tok in tokens[:5]:
            norm_tok = re.sub(r"(gb|gp)$", "", tok) if re.match(r"^\d+(gb|gp)$", tok) else tok
            like = f"%{norm_tok}%"
            token_clauses.append(
                "(LOWER(name) LIKE ? OR LOWER(summary) LIKE ? OR LOWER(description) LIKE ? OR LOWER(specs_json) LIKE ?)"
            )
            values.extend([like, like, like, like])
        conditions.append("(" + " OR ".join(token_clauses) + ")")

    if len(conditions) > 1:
        rows = db.execute(
            f"""
            SELECT *
            FROM products
            WHERE {' AND '.join(conditions)}
            ORDER BY CASE WHEN stock = 'out-of-stock' THEN 1 ELSE 0 END ASC,
                     featured DESC,
                     price_cents ASC
            LIMIT 10
            """,
            values,
        ).fetchall()
        for row in rows:
            card = _product_card_dict(row)
            candidates_by_id.setdefault(card["id"], card)

        if not rows and (matched_category or matched_brand or budget is not None):
            relaxed = ["archived = 0"]
            rvals: list[Any] = []
            if matched_category:
                relaxed.append("category = ?")
                rvals.append(matched_category)
            if matched_brand:
                relaxed.append("LOWER(brand) = ?")
                rvals.append(matched_brand)
            if budget is not None:
                relaxed.append("price_cents > 0 AND price_cents <= ?")
                rvals.append(round(budget * 100))
            for row in db.execute(
                f"SELECT * FROM products WHERE {' AND '.join(relaxed)} ORDER BY featured DESC LIMIT 6",
                rvals,
            ).fetchall():
                card = _product_card_dict(row)
                candidates_by_id.setdefault(card["id"], card)

    rag_scores = rag_product_scores or {}
    ranked = sorted(
        candidates_by_id.values(),
        key=lambda item: _score_product_match(item, tokens, rag_scores.get(item["id"], 0.0)),
        reverse=True,
    )
    return ranked[:6]


def _search_similar_products(db: sqlite3.Connection, current_product: dict[str, Any]) -> list[dict[str, Any]]:
    rows = db.execute(
        """
        SELECT * FROM products
        WHERE archived = 0 AND category = ? AND id != ?
        ORDER BY ABS(price_cents - ?) ASC, featured DESC
        LIMIT 4
        """,
        (current_product["category"], current_product["id"], round(current_product["price"] * 100)),
    ).fetchall()
    return [_product_card_dict(row) for row in rows]


def _is_current_product_followup(message: str, current_product: dict[str, Any]) -> bool:
    lower = message.lower()
    if any(w in lower for w in ("compare", "similar", "alternative", "alternatives", "other ", "under ", "below ", "budget")):
        return False
    for brand in KNOWN_BRANDS:
        if brand != current_product["brand"].lower() and _has_keyword(lower, brand):
            return False
    name_tokens = [tok for tok in re.findall(r"[a-z0-9]{2,}", current_product["name"].lower()) if tok not in STOPWORDS]
    mentions_current = sum(1 for tok in name_tokens[:4] if tok in lower) >= 2
    return mentions_current or any(
        _has_keyword(lower, tok)
        for tok in (
            "this", "it", "spec", "specs", "specification", "explain", "processor",
            "cpu", "gpu", "graphics", "memory", "ram", "storage", "ssd", "display",
            "screen", "oled", "ips", "battery", "weight", "port", "ports", "switch",
            "sensor", "dpi", "good", "coding", "gaming", "work", "study", "editing",
            "worth", "review", "reviews", "comment", "comments", "feedback", "opinion",
        )
    )


def _fetch_product_comments(
    db: sqlite3.Connection,
    product_ids: list[str],
    limit_per_product: int = 5,
) -> dict[str, list[dict[str, str]]]:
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
                {"author": r["user_name"], "body": r["body"], "created_at": r["created_at"]}
                for r in rows
            ]
    return result


def _resolve_cart_items(db: sqlite3.Connection, context: CustomerChatContext | None) -> list[dict[str, Any]]:
    if not context or not context.cart_items:
        return []
    qty_by_id: dict[str, int] = {}
    for line in context.cart_items:
        qty_by_id[line.product_id] = qty_by_id.get(line.product_id, 0) + line.quantity
    placeholders = ", ".join("?" for _ in qty_by_id)
    rows = db.execute(
        f"SELECT id, slug, name, brand, category, price_cents, stock FROM products WHERE id IN ({placeholders}) AND archived = 0",
        tuple(qty_by_id.keys()),
    ).fetchall()
    resolved = []
    for row in rows:
        qty = qty_by_id[row["id"]]
        unit_price = row["price_cents"] / 100
        resolved.append({
            "id": row["id"], "slug": row["slug"], "name": row["name"],
            "brand": row["brand"], "stock": row["stock"], "quantity": qty,
            "unit_price": unit_price, "line_total": unit_price * qty,
        })
    return resolved


def _fetch_customer_orders(db: sqlite3.Connection, user_id: int, message: str) -> list[dict[str, Any]]:
    order_ref = re.search(r"(?:tw-|#)\s*0*(\d+)", message.lower())
    if order_ref:
        rows = db.execute(
            "SELECT * FROM orders WHERE id = ? AND user_id = ?",
            (int(order_ref.group(1)), user_id),
        ).fetchall()
    else:
        rows = db.execute(
            "SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 5",
            (user_id,),
        ).fetchall()

    orders: list[dict[str, Any]] = []
    for row in rows:
        items = db.execute(
            "SELECT product_id, product_name, quantity, line_total_cents FROM order_items WHERE order_id = ? ORDER BY id ASC",
            (row["id"],),
        ).fetchall()
        orders.append({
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
                    "product_id": i["product_id"],
                    "name": i["product_name"],
                    "quantity": i["quantity"],
                    "line_total": i["line_total_cents"] / 100,
                }
                for i in items
            ],
        })
    return orders


# ---------------------------------------------------------------------------
# Customer double-confirmation chat order placement (`customer_pending_orders`)
# ---------------------------------------------------------------------------

def _default_shipping_for_user(db: sqlite3.Connection, user: sqlite3.Row) -> dict[str, Any]:
    latest = db.execute(
        """
        SELECT customer_name, email, phone, address, city, postal_code, country
        FROM orders
        WHERE user_id = ?
        ORDER BY id DESC
        LIMIT 1
        """,
        (user["id"],),
    ).fetchone()
    if latest is not None:
        return {
            "customer_name": latest["customer_name"],
            "email": latest["email"],
            "phone": latest["phone"] or "",
            "address": latest["address"],
            "city": latest["city"],
            "postal_code": latest["postal_code"],
            "country": latest["country"],
        }
    return {
        "customer_name": user["name"],
        "email": user["email"],
        "phone": "",
        "address": "",
        "city": "",
        "postal_code": "",
        "country": "India",
    }


def _shipping_is_complete(shipping: dict[str, Any]) -> bool:
    return (
        len(str(shipping.get("customer_name") or "").strip()) >= 2
        and "@" in str(shipping.get("email") or "")
        and len(str(shipping.get("address") or "").strip()) >= 5
        and len(str(shipping.get("city") or "").strip()) >= 2
        and len(str(shipping.get("postal_code") or "").strip()) >= 3
        and len(str(shipping.get("country") or "").strip()) >= 2
    )


def _format_pending_order_payload(db: sqlite3.Connection, row: sqlite3.Row) -> dict[str, Any] | None:
    prod_row = db.execute(
        "SELECT * FROM products WHERE id = ? AND archived = 0",
        (row["product_id"],),
    ).fetchone()
    if prod_row is None:
        return None
    prod = _product_card_dict(prod_row)
    try:
        shipping = json.loads(row["shipping_json"] or "{}")
    except json.JSONDecodeError:
        shipping = {}
    qty = max(1, int(row["quantity"]))
    return {
        "id": row["id"],
        "stage": row["stage"],  # "review" (step 1 of 2) | "final_confirm" (step 2 of 2)
        "product": {
            "id": prod["id"],
            "slug": prod["slug"],
            "name": prod["name"],
            "brand": prod["brand"],
            "price": prod["price"],
            "price_status": prod.get("price_status", "verified"),
            "stock": prod["stock"],
            "stock_qty": prod["stock_qty"],
            "image": prod["image"],
        },
        "quantity": qty,
        "total": round(prod["price"] * qty, 2),
        "shipping": shipping,
        "shipping_complete": _shipping_is_complete(shipping),
        "summary": row["summary"],
        "expires_at": row["expires_at"],
    }


def _stage_customer_pending_order(
    db: sqlite3.Connection,
    *,
    user: sqlite3.Row,
    session_id: str,
    product: dict[str, Any],
    quantity: int,
) -> dict[str, Any]:
    # Expire older active drafts for this session cleanly so there is one unambiguous draft.
    db.execute(
        """
        UPDATE customer_pending_orders
        SET stage = 'cancelled'
        WHERE user_id = ? AND session_id = ? AND stage IN ('review', 'final_confirm')
        """,
        (user["id"], session_id),
    )

    shipping = _default_shipping_for_user(db, user)
    draft_id = f"cord-{secrets.token_hex(6)}"
    expires = (datetime.now(timezone.utc) + timedelta(minutes=15)).strftime("%Y-%m-%dT%H:%M:%SZ")
    total = product["price"] * quantity
    summary = f"{product['name']} × {quantity} — {format_inr(total)}"

    db.execute(
        """
        INSERT INTO customer_pending_orders
            (id, user_id, session_id, product_id, quantity, stage, shipping_json, summary, expires_at)
        VALUES (?, ?, ?, ?, ?, 'review', ?, ?, ?)
        """,
        (draft_id, user["id"], session_id, product["id"], quantity, json.dumps(shipping), summary, expires),
    )
    db.commit()

    row = db.execute("SELECT * FROM customer_pending_orders WHERE id = ?", (draft_id,)).fetchone()
    return _format_pending_order_payload(db, row)  # type: ignore[return-value]


def _resolve_booking_target_product(
    db: sqlite3.Connection,
    *,
    message: str,
    history: list[dict[str, str]],
    page_info: dict[str, Any],
    matched_products: list[dict[str, Any]],
    user: sqlite3.Row | None,
) -> tuple[dict[str, Any] | None, list[dict[str, Any]]]:
    """Identify a single unambiguous product to book, or return candidate variants."""

    if matched_products:
        top = matched_products[0]
        if len(matched_products) == 1:
            return top, matched_products

        # Check whether user specified distinguishing chip/capacity/variant vs ambiguous family match
        lower = message.lower()
        name_tokens = [t for t in re.findall(r"[a-z0-9]{2,}", lower) if t not in STOPWORDS]
        if any(t in ("512", "512gb", "256", "256gb", "1tb", "2tb", "m4", "m5", "m3") or re.match(r"^\d+gp$", t) for t in name_tokens):
            return top, [top]

        # If user said "another one" / "book it", prefer currently viewed product or history-discussed or latest order item
        if any(p in lower for p in ("another one", "same one", "book it", "order it", "buy it")):
            return top, [top]

        # If top match shares exact family with #2 (e.g. MacBook Air 13 M5 512 vs MacBook Air 13 M4 256)
        second = matched_products[1]
        base1 = re.sub(r"\([^)]*\)", "", top["name"]).strip().lower()
        base2 = re.sub(r"\([^)]*\)", "", second["name"]).strip().lower()
        if base1 == base2:
            return None, matched_products[:3]
        return top, [top]

    # Product page fallback ("book this" / "order it")
    if page_info.get("page_type") == "product" and page_info.get("product"):
        prod = page_info["product"]
        row = db.execute("SELECT * FROM products WHERE id = ? AND archived = 0", (prod["id"],)).fetchone()
        if row:
            card = _product_card_dict(row)
            return card, [card]

    # Check recent assistant/user turns in chat history
    recent_text = " ".join(turn.get("content", "") for turn in history[-6:])
    if recent_text.strip():
        hist_hits = _search_relevant_products(db, recent_text, _retrieve_rag_context(recent_text)["product_scores"])
        if hist_hits:
            return hist_hits[0], [hist_hits[0]]

    # Check signed-in user's latest ordered product if they asked for "another one"
    if user is not None and any(p in message.lower() for p in ("another one", "same one", "repeat")):
        latest_item = db.execute(
            """
            SELECT p.*
            FROM order_items oi
            JOIN orders o ON o.id = oi.order_id
            JOIN products p ON p.id = oi.product_id
            WHERE o.user_id = ? AND p.archived = 0
            ORDER BY o.id DESC, oi.id DESC
            LIMIT 1
            """,
            (user["id"],),
        ).fetchone()
        if latest_item:
            card = _product_card_dict(latest_item)
            return card, [card]

    return None, []


def confirm_customer_chat_order(
    db: sqlite3.Connection,
    *,
    user: sqlite3.Row,
    payload: CustomerChatOrderConfirmRequest,
) -> dict[str, Any]:
    """
    Enforce two-step double confirmation before inserting any customer order row.
      Step 1 ('review') -> Step 2 ('final_confirm') -> Step 3 ('executed', places order).
    """

    row = db.execute(
        """
        SELECT * FROM customer_pending_orders
        WHERE id = ? AND user_id = ?
        """,
        (payload.action_id, user["id"]),
    ).fetchone()

    if row is None:
        raise HTTPException(status_code=404, detail="Order confirmation draft was not found for your account.")

    if row["stage"] in ("executed", "cancelled", "expired"):
        return {
            "executed": False,
            "succeeded": False,
            "stage": row["stage"],
            "reply": f"That order draft was already {row['stage']}.",
            "pending_order": None,
            "order_created": None,
        }

    if row["expires_at"] <= now_iso():
        db.execute("UPDATE customer_pending_orders SET stage = 'expired' WHERE id = ?", (row["id"],))
        db.commit()
        return {
            "executed": False,
            "succeeded": False,
            "stage": "expired",
            "reply": "That order confirmation draft expired after 15 minutes. Ask Rioto again to restart it.",
            "pending_order": None,
            "order_created": None,
        }

    if payload.decision == "cancel":
        db.execute("UPDATE customer_pending_orders SET stage = 'cancelled' WHERE id = ?", (row["id"],))
        db.commit()
        return {
            "executed": False,
            "succeeded": True,
            "stage": "cancelled",
            "reply": f"Cancelled your draft order for {row['summary']}. No order was placed.",
            "pending_order": None,
            "order_created": None,
        }

    # Merge updated quantity & delivery details if provided
    try:
        shipping = json.loads(row["shipping_json"] or "{}")
    except json.JSONDecodeError:
        shipping = {}

    for field in ("customer_name", "email", "phone", "address", "city", "postal_code", "country"):
        incoming = getattr(payload, field, None)
        if incoming is not None:
            shipping[field] = incoming.strip()

    qty = int(payload.quantity) if payload.quantity is not None else int(row["quantity"])

    prod_row = db.execute(
        "SELECT * FROM products WHERE id = ? AND archived = 0",
        (row["product_id"],),
    ).fetchone()
    if prod_row is None or prod_row["stock"] == "out-of-stock" or prod_row["stock_qty"] < qty:
        raise HTTPException(
            status_code=400,
            detail="That product is no longer available in the requested quantity.",
        )

    if prod_row["price_cents"] <= 0:
        raise HTTPException(
            status_code=400,
            detail="This product currently does not have a verified checkout price in India.",
        )

    try:
        validated_req = OrderCreateRequest(
            items=[{"product_id": row["product_id"], "quantity": qty}],
            customer_name=shipping.get("customer_name") or user["name"],
            email=shipping.get("email") or user["email"],
            phone=shipping.get("phone") or None,
            address=shipping.get("address") or "",
            city=shipping.get("city") or "",
            postal_code=shipping.get("postal_code") or "",
            country=shipping.get("country") or "India",
        )
    except ValidationError as exc:
        msg = "; ".join(err.get("msg", "Invalid delivery details.") for err in exc.errors())
        raise HTTPException(status_code=400, detail=msg) from exc

    total_inr = (prod_row["price_cents"] * qty) / 100
    summary = f"{prod_row['name']} × {qty} — {format_inr(total_inr)}"

    # Step 1 ('review') ALWAYS advances only to Step 2 ('final_confirm')—never skips double confirmation!
    if row["stage"] == "review":
        db.execute(
            """
            UPDATE customer_pending_orders
            SET stage = 'final_confirm', quantity = ?, shipping_json = ?, summary = ?
            WHERE id = ?
            """,
            (qty, json.dumps(shipping), summary, row["id"]),
        )
        db.commit()
        updated_row = db.execute("SELECT * FROM customer_pending_orders WHERE id = ?", (row["id"],)).fetchone()
        pending = _format_pending_order_payload(db, updated_row)
        return {
            "executed": False,
            "succeeded": True,
            "stage": "final_confirm",
            "reply": (
                f"Step 1 confirmed. Final confirmation (Step 2 of 2): place order for {summary} "
                f"delivering to {validated_req.address}, {validated_req.city} ({validated_req.postal_code})? "
                "Click Confirm & place order below or reply 'confirm'."
            ),
            "pending_order": pending,
            "order_created": None,
        }

    # Step 2 ('final_confirm') + 'confirm' executes the real atomic order write.
    if payload.decision != "confirm":
        raise HTTPException(status_code=400, detail="Use confirm to complete final order placement.")

    created_order = create_customer_order_record(db, user, validated_req)
    db.execute(
        "UPDATE customer_pending_orders SET stage = 'executed', quantity = ?, shipping_json = ?, summary = ? WHERE id = ?",
        (qty, json.dumps(shipping), summary, row["id"]),
    )
    db.commit()

    return {
        "executed": True,
        "succeeded": True,
        "stage": "executed",
        "reply": (
            f"Order TW-{created_order['id']:05d} placed and Accepted! "
            f"{prod_row['name']} × {qty} totaling {format_inr(created_order['total'])} "
            "is now visible on your Account order tracker."
        ),
        "pending_order": None,
        "order_created": created_order,
    }


# ---------------------------------------------------------------------------
# Prompt building & fallback salesperson responses
# ---------------------------------------------------------------------------

def _build_grounding_prompt(
    *,
    message: str,
    page_info: dict[str, Any],
    current_product_full: dict[str, Any] | None,
    matched_products: list[dict[str, Any]],
    comments_by_product: dict[str, list[dict[str, str]]],
    rag_passages: list[dict[str, Any]],
    cart_items: list[dict[str, Any]],
    user: sqlite3.Row | None,
    orders: list[dict[str, Any]],
    asks_about_orders: bool,
    asks_about_cart: bool,
) -> str:
    sections: list[str] = [f"Customer message: {message}"]
    sections.append(f"Current page: {page_info['page_label']} ({page_info['page_type']})")

    if current_product_full:
        p = current_product_full
        sections.append(
            "Current product being viewed (verified SQLite catalogue):\n"
            + json.dumps(
                {
                    "id": p["id"],
                    "name": p["name"],
                    "brand": p["brand"],
                    "category": p["category"],
                    "price_display": _format_catalog_price(p["price"], p.get("price_status", "verified")),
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
            compact_matches.append({
                "id": p["id"],
                "name": p["name"],
                "brand": p["brand"],
                "category": p["category"],
                "price_display": _format_catalog_price(p["price"], p.get("price_status", "verified")),
                "stock": p["stock"],
                "summary": p["summary"],
                "specs": p["specs"][:5],
                "editorial_insight": p.get("insight"),
                "customer_comments": comments_by_product.get(p["id"], []),
            })
        if compact_matches:
            sections.append(
                "Matching TechWorld products (verified SQLite catalogue):\n"
                + json.dumps(compact_matches, ensure_ascii=False)
            )

    if rag_passages:
        sections.append(
            "Retrieved TechWorld knowledge base / policy passages (via embedding RAG):\n"
            + json.dumps(rag_passages, ensure_ascii=False)
        )

    if cart_items and (asks_about_cart or page_info["page_type"] in ("cart", "checkout")):
        subtotal = sum(item["line_total"] for item in cart_items)
        sections.append(
            f"Customer cart (verified DB prices, subtotal {format_inr(subtotal)}):\n"
            + json.dumps(cart_items, ensure_ascii=False)
        )

    if user is not None:
        sections.append(f"Signed-in customer: {user['name']}")
        if asks_about_orders and orders:
            sections.append("Customer's own orders:\n" + json.dumps(orders, ensure_ascii=False))
        elif asks_about_orders:
            sections.append("Customer's own orders: No matching orders found on this account.")
    elif asks_about_orders:
        sections.append("Customer authentication: Guest (not signed in; cannot view personal orders).")

    matching_concepts = [desc for key, desc in COMPONENT_EXPLANATIONS.items() if _has_keyword(message.lower(), key)]
    if matching_concepts:
        sections.append("Hardware specification reference:\n" + "\n".join(matching_concepts))

    if _is_specific_product_query(message):
        sections.append(
            "Formatting reminder: Customer named a specific product/model. Present the matching "
            "product directly with INR price, stock, and concise specs (no fluff), and finish "
            "with ONE short question about what purpose they will use it for or whether to book/compare it."
        )

    return "\n\n".join(sections)


def _fallback_customer_reply(
    *,
    message: str,
    page_info: dict[str, Any],
    current_product_full: dict[str, Any] | None,
    matched_products: list[dict[str, Any]],
    comments_by_product: dict[str, list[dict[str, str]]],
    rag_passages: list[dict[str, Any]],
    cart_items: list[dict[str, Any]],
    user: sqlite3.Row | None,
    orders: list[dict[str, Any]],
    asks_about_orders: bool,
    asks_about_cart: bool,
    asks_about_comments: bool,
    asks_about_policy: bool,
) -> str:
    lower = message.lower()

    if asks_about_orders:
        if user is None:
            return (
                "You'll need to sign in to check your orders. Once signed in, ask me about "
                "your order status or visit your Account page."
            )
        if not orders:
            return (
                f"I checked your account ({user['name']}), and there are no orders yet. "
                "Tell me what product you want if you'd like to book one."
            )
        lines = []
        for order in orders[:3]:
            items_text = ", ".join(f"{i['name']} × {i['quantity']}" for i in order["items"])
            eta = f"Estimated arrival: {order['estimated_arrival']}." if order["estimated_arrival"] else "No arrival estimate set yet."
            lines.append(f"• {order['order_code']} — {order['status_label']} ({format_inr(order['total'])}) · {items_text}. {eta}")
        return "Here are your recent orders:\n" + "\n".join(lines)

    if asks_about_cart:
        if not cart_items:
            return "Your cart is currently empty. Name a device or budget and I can match verified TechWorld options."
        subtotal = sum(item["line_total"] for item in cart_items)
        lines = [f"• {item['name']} × {item['quantity']} — {format_inr(item['line_total'])} ({item['stock']})" for item in cart_items]
        return f"Your cart (subtotal {format_inr(subtotal)}):\n" + "\n".join(lines) + "\nWant help checking compatibility or placing an order?"

    if asks_about_policy and rag_passages:
        top_passages = "\n\n".join(p["text"] for p in rag_passages[:2])
        return f"{top_passages}\n\nWant help checking a product or your order status?"

    concept_notes = [note for key, note in COMPONENT_EXPLANATIONS.items() if _has_keyword(lower, key)]
    if _has_keyword(lower, "memory") and COMPONENT_EXPLANATIONS["ram"] not in concept_notes:
        concept_notes.append(COMPONENT_EXPLANATIONS["ram"])
    if _has_keyword(lower, "processor") and COMPONENT_EXPLANATIONS["cpu"] not in concept_notes:
        concept_notes.append(COMPONENT_EXPLANATIONS["cpu"])

    if current_product_full and not matched_products:
        p = current_product_full
        comments = comments_by_product.get(p["id"], [])
        if asks_about_comments:
            if not comments:
                return f"No customer notes yet for {p['name']}. Verified specs list " + ", ".join(f"{s['label']}: {s['value']}" for s in p["specs"][:4]) + "."
            quotes = "\n".join(f"• {c['author']}: “{c['body']}”" for c in comments[:4])
            return f"Customer notes for {p['name']} (user opinions, separate from official specs):\n" + quotes

        specs_text = ", ".join(f"{s['label']}: {s['value']}" for s in p["specs"][:4])
        price_text = _format_catalog_price(p["price"], p.get("price_status", "verified"))
        return (
            f"{p['name']} by {p['brand']} — {price_text} ({p['stock']}). Key specs: {specs_text}. "
            "What will you mainly use it for, and would you like me to book an order for you?"
        )

    if matched_products:
        if asks_about_comments:
            top = matched_products[0]
            comments = comments_by_product.get(top["id"], [])
            if comments:
                quotes = "\n".join(f"• {c['author']}: “{c['body']}”" for c in comments[:4])
                return f"Customer feedback for {top['name']} (user opinions):\n" + quotes
            return f"No customer feedback recorded yet for {top['name']}."

        lines = []
        for p in matched_products[:3]:
            key_specs = "; ".join(f"{s['label']}: {s['value']}" for s in p["specs"][:3])
            price_text = _format_catalog_price(p["price"], p.get("price_status", "verified"))
            lines.append(f"• {p['name']} — {price_text} ({p['stock']}).\n  Specs: {key_specs}.")
        prefix = (" ".join(concept_notes[:2]) + "\n\n") if concept_notes else ""
        closing = (
            "What purpose will you use it for, and would you like to confirm or book one of these?"
            if _is_specific_product_query(message)
            else "Would you like to compare any of these or book one?"
        )
        return prefix + "\n\n".join(lines) + f"\n\n{closing}"

    if rag_passages:
        return rag_passages[0]["text"] + "\n\nCan I help you pick or book a specific product?"

    if concept_notes:
        return " ".join(concept_notes[:2]) + "\n\nTell me your use case or INR budget and I'll match exact options."

    return "Hi, I'm Rioto from TechWorld. Tell me which device, model, or budget in INR you're looking for."


# ---------------------------------------------------------------------------
# Public chat handler
# ---------------------------------------------------------------------------

def handle_customer_chat(
    db: sqlite3.Connection,
    *,
    message: str,
    history: list[dict[str, str]],
    session_id: str,
    context: CustomerChatContext | None,
    user: sqlite3.Row | None,
) -> dict[str, Any]:
    """Process a storefront customer chat request with hybrid RAG + double-confirm ordering."""

    if _is_clearly_off_topic(message, context):
        return {
            "reply": OFF_TOPIC_REPLY,
            "session_id": session_id,
            "mode": "policy-guard",
            "recommended_products": [],
        }

    lower = message.lower().strip()
    clean_norm = lower.rstrip(".!")

    # 1. Handle active conversational confirm/cancel when a two-step order draft is active for this user+session.
    if user is not None and session_id:
        active_draft = db.execute(
            """
            SELECT * FROM customer_pending_orders
            WHERE user_id = ? AND session_id = ? AND stage IN ('review', 'final_confirm') AND expires_at > ?
            ORDER BY created_at DESC LIMIT 1
            """,
            (user["id"], session_id, now_iso()),
        ).fetchone()
        if active_draft is not None:
            if clean_norm in CONFIRM_WORDS:
                outcome = confirm_customer_chat_order(
                    db,
                    user=user,
                    payload=CustomerChatOrderConfirmRequest(
                        action_id=active_draft["id"],
                        decision="confirm",
                    ),
                )
                pending = outcome.get("pending_order")
                cards = [pending["product"]] if pending and pending.get("product") else []
                return {
                    "reply": outcome["reply"],
                    "session_id": session_id,
                    "mode": "order-double-confirm",
                    "recommended_products": cards,
                    "pending_order": pending,
                    "order_created": outcome.get("order_created"),
                }
            if clean_norm in CANCEL_WORDS:
                outcome = confirm_customer_chat_order(
                    db,
                    user=user,
                    payload=CustomerChatOrderConfirmRequest(
                        action_id=active_draft["id"],
                        decision="cancel",
                    ),
                )
                return {
                    "reply": outcome["reply"],
                    "session_id": session_id,
                    "mode": "order-double-confirm",
                    "recommended_products": [],
                    "pending_order": None,
                    "order_created": None,
                }

    page_info = _describe_page(
        db,
        context.path if context else "/",
        context.product_slug if context else None,
    )

    matched_brand_early = next((b for b in KNOWN_BRANDS if _has_keyword(lower, b)), "")
    asks_about_orders = bool(
        re.search(r"\b(my order|orders|tracking|track|delivery|arrival|shipped|status)\b|tw-\d+", lower)
    )
    asks_about_cart = bool(
        re.search(r"\b(cart|bag|basket|checkout|subtotal|my items)\b", lower)
    ) or page_info["page_type"] in ("cart", "checkout")
    asks_about_comments = bool(
        re.search(r"\b(comment|comments|review|reviews|opinion|feedback|notes)\b", lower)
    )
    asks_about_policy = bool(
        re.search(r"\b(policy|policies|return|refund|warranty|support hours|shipping fee|faq|contact)\b", lower)
    )
    wants_to_book = _is_booking_intent(message)

    # 2. Only clarify use case first when customer gave a broad category without naming a model or already seeing it.
    if not wants_to_book:
        clarify = _build_usecase_clarification(
            message=message,
            history=history,
            page_info=page_info,
            asks_about_orders=asks_about_orders,
            asks_about_cart=asks_about_cart,
            asks_about_comments=asks_about_comments,
            asks_about_policy=asks_about_policy,
            matched_brand=matched_brand_early,
        )
        if clarify:
            return {
                "reply": clarify,
                "session_id": session_id,
                "mode": "clarify-first",
                "recommended_products": [],
            }

    # 3. Build conversation-aware search query (hybrid SQLite + Gemini embedding RAG).
    search_query = message
    if re.search(r"\b(general|everyday|daily|basic|regular|normal|casual|office|work)\b", lower):
        search_query = f"{search_query} wireless ergonomic bluetooth quiet office travel productivity"
    elif re.search(r"\b(gaming|gamer|esports|fps|valorant|cs2)\b", lower):
        search_query = f"{search_query} gaming esports optical rtx"

    # Carry forward active product/category/model context across follow-up turns seamlessly.
    if history and not _is_specific_product_query(message) and not any(_has_keyword(lower, c) for c in CATEGORY_HINTS):
        recent_context_bits = [
            turn.get("content", "")
            for turn in history[-4:]
            if turn.get("content")
        ]
        if recent_context_bits:
            combined_prev = " ".join(recent_context_bits[-2:])
            # Avoid injecting prior clarifying question boilerplates
            prev_user = " ".join(
                turn.get("content", "") for turn in history[-4:] if turn.get("role") == "user"
            )
            if prev_user:
                search_query = f"{prev_user} {search_query}"
            else:
                for brand in KNOWN_BRANDS:
                    if _has_keyword(combined_prev.lower(), brand):
                        search_query = f"{brand} {search_query}"
                        break

    current_product_full: dict[str, Any] | None = None
    if page_info["page_type"] == "product":
        row = db.execute("SELECT * FROM products WHERE id = ? AND archived = 0", (page_info["product"]["id"],)).fetchone()
        if row:
            current_product_full = _product_card_dict(row)
            current_product_full["description"] = row["description"]

    # Retrieve semantic RAG passages + product scores cleanly (skip RAG cost on trivial personal order-only lookups)
    rag_data = {"product_scores": {}, "passages": []}
    if not asks_about_orders or asks_about_policy or wants_to_book or _is_specific_product_query(message):
        rag_data = _retrieve_rag_context(search_query)

    asks_similar = any(w in lower for w in ("compare", "similar", "alternative", "alternatives", "instead"))
    if current_product_full and asks_similar:
        matched_products = _search_similar_products(db, current_product_full)
    elif current_product_full and not wants_to_book and _is_current_product_followup(message, current_product_full):
        matched_products = []
    else:
        matched_products = _search_relevant_products(db, search_query, rag_data["product_scores"])

    # 4. Booking / Order Staging flow ("add order, by double confirming it with a user")
    if wants_to_book:
        target_product, candidate_list = _resolve_booking_target_product(
            db,
            message=message,
            history=history,
            page_info=page_info,
            matched_products=matched_products,
            user=user,
        )

        if user is None:
            cards = candidate_list[:3] or ([current_product_full] if current_product_full else [])
            if target_product:
                price_label = _format_catalog_price(target_product["price"], target_product.get("price_status", "verified"))
                return {
                    "reply": (
                        f"{target_product['name']} is {price_label} ({target_product['stock']}). "
                        "Please sign in to your account first so I can start our two-step confirmation and place this order. "
                        "What will you mainly use it for?"
                    ),
                    "session_id": session_id,
                    "mode": "auth-required-order",
                    "recommended_products": cards,
                }
            return {
                "reply": "Please sign in first and tell me the exact TechWorld product you want to book.",
                "session_id": session_id,
                "mode": "auth-required-order",
                "recommended_products": cards,
            }

        if target_product is None:
            if candidate_list:
                lines = [
                    f"• {c['name']} — {_format_catalog_price(c['price'], c.get('price_status', 'verified'))} ({c['stock']})"
                    for c in candidate_list
                ]
                return {
                    "reply": (
                        "I found multiple matching variants:\n\n"
                        + "\n".join(lines)
                        + "\n\nWhich exact configuration would you like to book, and what purpose will you use it for?"
                    ),
                    "session_id": session_id,
                    "mode": "clarify-variant",
                    "recommended_products": candidate_list[:3],
                }
            return {
                "reply": "Tell me the exact product name or model you want to book so I can check stock and start order confirmation.",
                "session_id": session_id,
                "mode": "product-not-found",
                "recommended_products": [],
            }

        qty = _extract_quantity(message)
        if target_product["stock"] == "out-of-stock" or target_product.get("stock_qty", 0) < qty:
            return {
                "reply": (
                    f"{target_product['name']} is currently unavailable in stock ({target_product.get('stock_qty', 0)} units left). "
                    "Would you like me to suggest a similar in-stock alternative?"
                ),
                "session_id": session_id,
                "mode": "out-of-stock-guard",
                "recommended_products": [target_product],
            }

        if target_product["price"] <= 0:
            return {
                "reply": (
                    f"{target_product['name']} does not currently have a verified checkout price in India. "
                    "Want to see an in-stock alternative with verified INR pricing?"
                ),
                "session_id": session_id,
                "mode": "price-unavailable-guard",
                "recommended_products": [target_product],
            }

        pending_order = _stage_customer_pending_order(
            db,
            user=user,
            session_id=session_id,
            product=target_product,
            quantity=qty,
        )
        specs_short = "; ".join(f"{s['label']}: {s['value']}" for s in target_product.get("specs", [])[:3])
        price_label = _format_catalog_price(target_product["price"], target_product.get("price_status", "verified"))
        addr_note = (
            f"Shipping to {pending_order['shipping']['address']}, {pending_order['shipping']['city']}."
            if pending_order["shipping_complete"]
            else "Enter your delivery address below to continue."
        )
        return {
            "reply": (
                f"{target_product['name']} — {price_label} ({target_product['stock']})"
                + (f" ({specs_short})." if specs_short else ".")
                + f"\n\nStep 1 of 2: Review the order summary below ({addr_note}). "
                "Click Confirm details & continue, and let me know what purpose you'll use it for so I can confirm it fits cleanly."
            ),
            "session_id": session_id,
            "mode": "order-double-confirm",
            "recommended_products": [target_product],
            "pending_order": pending_order,
        }

    # 5. Standard grounded conversation / RAG / specs / order inquiry turn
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
    orders = _fetch_customer_orders(db, user["id"], message) if (user is not None and asks_about_orders) else []

    prompt = _build_grounding_prompt(
        message=message,
        page_info=page_info,
        current_product_full=current_product_full,
        matched_products=matched_products,
        comments_by_product=comments_by_product,
        rag_passages=rag_data["passages"],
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
        temperature=0.3,
    )

    if ai_result.ok and ai_result.text:
        reply_text = ai_result.text
        mode = "gemini-rag" if (rag_data["product_scores"] or rag_data["passages"]) else "gemini"
    else:
        reply_text = _fallback_customer_reply(
            message=message,
            page_info=page_info,
            current_product_full=current_product_full,
            matched_products=matched_products,
            comments_by_product=comments_by_product,
            rag_passages=rag_data["passages"],
            cart_items=cart_items,
            user=user,
            orders=orders,
            asks_about_orders=asks_about_orders,
            asks_about_cart=asks_about_cart,
            asks_about_comments=asks_about_comments,
            asks_about_policy=asks_about_policy,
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

    # When customer specifically asked for a product and matches exist, ensure at least top card renders cleanly.
    if not named_cards and matched_products and _is_specific_product_query(message):
        top = matched_products[0]
        if not current_product_full or top["id"] != current_product_full["id"]:
            named_cards = [{
                "id": top["id"],
                "slug": top["slug"],
                "name": top["name"],
                "brand": top["brand"],
                "price": top["price"],
                "price_status": top.get("price_status", "verified"),
                "stock": top["stock"],
                "image": top.get("image", "/placeholder.svg"),
            }]

    return {
        "reply": reply_text,
        "session_id": session_id,
        "mode": mode,
        "recommended_products": named_cards,
    }
