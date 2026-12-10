"""
main.py — the front door of the FastAPI application.

Run it from the `backend/` folder:

    uvicorn app.main:app --reload --port 8000

Then open:
    http://127.0.0.1:8000/docs      interactive API documentation
    http://127.0.0.1:8000/health    simple health check

FastAPI automatically builds the /docs page from the route functions and
Pydantic schemas, which makes it a great learning tool.
"""

import os
import sqlite3
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.database import DB_PATH, init_db
from app.india_catalog import apply_india_catalog_v1
from app.routers import admin, auth, comments, customer_chat, orders, products, rag


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Run startup code before requests are accepted."""

    init_db()
    apply_india_catalog_v1()
    print(f"[startup] SQLite database ready at {DB_PATH}")
    yield
    print("[shutdown] TechWorld API stopped")


app = FastAPI(
    title="TechWorld API",
    description=(
        "Beginner-friendly FastAPI + SQLite backend for the TechWorld storefront. "
        "It stores accounts, login sessions, catalogue data and orders."
    ),
    version="1.0.0",
    lifespan=lifespan,
)

# ---------------------------------------------------------------------------
# CORS
# ---------------------------------------------------------------------------
# The React app runs on a different port (5173) during development, so the
# browser needs permission to call this API. These are the default local
# origins. You can add more with the ALLOWED_ORIGINS environment variable:
#
#     ALLOWED_ORIGINS=http://localhost:5173,https://your-site.example
#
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
    allow_credentials=False,  # we use a Bearer token, not cookies
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------

app.include_router(auth.router)
app.include_router(products.router)
app.include_router(comments.router)
app.include_router(orders.router)
app.include_router(customer_chat.router)
app.include_router(rag.router)
app.include_router(admin.api_router)


@app.exception_handler(sqlite3.Error)
def sqlite_exception_handler(_request: Request, exc: sqlite3.Error):
    """Fail gracefully on database errors without exposing internal SQL details."""

    print(f"[database] Unexpected SQLite error ({type(exc).__name__})")
    return JSONResponse(
        status_code=503,
        content={"detail": "The store database is temporarily unavailable. Please try again."},
    )


@app.get("/", tags=["health"])
def root():
    """Small landing response so opening the API in a browser is friendly."""

    return {
        "name": "TechWorld API",
        "status": "running",
        "docs": "/docs",
        "health": "/health",
    }


@app.get("/health", tags=["health"])
def health():
    """Used by the frontend/developer to check that the server is alive."""

    return {"status": "ok"}
