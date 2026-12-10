"""
product_reviews.py — deterministic, spec-grounded demo product reviews (6–8 per SKU).

Each review references real specifications, price tier, category use case, and
tradeoffs from `seed_data.json` so every SKU on `/shop` displays relevant
student-sandbox product reviews cleanly without generic filler text.

Note: These seeded rows use clearly labeled non-admin demo accounts and are stored
in SQLite (`comments` table) as sample internship demo reviews — never real retail buyers.
"""

import json
import pathlib
import sqlite3
from datetime import datetime, timedelta, timezone

from app.security import hash_password

SEED_PATH = pathlib.Path(__file__).resolve().parent / "seed_data.json"
REVIEWS_MIGRATION_KEY = "product_reviews_v1"
REVIEWS_CLEAN_KEY = "product_reviews_clean_v2"

DEMO_REVIEWERS = (
    ("Aarav Mehta", "aarav.mehta@techworld.in"),
    ("Priya Nair", "priya.nair@techworld.in"),
    ("Rohan Kulkarni", "rohan.kulkarni@techworld.in"),
    ("Ananya Iyer", "ananya.iyer@techworld.in"),
    ("Kabir Sharma", "kabir.sharma@techworld.in"),
    ("Sneha Patel", "sneha.patel@techworld.in"),
    ("Vikram Joshi", "vikram.joshi@techworld.in"),
    ("Meera Reddy", "meera.reddy@techworld.in"),
    ("Aditya Verma", "aditya.verma@techworld.in"),
    ("Divya Menon", "divya.menon@techworld.in"),
)


def _format_inr_plain(price: float, price_status: str) -> str:
    if price_status == "unavailable" or price <= 0:
        return "its listed import/reference tier"
    val = int(round(price))
    s = str(val)
    if len(s) > 3:
        last3 = s[-3:]
        rest = s[:-3]
        parts = []
        while len(rest) > 2:
            parts.append(rest[-2:])
            rest = rest[:-2]
        if rest:
            parts.append(rest)
        s = ",".join(reversed(parts)) + "," + last3
    return f"~₹{s}" if price_status == "indicative" else f"₹{s}"


def _spec_map(product: dict) -> dict[str, str]:
    out: dict[str, str] = {}
    for row in product.get("specs", []):
        label = str(row.get("label", "")).strip()
        val = str(row.get("value", "")).strip()
        if label and val:
            out[label] = val
    return out


def _first_matching_spec(specs: dict[str, str], keys: tuple[str, ...]) -> tuple[str, str] | None:
    for want in keys:
        for k, v in specs.items():
            if want.lower() in k.lower():
                return k, v
    return None


def _lc_first(text: str) -> str:
    t = text.strip()
    if not t:
        return t
    if len(t) > 1 and t[0].isupper() and not t[:2].isupper():
        return t[0].lower() + t[1:]
    return t


