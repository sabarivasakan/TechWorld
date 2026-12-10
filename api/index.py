"""Vercel Serverless Python entrypoint exporting the TechWorld FastAPI app."""

from pathlib import Path
import sys

BACKEND_DIR = Path(__file__).resolve().parent.parent / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.main import app  # noqa: E402


@app.get("/api/health", tags=["health"])
def api_health():
    """Health check reachable via Vercel /api/* rewrite routing."""

    return {"status": "ok"}
