"""
embedder.py — turn text into vectors with Gemini embeddings.

The rest of the RAG code does not need to know how Gemini works. It only calls:

    embedder = GeminiEmbedder()
    embedder.pick_model()                    # once, during ingestion
    vectors = embedder.embed_documents(texts)
    vector  = embedder.embed_query("hello")

Two rules matter a lot:

1. Documents use task_type "RETRIEVAL_DOCUMENT" and queries use
   "RETRIEVAL_QUERY". Gemini was trained with this difference, so mixing them
   makes search results noticeably worse.
2. One Chroma collection must contain vectors from ONE model only. Different
   models produce different vector spaces, even at the same dimension.
"""

import math
import re
import threading
import time
from collections import OrderedDict

from app.services.ai_client import get_api_key
from app.services.rag import config

_QUERY_CACHE_LOCK = threading.Lock()
_QUERY_CACHE: OrderedDict[tuple[str, int, str], list[float]] = OrderedDict()
_MAX_QUERY_CACHE = 128


class GeminiEmbedder:
    """Small wrapper around `client.models.embed_content`."""

    def __init__(
        self,
        models: list[str] | None = None,
        dim: int | None = None,
        model: str = "",
    ) -> None:
        self.models = list(models or config.EMBEDDING_MODELS)
        self.dim = dim or config.EMBEDDING_DIM
        self.model = model  # set directly when a query reuses a saved index
        self._client = None

    # -----------------------------------------------------------------------
    # Client and model selection
    # -----------------------------------------------------------------------

    def _get_client(self):
        """Create the Gemini client once, on first use."""

        if self._client is None:
            api_key = get_api_key()
            if not api_key:
                raise RuntimeError(
                    "GEMINI_API_KEY is not set. Add it to the project .env file "
                    "before building the RAG index."
                )

            from google import genai
            from google.genai import types

            self._client = genai.Client(
                api_key=api_key,
                http_options=types.HttpOptions(
                    timeout=10_000,
                    retry_options=types.HttpRetryOptions(attempts=1),
                ),
            )

        return self._client

    def pick_model(self) -> str:
        """Probe the model list in order and use the first one that answers.

        The list is priority order, not a rotation: every chunk in one index
        must come from the same model.
        """

        if self.model:
            return self.model

        for model in self.models:
            try:
                self._embed_batch(["ping"], "RETRIEVAL_QUERY", model)
                self.model = model
                print(f"[rag] using embedding model: {model}")
                return model
            except Exception as exc:  # noqa: BLE001 - report and try the next
                print(
                    f"[rag] model {model} is unavailable "
                    f"({_short_error(exc)}), trying the next one"
                )

        raise RuntimeError(
            "None of the embedding models answered: "
            + ", ".join(self.models)
            + ". Check your API key and network connection."
        )

    # -----------------------------------------------------------------------
    # Public embedding methods
    # -----------------------------------------------------------------------

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        """Embed chunks for storage (RETRIEVAL_DOCUMENT)."""

        return self._embed_all(texts, "RETRIEVAL_DOCUMENT")

    def embed_query(self, text: str) -> list[float]:
        """Embed one user question (RETRIEVAL_QUERY) with bounded in-memory caching."""

        normalized = " ".join(text.strip().lower().split())
        if not self.model:
            self.pick_model()
        cache_key = (self.model, self.dim, normalized)

        with _QUERY_CACHE_LOCK:
            cached = _QUERY_CACHE.get(cache_key)
            if cached is not None:
                _QUERY_CACHE.move_to_end(cache_key)
                return list(cached)

        vectors = self._embed_all([text], "RETRIEVAL_QUERY")
        vector = vectors[0]

        with _QUERY_CACHE_LOCK:
            _QUERY_CACHE[cache_key] = list(vector)
            _QUERY_CACHE.move_to_end(cache_key)
            if len(_QUERY_CACHE) > _MAX_QUERY_CACHE:
                _QUERY_CACHE.popitem(last=False)
        return vector

    # -----------------------------------------------------------------------
    # Internal helpers
    # -----------------------------------------------------------------------

    def _embed_all(self, texts: list[str], task_type: str) -> list[list[float]]:
        """Send texts in small batches so one request never gets too big."""

        if not self.model:
            self.pick_model()

        vectors: list[list[float]] = []
        batch_size = config.EMBED_BATCH
        total_batches = math.ceil(len(texts) / batch_size) if texts else 0

        for number, start in enumerate(range(0, len(texts), batch_size), start=1):
            batch = texts[start:start + batch_size]
            print(
                f"[rag] embedding batch {number}/{total_batches} "
                f"({len(batch)} texts, model {self.model})"
            )
            vectors.extend(self._embed_with_retry(batch, task_type))

            if number < total_batches:
                time.sleep(_pause_between_batches(batch))

        return vectors

    def _embed_with_retry(
        self, texts: list[str], task_type: str
    ) -> list[list[float]]:
        """Call Gemini, retrying temporary errors with a short backoff."""

        last_error: Exception | None = None

        for attempt in range(4):
            try:
                return self._embed_batch(texts, task_type, self.model)
            except Exception as exc:  # noqa: BLE001 - classified below
                last_error = exc
                if not _should_retry(exc):
                    raise
                # Gemini tells us how long to wait for a 429. Honour it when
                # present; otherwise use a normal exponential backoff.
                wait = _retry_delay(exc, fallback=2 ** attempt)
                print(
                    f"[rag] temporary embedding error ({_short_error(exc)}), "
                    f"retrying in {wait:.0f}s"
                )
                time.sleep(wait)

        raise RuntimeError(
            "Embedding failed after four attempts: "
            f"{_short_error(last_error) if last_error else 'unknown error'}"
        )

    def _embed_batch(
        self, texts: list[str], task_type: str, model: str
    ) -> list[list[float]]:
        """One embed_content request, with unit-length vectors in the result."""

        from google.genai import types

        # Important: pass explicit Content objects, one per text.
        # A plain list of strings is treated as multiple parts of ONE content by
        # this SDK version, which returns a single merged embedding. Wrapping
        # each string in its own Content gives one embedding per text.
        contents = [
            types.Content(parts=[types.Part.from_text(text=text)])
            for text in texts
        ]

        response = self._get_client().models.embed_content(
            model=model,
            contents=contents,
            config=types.EmbedContentConfig(
                task_type=task_type,
                output_dimensionality=self.dim,
            ),
        )

        vectors = [
            _normalize(list(item.values))
            for item in response.embeddings
        ]

        # Guard against a silent mismatch: every text must get its own vector.
        if len(vectors) != len(texts):
            raise RuntimeError(
                f"Gemini returned {len(vectors)} embeddings for "
                f"{len(texts)} texts. Check the embed_content call."
            )

        return vectors