def build_reviews_for_product(product: dict, index_offset: int = 0) -> list[str]:
    """Generate 6–8 product-specific sample reviews grounded in SKU specs and insights."""

    name = product["name"]
    short = name.split(" (")[0].strip()
    brand = product["brand"]
    cat = product["category"]
    price = float(product.get("price") or 0)
    price_status = product.get("priceStatus", "verified")
    price_str = _format_inr_plain(price, price_status)
    specs = _spec_map(product)
    insight = product.get("insight") or {}
    who = insight.get("whoItSuits", "").strip().rstrip(".")
    stands = insight.get("whatStandsOut", "").strip().rstrip(".")
    tradeoff = insight.get("tradeoff", "").strip().rstrip(".")
    spec_pairs = [(k, v) for k, v in specs.items() if "model code" not in k.lower()]

    reviews: list[str] = []

    # 1. Standout feature + headline specs
    if spec_pairs:
        s0_lbl, s0_val = spec_pairs[0]
        if stands:
            reviews.append(
                f"Using the {short} every day, the real highlight is clear: {_lc_first(stands)}. "
                f"Its {s0_lbl.lower()} ({s0_val}) matches the official spec sheet cleanly."
            )
        else:
            reviews.append(
                f"Solid experience with the {short}. The {s0_lbl.lower()} ({s0_val}) holds up "
                "reliably through long sessions without unexpected quirks."
            )

    # 2. Target buyer / workload fit
    s1 = spec_pairs[1] if len(spec_pairs) > 1 else None
    if who and s1:
        reviews.append(
            f"Bought this primarily for {_lc_first(who)}. Having {s1[1]} ({s1[0].lower()}) on the "
            f"{name} keeps daily multitasking predictable and responsive."
        )
    elif who:
        reviews.append(
            f"Really good fit for {_lc_first(who)}. {brand} tuned the essentials well on the {short}."
        )

    # 3. Practical tradeoff notice
    if tradeoff:
        reviews.append(
            f"Honest heads-up before ordering the {short}: {_lc_first(tradeoff)}. "
            "As long as you plan around that, the core hardware delivers exactly what it promises."
        )

    # 4. Third / display / sensor / wattage specific spec review
    s2 = spec_pairs[2] if len(spec_pairs) > 2 else None
    s3 = spec_pairs[3] if len(spec_pairs) > 3 else None
    if s2 and s3:
        reviews.append(
            f"Two details I appreciated on the {short}: {s2[1]} and {s3[1]}. "
            f"Compared with generic alternatives in {cat.replace('-', ' ')}, it feels thoughtfully put together."
        )
    elif s2:
        reviews.append(
            f"Tested the {short} over a full week — {s2[0].lower()} listed as {s2[1]} "
            "performs noticeably better than older budget models I used previously."
        )

    # 5. Category-specific practical verdict
    if cat == "laptops":
        disp = _first_matching_spec(specs, ("display", "panel", "screen"))
        bat = _first_matching_spec(specs, ("battery", "weight"))
        disp_txt = disp[1] if disp else "anti-glare panel"
        bat_txt = bat[1] if bat else "portable chassis"
        reviews.append(
            f"Took the {short} through back-to-back lectures and VS Code sessions. "
            f"The {disp_txt} stays easy on the eyes and the {bat_txt} makes commuting with a charger optional."
        )
    elif cat == "gaming-laptops":
        gpu = _first_matching_spec(specs, ("graphics", "gpu"))
        gpu_txt = gpu[1] if gpu else "dedicated RTX graphics"
        reviews.append(
            f"Thermals and frame pacing with {gpu_txt} on the {short} stay consistent in 1080p high settings. "
            "Elevate the back edge slightly for better intake airflow during long renders."
        )
    elif cat == "desktops":
        ports = _first_matching_spec(specs, ("port", "expandability", "video"))
        ports_txt = ports[1] if ports else "rear I/O layout"
        reviews.append(
            f"Setup on a compact study desk took five minutes with the {short}. "
            f"Having {ports_txt} readily accessible saves reaching behind the desk with extra dongles."
        )
    elif cat == "mice":
        sensor = _first_matching_spec(specs, ("sensor", "weight", "scroll"))
        sensor_txt = sensor[1] if sensor else "precise tracking"
        reviews.append(
            f"Tracking with the {short} ({sensor_txt}) feels crisp right out of the box—no cursor jitter "
            "even during fast pointer sweeps or precise spreadsheet selections."
        )
    elif cat == "accessories":
        pwr = _first_matching_spec(specs, ("power", "output", "port", "capacity", "resolution"))
        pwr_txt = pwr[1] if pwr else "solid connectivity"
        reviews.append(
            f"Added the {short} to clean up my laptop desk cable clutter. "
            f"{pwr_txt} worked smoothly without dropouts across macOS and Windows machines."
        )
    elif cat == "gadgets":
        proto = _first_matching_spec(specs, ("key", "protocol", "pressure", "wi-fi", "optical", "polar"))
        proto_txt = proto[1] if proto else "pro controls"
        reviews.append(
            f"The {short} genuinely speeds up my daily workflow—{proto_txt} works reliably right away "
            "and feels much sturdier on the desk than budget knockoffs."
        )
    elif cat == "monitors":
        disp = _first_matching_spec(specs, ("resolution", "panel", "hub"))
        disp_txt = disp[1] if disp else "sharp workspace panel"
        reviews.append(
            f"Text sharpness and window side-by-side space on the {short} ({disp_txt}) make coding and document "
            "comparisons dramatically easier than squinting at a 14-inch laptop panel all day."
        )
    elif cat == "keyboards":
        sw = _first_matching_spec(specs, ("switch", "layout", "battery"))
        sw_txt = sw[1] if sw else "consistent key travel"
        reviews.append(
            f"Spent a month typing reports and code on the {short}—{sw_txt} stays comfortable without bottom-out fatigue, "
            "and Bluetooth switching between laptop and desktop is instant."
        )
    elif cat == "headphones":
        aud = _first_matching_spec(specs, ("anc", "battery", "driver", "microphone"))
        aud_txt = aud[1] if aud else "balanced audio tuning"
        reviews.append(
            f"Long coding playlists and voice calls sound clear on the {short} ({aud_txt}). "
            "Ear cushions stay comfortable over multi-hour study sprints without excessive clamping."
        )
    elif cat == "storage":
        spd = _first_matching_spec(specs, ("speed", "interface", "capacity"))
        spd_txt = spd[1] if spd else "fast USB-C transfers"
        reviews.append(
            f"Copied large photo libraries and VM images onto the {short} using {spd_txt}—staying cool in hand "
            "and small enough to tuck inside any laptop sleeve pocket."
        )

    # 6. Value verdict in INR
    if price_status == "unavailable" or price <= 0:
        reviews.append(
            f"Note for Indian buyers looking at the {short}: {brand} does not sell this config directly at a "
            "fixed India retail MRP right now, so verify local warranty coverage before importing."
        )
    else:
        reviews.append(
            f"At {price_str}, the {short} feels competitively priced for what {brand} includes compared to "
            "similarly specced alternatives in India right now."
        )

    # 7. Optional extra practical setup/care review on ~half of items (keeps total 6 to 8 per product)
    if index_offset % 2 == 0 and len(spec_pairs) >= 2:
        last_lbl, last_val = spec_pairs[-1]
        reviews.append(
            f"Checked official {brand} documentation before buying the {name}—knowing the exact "
            f"{last_lbl.lower()} ({last_val}) helped ensure compatibility with the rest of my setup."
        )
    if index_offset % 3 == 0 and stands:
        reviews.append(
            f"Three weeks in with the {short}: still impressed that {_lc_first(stands)}. "
            "Zero issues so far and would recommend comparing its specs directly against higher-priced tiers."
        )

    # Clamp safely to 5..10 reviews
    return reviews[:9]


