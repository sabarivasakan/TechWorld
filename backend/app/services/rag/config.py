"""
config.py — every RAG setting lives here.

Keeping the settings in one file makes the rest of the RAG code easy to read:
`chunker.py` only thinks about text, `embedder.py` only thinks about vectors,
and this file answers "which model, which folder, how big?".

All values can be overridden with environment variables. The project `.env`
file is loaded by `app/__init__.py` before this module is imported.
"""

import os
from pathlib import Path


# ---------------------------------------------------------------------------
# Where do the RAG files live?
# ---------------------------------------------------------------------------

# __file__ is backend/app/services/rag/config.py
# parents[0] -> rag
# parents[1] -> services
# parents[2] -> app
# parents[3] -> backend
RAG_DIR = Path(__file__).resolve().parent
BACKEND_DIR = RAG_DIR.parents[2]
PROJECT_ROOT = BACKEND_DIR.parent


# ---------------------------------------------------------------------------
# Small helpers for reading environment variables
# ---------------------------------------------------------------------------

def _env_text(name: str, default: str) -> str:
    """Return a trimmed environment value, or the default when it is empty."""

    value = os.getenv(name, default).strip()
    return value or default


def _env_int(name: str, default: int) -> int:
    """Read an integer environment value with a friendly error message."""

    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    try:
        return int(raw)
    except ValueError as exc:
        raise ValueError(f"{name} must be a whole number, got {raw!r}.") from exc


def _env_float(name: str, default: float) -> float:
    """Read a decimal environment value with a friendly error message."""

    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    try:
        return float(raw)
    except ValueError as exc:
        raise ValueError(f"{name} must be a number, got {raw!r}.") from exc


def _env_list(name: str, default: str) -> list[str]:
    """Read a comma-separated list such as `model-one,model-two`."""

    raw = _env_text(name, default)
    items = [item.strip() for item in raw.split(",") if item.strip()]
    return items or [item.strip() for item in default.split(",") if item.strip()]


# ---------------------------------------------------------------------------
# Vector database settings
# ---------------------------------------------------------------------------

CHROMA_DIR = Path(
    _env_text("RAG_CHROMA_DIR", str(BACKEND_DIR / "data" / "chroma"))
)

# The full collection name gets the model and dimension appended later, e.g.
# techworld_knowledge_gemini_embedding_2_768. A new model therefore starts a
# fresh collection instead of mixing two different vector spaces.
COLLECTION_PREFIX = _env_text("RAG_COLLECTION_PREFIX", "techworld_knowledge")


# ---------------------------------------------------------------------------
# Embedding settings
# ---------------------------------------------------------------------------

# Priority order. The ingest step picks the first model that answers and saves
# its name in the collection metadata. Queries then reuse that exact model.
EMBEDDING_MODELS = _env_list(
    "RAG_EMBEDDING_MODELS",
    "gemini-embedding-2,gemini-embedding-001",
)

# 768 keeps the index small. Both supported models accept this value.
EMBEDDING_DIM = _env_int("RAG_EMBEDDING_DIM", 768)

# How many texts are sent in one embed_content request. The API allows up to
# 100, but small batches keep free-tier usage comfortable.
EMBED_BATCH = _env_int("RAG_EMBED_BATCH", 32)

# Free-tier embedding quota is measured in TOKENS per minute, not requests.
# The embedder estimates tokens (about 4 characters per token) and pauses
# between batches so one minute never goes far above this limit.
# Set RAG_TPM_LIMIT=0 on a paid plan to disable the extra pause.
# 24,000 leaves a safety margin under the 30,000 free-tier limit.
TPM_LIMIT = _env_int("RAG_TPM_LIMIT", 24_000)

# A minimum pause between batches. The token-aware pause above usually wins,
# because 32 chunks are roughly 7000-9000 tokens.
SECONDS_BETWEEN_BATCHES = _env_float("RAG_SECONDS_BETWEEN_BATCHES", 0.5)


# ---------------------------------------------------------------------------
# Chunking and search settings
# ---------------------------------------------------------------------------

# Chunks are measured in characters, not tokens. 900 characters is roughly
# 250-350 tokens, safely below the 2048-token limit of gemini-embedding-001.
CHUNK_SIZE = _env_int("RAG_CHUNK_SIZE", 900)
CHUNK_OVERLAP = _env_int("RAG_CHUNK_OVERLAP", 150)

TOP_K = _env_int("RAG_TOP_K", 6)
MIN_SCORE = _env_float("RAG_MIN_SCORE", 0.35)


# ---------------------------------------------------------------------------
# Validation — fail early with a helpful message
# ---------------------------------------------------------------------------

def validate_settings() -> None:
    """Check the values that are easy to misconfigure."""

    if not 128 <= EMBEDDING_DIM <= 3072:
        raise ValueError(
            "RAG_EMBEDDING_DIM must be between 128 and 3072 "
            f"(got {EMBEDDING_DIM})."
        )
    if not EMBEDDING_MODELS:
        raise ValueError("RAG_EMBEDDING_MODELS must list at least one model.")
    if CHUNK_SIZE < 200:
        raise ValueError("RAG_CHUNK_SIZE should be at least 200 characters.")
    if CHUNK_OVERLAP < 0 or CHUNK_OVERLAP >= CHUNK_SIZE:
        raise ValueError(
            "RAG_CHUNK_OVERLAP must be 0 or more and smaller than "
            "RAG_CHUNK_SIZE."
        )
    if EMBED_BATCH < 1 or EMBED_BATCH > 100:
        raise ValueError("RAG_EMBED_BATCH must be between 1 and 100.")
    if TPM_LIMIT < 0:
        raise ValueError("RAG_TPM_LIMIT must be 0 or more.")
    if TOP_K < 1:
        raise ValueError("RAG_TOP_K must be at least 1.")


validate_settings()


# ---------------------------------------------------------------------------
# Names derived from the settings
# ---------------------------------------------------------------------------

def model_slug(model: str) -> str:
    """Turn a model id into a folder-friendly slug.

    Example: "gemini-embedding-2" -> "gemini_embedding_2".
    """

    return model.replace("-", "_").replace(".", "_").lower()


def collection_name(model: str, dim: int | None = None) -> str:
    """Build the Chroma collection name for one model + dimension pair."""

    size = dim if dim is not None else EMBEDDING_DIM
    return f"{COLLECTION_PREFIX}_{model_slug(model)}_{size}"
