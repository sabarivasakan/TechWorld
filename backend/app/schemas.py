"""
schemas.py — the shapes of data going in and out of the API.

Pydantic models give us automatic validation. If the browser sends a bad
email address or a negative quantity, FastAPI returns a helpful 422 response
before our route code even runs.

`Field(...)` adds rules and documentation. `field_validator` lets us clean up
values (for example, trimming spaces from a name).
"""

import re
from datetime import date

from pydantic import BaseModel, Field, field_validator

EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]{2,}$")
DATE_PATTERN = re.compile(r"^\d{4}-\d{2}-\d{2}$")

ORDER_STATUSES = ("accepted", "shipped", "out-for-delivery", "delivered")
STOCK_STATES = ("in-stock", "low-stock", "out-of-stock")
PRODUCT_CATEGORIES = (
    "laptops",
    "gaming-laptops",
    "desktops",
    "monitors",
    "keyboards",
    "mice",
    "headphones",
    "storage",
    "accessories",
    "gadgets",
)


def _clean_email(value: str) -> str:
    """Trim spaces and make every email lowercase."""

    email = value.strip().lower()
    if not EMAIL_PATTERN.match(email):
        raise ValueError("Enter a valid email address, for example name@example.com.")
    return email


def _clean_required_text(value: str, field_name: str, minimum: int = 2) -> str:
    """Trim a required text field and check its length."""

    text = value.strip()
    if len(text) < minimum:
        raise ValueError(f"Please enter your {field_name} (at least {minimum} characters).")
    return text


def _clean_image_url(value: str | None) -> str | None:
    """Allow safe local asset paths (/products/..., /api/media/...) or http(s) URLs."""

    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    if cleaned.startswith(("/products/", "/media/", "/api/media/", "/placeholder.svg")):
        if ".." in cleaned or "\\" in cleaned:
            raise ValueError("Invalid local image path.")
        return cleaned
    if re.match(r"^https?://[^\s]+$", cleaned, re.IGNORECASE):
        return cleaned
    raise ValueError("Image URL must start with https://, http://, /products/, or /api/media/.")


def _clean_http_url(value: str | None) -> str | None:
    """Allow optional public http(s) reference URLs cleanly."""

    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    if re.match(r"^https?://[^\s]+$", cleaned, re.IGNORECASE):
        return cleaned
    raise ValueError("Source URL must start with https:// or http://.")


PRICE_STATUSES = ("verified", "indicative", "unavailable")


class ProductSpecItem(BaseModel):
    label: str = Field(min_length=1, max_length=64)
    value: str = Field(min_length=1, max_length=280)

    @field_validator("label", "value")
    @classmethod
    def validate_pair(cls, value: str, info) -> str:
        return _clean_required_text(value, info.field_name, minimum=1)


# ---------------------------------------------------------------------------
# Authentication
# ---------------------------------------------------------------------------

class RegisterRequest(BaseModel):
    name: str = Field(max_length=80, examples=["Avery Johnson"])
    email: str = Field(max_length=254, examples=["avery@example.com"])
    password: str = Field(max_length=128, examples=["correct-horse-battery"])

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        return _clean_required_text(value, "name")

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        return _clean_email(value)

    @field_validator("password")
    @classmethod
    def validate_password(cls, value: str) -> str:
        if len(value) < 8:
            raise ValueError("Password must be at least 8 characters long.")
        return value


class LoginRequest(BaseModel):
    email: str = Field(max_length=254, examples=["avery@example.com"])
    password: str = Field(max_length=128, examples=["correct-horse-battery"])

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        return _clean_email(value)


class UserResponse(BaseModel):
    id: int
    name: str
    email: str
    is_admin: bool
    created_at: str


class AuthResponse(BaseModel):
    token: str
    user: UserResponse


# ---------------------------------------------------------------------------
# Orders
# ---------------------------------------------------------------------------

class OrderItemCreate(BaseModel):
    product_id: str = Field(min_length=1, max_length=40)
    quantity: int = Field(ge=1, le=99)