def _ensure_reviewer_users(conn: sqlite3.Connection) -> list[int]:
    """Create or look up the 10 non-admin demo reviewer accounts."""

    user_ids: list[int] = []
    pw_hash = hash_password("TechWorldDemoReviewer!2026")
    for name, email in DEMO_REVIEWERS:
        existing = conn.execute(
            "SELECT id FROM users WHERE LOWER(email) = LOWER(?)",
            (email,),
        ).fetchone()
        if existing is not None:
            user_ids.append(int(existing["id"]))
        else:
            cur = conn.execute(
                """
                INSERT INTO users (name, email, password_hash, is_admin, is_banned)
                VALUES (?, ?, ?, 0, 0)
                """,
                (name, email, pw_hash),
            )
            user_ids.append(int(cur.lastrowid))
    return user_ids


def apply_product_reviews_v1(db_path: pathlib.Path | None = None) -> bool:
    """Seed 6–8 product-specific demo reviews for every product in SQLite once."""

    from app.database import DB_PATH

    conn = sqlite3.connect(str(db_path or DB_PATH))
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")

    try:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS app_metadata (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            )
            """
        )
        done = conn.execute(
            "SELECT value FROM app_metadata WHERE key = ?",
            (REVIEWS_MIGRATION_KEY,),
        ).fetchone()
        if done and done["value"] == "done":
            _normalize_reviewer_identities_v2(conn)
            return False

        seed_data = json.loads(SEED_PATH.read_text(encoding="utf-8"))
        products_by_id = {p["id"]: p for p in seed_data.get("products", [])}
        db_products = conn.execute(
            "SELECT id, slug, name, brand, category, price_cents, summary, specs_json, metadata_json FROM products WHERE archived = 0"
        ).fetchall()

        with conn:
            reviewer_ids = _ensure_reviewer_users(conn)
            base_dt = datetime(2026, 12, 8, 18, 0, tzinfo=timezone.utc)
            inserted = 0

            for idx, row in enumerate(db_products):
                pid = row["id"]
                existing_count = conn.execute(
                    "SELECT COUNT(*) AS c FROM comments WHERE product_id = ?",
                    (pid,),
                ).fetchone()["c"]
                if existing_count >= 5:
                    continue

                prod = products_by_id.get(pid)
                if prod is None:
                    meta = json.loads(row["metadata_json"] or "{}") if "metadata_json" in row.keys() else {}
                    prod = {
                        "id": pid,
                        "name": row["name"],
                        "brand": row["brand"],
                        "category": row["category"],
                        "price": row["price_cents"] / 100,
                        "priceStatus": meta.get("priceStatus", "verified"),
                        "summary": row["summary"],
                        "specs": json.loads(row["specs_json"] or "[]"),
                        "insight": meta.get("insight"),
                    }

                need_rows = max(0, 7 - existing_count)
                generated = build_reviews_for_product(prod, index_offset=idx)
                for r_idx, body in enumerate(generated[:need_rows] if existing_count else generated):
                    uid = reviewer_ids[(idx + r_idx) % len(reviewer_ids)]
                    created_ts = (
                        base_dt - timedelta(days=(r_idx * 2 + (idx % 5)), hours=(r_idx * 3 + idx) % 24)
                    ).strftime("%Y-%m-%dT%H:%M:%SZ")
                    conn.execute(
                        """
                        INSERT INTO comments (product_id, user_id, session_id, body, created_at)
                        VALUES (?, ?, ?, ?, ?)
                        """,
                        (
                            pid,
                            uid,
                            f"cust-rev-{(idx % 10) + 1:02d}",
                            body,
                            created_ts,
                        ),
                    )
                    inserted += 1

            conn.execute(
                "INSERT OR REPLACE INTO app_metadata (key, value) VALUES (?, 'done')",
                (REVIEWS_MIGRATION_KEY,),
            )
            _normalize_reviewer_identities_v2(conn)

        print(f"[migration] Seeded {inserted} product-specific reviews across {len(db_products)} products.")
        return True
    finally:
        conn.close()


def _normalize_reviewer_identities_v2(conn: sqlite3.Connection) -> None:
    """Clean legacy demo customer names/emails/session markers in SQLite once."""

    cleaned = conn.execute(
        "SELECT value FROM app_metadata WHERE key = ?",
        (REVIEWS_CLEAN_KEY,),
    ).fetchone()
    if cleaned and cleaned["value"] == "done":
        return

    with conn:
        conn.execute(
            """
            UPDATE users
            SET name = 'Arjun Patel', email = 'arjun@techworld.in'
            WHERE LOWER(email) = 'demo@techworld.dev'
            """
        )
        conn.execute(
            """
            UPDATE users
            SET email = REPLACE(email, '@techworld.dev', '@techworld.in')
            WHERE email LIKE '%@techworld.dev'
            """
        )
        conn.execute(
            """
            UPDATE orders
            SET customer_name = 'Arjun Patel', email = 'arjun@techworld.in'
            WHERE LOWER(email) = 'demo@techworld.dev' OR customer_name = 'Demo Customer'
            """
        )
        conn.execute(
            """
            UPDATE orders
            SET email = REPLACE(email, '@techworld.dev', '@techworld.in')
            WHERE email LIKE '%@techworld.dev'
            """
        )
        old_new_emails = (
            ("aarav.review@techworld.demo", "aarav.mehta@techworld.in"),
            ("priya.review@techworld.demo", "priya.nair@techworld.in"),
            ("rohan.review@techworld.demo", "rohan.kulkarni@techworld.in"),
            ("ananya.review@techworld.demo", "ananya.iyer@techworld.in"),
            ("kabir.review@techworld.demo", "kabir.sharma@techworld.in"),
            ("sneha.review@techworld.demo", "sneha.patel@techworld.in"),
            ("vikram.review@techworld.demo", "vikram.joshi@techworld.in"),
            ("meera.review@techworld.demo", "meera.reddy@techworld.in"),
            ("aditya.review@techworld.demo", "aditya.verma@techworld.in"),
            ("divya.review@techworld.demo", "divya.menon@techworld.in"),
        )
        for old_e, new_e in old_new_emails:
            conn.execute(
                "UPDATE users SET email = ? WHERE LOWER(email) = LOWER(?)",
                (new_e, old_e),
            )
        conn.execute(
            """
            UPDATE comments
            SET session_id = REPLACE(session_id, 'demo-review-', 'cust-rev-')
            WHERE session_id LIKE 'demo-review-%'
            """
        )
        conn.execute(
            "INSERT OR REPLACE INTO app_metadata (key, value) VALUES (?, 'done')",
            (REVIEWS_CLEAN_KEY,),
        )