# ---------------------------------------------------------------------------
# Module-level helpers (easy to test on their own)
# ---------------------------------------------------------------------------

def _estimate_tokens(texts: list[str]) -> int:
    """Rough token count: about four characters per token for English text."""

    return max(1, sum(len(text) for text in texts) // 4)


def _pause_between_batches(texts: list[str]) -> float:
    """Return how long to sleep so we stay under the tokens-per-minute limit."""

    pause = config.SECONDS_BETWEEN_BATCHES
    if config.TPM_LIMIT > 0:
        tokens = _estimate_tokens(texts)
        tokens_per_second = config.TPM_LIMIT / 60
        pause = max(pause, tokens / tokens_per_second)
    return pause


def _retry_delay(exc: Exception, fallback: float) -> float:
    """Read Gemini's suggested retry delay ("34s") when the error includes one."""

    message = str(exc)

    match = re.search(
        r"retryDelay['\"]?\s*[:=]\s*['\"]?(\d+(?:\.\d+)?)s",
        message,
    )
    if match is None:
        match = re.search(r"retry in (\d+(?:\.\d+)?)s", message, re.IGNORECASE)

    if match is None:
        return min(60.0, max(1.0, float(fallback)))

    return min(120.0, max(1.0, float(match.group(1))))


def _normalize(vector: list[float]) -> list[float]:
    """Scale a vector to length 1 so cosine similarity is well behaved."""

    length = math.sqrt(sum(value * value for value in vector))
    if length == 0:
        return vector
    return [value / length for value in vector]


def _short_error(exc: Exception | None) -> str:
    """Return a short, safe error label without API keys or document text."""

    if exc is None:
        return "unknown error"
    name = type(exc).__name__
    message = str(exc).strip().splitlines()[0][:120]
    return f"{name}: {message}" if message else name


def _should_retry(exc: Exception) -> bool:
    """Decide whether an embedding error is worth retrying."""

    code = getattr(exc, "code", None)
    if isinstance(code, int) and code in (429, 500, 502, 503, 504):
        return True

    message = str(exc).lower()
    retry_words = ("429", "quota", "resource_exhausted", "unavailable",
                   "deadline", "timeout", "temporarily")
    return any(word in message for word in retry_words)