class OrderCreateRequest(BaseModel):
    items: list[OrderItemCreate] = Field(min_length=1)
    customer_name: str = Field(max_length=120)
    email: str = Field(max_length=254)
    phone: str | None = Field(default=None, max_length=40)
    address: str = Field(max_length=200)
    city: str = Field(max_length=100)
    postal_code: str = Field(max_length=30)
    country: str = Field(max_length=100)

    @field_validator("customer_name")
    @classmethod
    def validate_customer_name(cls, value: str) -> str:
        return _clean_required_text(value, "full name")

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        return _clean_email(value)

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, value: str | None) -> str | None:
        if value is None:
            return None
        phone = value.strip()
        return phone or None

    @field_validator("address")
    @classmethod
    def validate_address(cls, value: str) -> str:
        return _clean_required_text(value, "street address", minimum=5)

    @field_validator("city", "country")
    @classmethod
    def validate_city_country(cls, value: str, info) -> str:
        return _clean_required_text(value, info.field_name.replace("_", " "))

    @field_validator("postal_code")
    @classmethod
    def validate_postal_code(cls, value: str) -> str:
        return _clean_required_text(value, "postal code", minimum=3)


class OrderItemResponse(BaseModel):
    product_id: str
    product_name: str
    unit_price: float
    quantity: int
    line_total: float


class OrderResponse(BaseModel):
    id: int
    status: str
    subtotal: float
    shipping: float
    total: float
    customer_name: str
    email: str
    phone: str | None
    address: str
    city: str
    postal_code: str
    country: str
    created_at: str
    accepted_at: str | None = None
    shipped_at: str | None = None
    out_for_delivery_at: str | None = None
    delivered_at: str | None = None
    estimated_arrival: str | None = None
    updated_at: str | None = None
    is_demo_tracking: bool = True
    items: list[OrderItemResponse]


