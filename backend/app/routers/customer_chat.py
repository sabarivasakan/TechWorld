"""
customer_chat.py router — public storefront assistant endpoints.

Completely separate from `/api/admin/*`. Uses `get_optional_user` so signed-in
customers only ever read their own orders and never gain admin permissions.
"""

import sqlite3

from fastapi import APIRouter, Depends, HTTPException, Query

from app.database import get_db
from app.dependencies import get_current_user, get_optional_user
from app.schemas import AudioTranscribeRequest, CustomerChatOrderConfirmRequest, CustomerChatRequest
from app.services.ai_client import decode_and_transcribe_base64
from app.services.customer_chat import (
    build_page_context_response,
    confirm_customer_chat_order,
    handle_customer_chat,
)

router = APIRouter(prefix="/api/user", tags=["customer-chat"])


@router.get("/chat/context")
def customer_chat_context(
    path: str = Query(default="/", max_length=200),
    product_slug: str | None = Query(default=None, max_length=120),
    db: sqlite3.Connection = Depends(get_db),
):
    """Identify the current page and return a grounded product intro if applicable."""

    return build_page_context_response(db, path=path, product_slug=product_slug)


@router.post("/chat")
def customer_chat(
    payload: CustomerChatRequest,
    user: sqlite3.Row | None = Depends(get_optional_user),
    db: sqlite3.Connection = Depends(get_db),
):
    """Answer a storefront customer question using targeted SQLite lookups."""

    history = [{"role": item.role, "content": item.content} for item in payload.history]
    return handle_customer_chat(
        db,
        message=payload.message,
        history=history,
        session_id=payload.session_id,
        context=payload.context,
        user=user,
    )


@router.post("/chat/order-confirm")
def customer_chat_order_confirm(
    payload: CustomerChatOrderConfirmRequest,
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    """Process one step of Rioto's two-step double confirmation before placing a customer order."""

    return confirm_customer_chat_order(
        db,
        user=user,
        payload=payload,
    )


@router.post("/transcribe-audio")
def customer_transcribe_audio(payload: AudioTranscribeRequest):
    """Convert recorded customer speech into words via Gemini voice models."""

    status_code, outcome = decode_and_transcribe_base64(
        payload.data_base64,
        payload.mime_type,
        speaker_role="customer",
    )
    if status_code != 200 or not isinstance(outcome, dict):
        raise HTTPException(status_code=status_code, detail=str(outcome))
    return outcome
