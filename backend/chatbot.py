"""
chatbot.py — optional standalone launcher for the TechWorld customer chatbot.

The main FastAPI backend (`uvicorn app.main:app --port 8000`) already includes
`/api/user/chat` and `/api/user/chat/context`. Run this file only if you want to
host the customer-facing chatbot separately (e.g., on port 8002).

Never hardcode API keys here. Set GEMINI_API_KEY in your environment if you
want live Gemini responses; otherwise the endpoint uses local SQLite fallback.
"""

import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.database import init_db
from app.routers.customer_chat import router as customer_chat_router


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


app = FastAPI(title="TechWorld Customer Assistant", lifespan=lifespan)

default_origins = (
    "http://localhost:5173,http://127.0.0.1:5173,"
    "http://localhost:5174,http://127.0.0.1:5174,"
    "http://localhost:4173,http://127.0.0.1:4173"
)
allowed_origins = [
    origin.strip()
    for origin in os.getenv("ALLOWED_ORIGINS", default_origins).split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

app.include_router(customer_chat_router)


@app.get("/health")
def health():
    return {"status": "ok"}