class OrderStatusUpdateRequest(BaseModel):
    status: str | None = None
    estimated_arrival: str | None = Field(default=None, max_length=20)
    clear_estimated_arrival: bool = False

    @field_validator("status")
    @classmethod
    def validate_status(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip().lower()
        if cleaned not in ORDER_STATUSES:
            raise ValueError(
                "Order status must be accepted, shipped, out-for-delivery, or delivered."
            )
        return cleaned

    @field_validator("estimated_arrival")
    @classmethod
    def validate_estimated_arrival(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            return None
        if not DATE_PATTERN.match(cleaned):
            raise ValueError("Estimated arrival must use YYYY-MM-DD format.")
        try:
            date.fromisoformat(cleaned)
        except ValueError as exc:
            raise ValueError("Estimated arrival must be a valid calendar date.") from exc
        return cleaned


# ---------------------------------------------------------------------------
# Comments
# ---------------------------------------------------------------------------

class CommentCreateRequest(BaseModel):
    body: str = Field(max_length=1000, examples=["Great screen for writing at night."])
    session_id: str = Field(max_length=80, examples=["9f1c2b7a-..."])

    @field_validator("body")
    @classmethod
    def validate_body(cls, value: str) -> str:
        return _clean_required_text(value, "comment", minimum=2)

    @field_validator("session_id")
    @classmethod
    def validate_session_id(cls, value: str) -> str:
        session_id = value.strip()
        if len(session_id) < 4:
            raise ValueError("Missing browser session id.")
        return session_id


# ---------------------------------------------------------------------------
# Admin console
# ---------------------------------------------------------------------------

class AdminLoginRequest(BaseModel):
    username: str = Field(max_length=60, examples=["jackson"])
    password: str = Field(max_length=128, examples=["your-admin-password"])

    @field_validator("username")
    @classmethod
    def validate_username(cls, value: str) -> str:
        return _clean_required_text(value, "admin username", minimum=2)


class ProductCreateRequest(BaseModel):
    name: str = Field(max_length=120)
    brand: str = Field(max_length=60)
    category: str = Field(max_length=40)
    price: float = Field(ge=0, le=10_000_000)
    stock: str | None = Field(default=None)
    stock_qty: int | None = Field(default=None, ge=0, le=100_000)
    summary: str = Field(default="", max_length=300)
    description: str = Field(default="", max_length=2000)
    image_url: str | None = Field(default=None, max_length=500)
    featured: bool = False
    specs: list[ProductSpecItem] = Field(default_factory=list, max_length=25)
    sku_mpn: str | None = Field(default=None, max_length=120)
    source_url: str | None = Field(default=None, max_length=500)
    docs_url: str | None = Field(default=None, max_length=500)
    verified_date: str | None = Field(default=None, max_length=32)
    missing_fields: list[str] = Field(default_factory=list, max_length=25)
    price_status: str | None = Field(default=None, max_length=24)

    @field_validator("name", "brand")
    @classmethod
    def validate_short_text(cls, value: str, info) -> str:
        return _clean_required_text(value, info.field_name)

    @field_validator("category")
    @classmethod
    def validate_category(cls, value: str) -> str:
        cleaned = _clean_required_text(value, "category").lower()
        if cleaned not in PRODUCT_CATEGORIES:
            raise ValueError(
                f"Category must be one of: {', '.join(PRODUCT_CATEGORIES)}."
            )
        return cleaned

    @field_validator("stock")
    @classmethod
    def validate_stock(cls, value: str | None) -> str | None:
        if value is None:
            return None
        if value not in STOCK_STATES:
            raise ValueError("Stock must be in-stock, low-stock or out-of-stock.")
        return value

    @field_validator("image_url")
    @classmethod
    def validate_image_url(cls, value: str | None) -> str | None:
        return _clean_image_url(value)

    @field_validator("source_url", "docs_url")
    @classmethod
    def validate_ref_url(cls, value: str | None) -> str | None:
        return _clean_http_url(value)

    @field_validator("price_status")
    @classmethod
    def validate_price_status(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip().lower()
        if cleaned not in PRICE_STATUSES:
            raise ValueError("price_status must be verified, indicative, or unavailable.")
        return cleaned


class ProductUpdateRequest(BaseModel):
    name: str | None = Field(default=None, max_length=120)
    brand: str | None = Field(default=None, max_length=60)
    category: str | None = Field(default=None, max_length=40)
    price: float | None = Field(default=None, ge=0, le=10_000_000)
    stock: str | None = None
    stock_qty: int | None = Field(default=None, ge=0, le=100_000)
    summary: str | None = Field(default=None, max_length=300)
    description: str | None = Field(default=None, max_length=2000)
    image_url: str | None = Field(default=None, max_length=500)
    featured: bool | None = None
    archived: bool | None = None
    specs: list[ProductSpecItem] | None = Field(default=None, max_length=25)
    sku_mpn: str | None = Field(default=None, max_length=120)
    source_url: str | None = Field(default=None, max_length=500)
    docs_url: str | None = Field(default=None, max_length=500)
    verified_date: str | None = Field(default=None, max_length=32)
    missing_fields: list[str] | None = Field(default=None, max_length=25)
    price_status: str | None = Field(default=None, max_length=24)

    @field_validator("name", "brand")
    @classmethod
    def validate_optional_short_text(cls, value: str | None, info) -> str | None:
        if value is None:
            return None
        return _clean_required_text(value, info.field_name)

    @field_validator("category")
    @classmethod
    def validate_optional_category(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = _clean_required_text(value, "category").lower()
        if cleaned not in PRODUCT_CATEGORIES:
            raise ValueError(
                f"Category must be one of: {', '.join(PRODUCT_CATEGORIES)}."
            )
        return cleaned

    @field_validator("stock")
    @classmethod
    def validate_stock(cls, value: str | None) -> str | None:
        if value is None:
            return None
        if value not in STOCK_STATES:
            raise ValueError("Stock must be in-stock, low-stock or out-of-stock.")
        return value

    @field_validator("image_url")
    @classmethod
    def validate_image_url(cls, value: str | None) -> str | None:
        return _clean_image_url(value)

    @field_validator("source_url", "docs_url")
    @classmethod
    def validate_ref_url(cls, value: str | None) -> str | None:
        return _clean_http_url(value)

    @field_validator("price_status")
    @classmethod
    def validate_price_status(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip().lower()
        if cleaned not in PRICE_STATUSES:
            raise ValueError("price_status must be verified, indicative, or unavailable.")
        return cleaned


class AdminImageUploadRequest(BaseModel):
    filename: str = Field(default="product-image.png", max_length=120)
    data_base64: str = Field(max_length=7_500_000)


class AudioTranscribeRequest(BaseModel):
    mime_type: str = Field(default="audio/webm", max_length=80)
    data_base64: str = Field(max_length=4_500_000)


AdminAudioTranscribeRequest = AudioTranscribeRequest


# ---------------------------------------------------------------------------
# Chatbots (customer storefront & admin Riko)
# ---------------------------------------------------------------------------

class ChatHistoryItem(BaseModel):
    role: str = Field(max_length=20)
    content: str = Field(max_length=2000)

    @field_validator("role")
    @classmethod
    def validate_role(cls, value: str) -> str:
        role = value.strip().lower()
        if role not in ("user", "assistant"):
            raise ValueError("Chat history role must be user or assistant.")
        return role


class CustomerCartLine(BaseModel):
    product_id: str = Field(min_length=1, max_length=40)
    quantity: int = Field(ge=1, le=99)


class CustomerChatContext(BaseModel):
    path: str = Field(default="/", max_length=200)
    product_slug: str | None = Field(default=None, max_length=120)
    cart_items: list[CustomerCartLine] = Field(default_factory=list, max_length=30)


class CustomerChatRequest(BaseModel):
    message: str = Field(max_length=800)
    history: list[ChatHistoryItem] = Field(default_factory=list, max_length=20)
    session_id: str = Field(default="", max_length=80)
    context: CustomerChatContext | None = None

    @field_validator("message")
    @classmethod
    def validate_message(cls, value: str) -> str:
        return _clean_required_text(value, "message", minimum=1)


class CustomerChatOrderConfirmRequest(BaseModel):
    action_id: str = Field(min_length=4, max_length=80)
    decision: str = Field(max_length=20)
    quantity: int | None = Field(default=None, ge=1, le=99)
    customer_name: str | None = Field(default=None, max_length=120)
    email: str | None = Field(default=None, max_length=254)
    phone: str | None = Field(default=None, max_length=40)
    address: str | None = Field(default=None, max_length=200)
    city: str | None = Field(default=None, max_length=100)
    postal_code: str | None = Field(default=None, max_length=30)
    country: str | None = Field(default=None, max_length=100)

    @field_validator("decision")
    @classmethod
    def validate_decision(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if cleaned not in ("continue", "confirm", "cancel"):
            raise ValueError("Decision must be continue, confirm, or cancel.")
        return cleaned


class AssistantRequest(BaseModel):
    message: str = Field(max_length=800, examples=["Which products are low on stock?"])
    history: list[ChatHistoryItem] = Field(default_factory=list, max_length=20)
    confirm_action_id: str | None = Field(default=None, max_length=80)
    cancel_action_id: str | None = Field(default=None, max_length=80)

    @field_validator("message")
    @classmethod
    def validate_message(cls, value: str) -> str:
        return _clean_required_text(value, "message", minimum=1)


class CustomerChatOrderConfirmRequest(BaseModel):
    action_id: str = Field(min_length=4, max_length=80)
    decision: str = Field(max_length=20)
    quantity: int | None = Field(default=None, ge=1, le=99)
    customer_name: str | None = Field(default=None, max_length=120)
    email: str | None = Field(default=None, max_length=254)
    phone: str | None = Field(default=None, max_length=40)
    address: str | None = Field(default=None, max_length=200)
    city: str | None = Field(default=None, max_length=100)
    postal_code: str | None = Field(default=None, max_length=30)
    country: str | None = Field(default=None, max_length=100)

    @field_validator("decision")
    @classmethod
    def validate_decision(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if cleaned not in ("continue", "confirm", "cancel"):
            raise ValueError("Decision must be continue, confirm, or cancel.")
        return cleaned


class AssistantConfirmRequest(BaseModel):
    action_id: str = Field(min_length=4, max_length=80)
    decision: str = Field(max_length=20)

    @field_validator("decision")
    @classmethod
    def validate_decision(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if cleaned not in ("confirm", "cancel"):
            raise ValueError("Decision must be confirm or cancel.")
        return cleaned


# ---------------------------------------------------------------------------
# RAG knowledge base
# ---------------------------------------------------------------------------

RAG_SOURCE_TYPES = ("product", "review", "doc", "policy")


class RagSearchRequest(BaseModel):
    """Body of POST /api/rag/search."""

    query: str = Field(max_length=500, examples=["gaming laptop under 80000"])
    top_k: int = Field(default=6, ge=1, le=20)
    source_type: str | None = Field(default=None, max_length=20)

    @field_validator("query")
    @classmethod
    def validate_query(cls, value: str) -> str:
        return _clean_required_text(value, "query", minimum=1)

    @field_validator("source_type")
    @classmethod
    def validate_source_type(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip().lower()
        if cleaned not in RAG_SOURCE_TYPES:
            raise ValueError(
                "source_type must be one of: " + ", ".join(RAG_SOURCE_TYPES)
            )
        return cleaned


class RagSearchResult(BaseModel):
    """One retrieved chunk."""

    text: str
    score: float
    metadata: dict[str, str | int | float | bool] = Field(default_factory=dict)


class RagAskRequest(BaseModel):
    """Body of POST /api/rag/ask."""

    question: str = Field(max_length=500, examples=["Do you ship to Pune?"])
    top_k: int = Field(default=6, ge=1, le=20)

    @field_validator("question")
    @classmethod
    def validate_question(cls, value: str) -> str:
        return _clean_required_text(value, "question", minimum=1)


class RagSource(BaseModel):
    """A source used to build a grounded answer."""

    title: str
    url: str = ""
    score: float


class RagAskResponse(BaseModel):
    """Answer produced from retrieved context."""

    answer: str
    sources: list[RagSource] = Field(default_factory=list)
