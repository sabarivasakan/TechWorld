"""
store.py — save vectors in ChromaDB and search them again.

Chroma is an embedded vector database: it stores everything in one folder
(backend/data/chroma by default) and needs no separate server. This file keeps
all Chroma details in one place so the rest of the code only deals with simple
`Chunk` and `RetrievedChunk` objects.

Two useful ideas to notice:

* The collection name includes the embedding model and dimension, so switching
  models never mixes two different vector spaces.
* `active_index.json` remembers which model built the current index. The query
  side reads it and reuses the exact same model.
"""

import json
from datetime import datetime, timezone
from pathlib import Path

import chromadb

from app.services.rag import config
from app.services.rag.types import Chunk, RetrievedChunk

ACTIVE_INDEX_FILE = config.CHROMA_DIR / "active_index.json"


class ChromaKnowledgeStore:
    """A thin, readable wrapper around one Chroma collection."""

    def __init__(
        self,
        model: str,
        dim: int | None = None,
        chroma_dir: Path | str | None = None,
    ) -> None:
        self.model = model
        self.dim = dim or config.EMBEDDING_DIM
        self.chroma_dir = Path(chroma_dir or config.CHROMA_DIR)
        self.collection_name = config.collection_name(model, self.dim)
        self._client = None
        self._collection = None

    # -----------------------------------------------------------------------
    # Collection setup
    # -----------------------------------------------------------------------

    def _get_client(self):
        """Open the persistent Chroma folder, creating it if needed."""

        if self._client is None:
            self.chroma_dir.mkdir(parents=True, exist_ok=True)
            self._client = chromadb.PersistentClient(path=str(self.chroma_dir))
        return self._client

    def _get_collection(self, create_if_missing: bool):
        """Return the collection, or create it during ingestion."""

        if self._collection is not None:
            return self._collection

        client = self._get_client()

        try:
            self._collection = client.get_collection(self.collection_name)
            return self._collection
        except Exception:
            # Chroma raises NotFoundError here. We keep the except broad so the
            # code also works across Chroma versions with different class names.
            if not create_if_missing:
                raise RuntimeError(
                    "The RAG index does not exist yet. Build it first with:\n"
                    "    cd backend && python ingest_rag.py --rebuild"
                ) from None

        self._collection = client.create_collection(
            name=self.collection_name,
            metadata={
                "hnsw:space": "cosine",
                "embedding_model": self.model,
                "embedding_dim": self.dim,
            },
        )
        return self._collection

    def prepare(self, rebuild: bool = False) -> None:
        """Create the collection, optionally deleting an old one first."""

        client = self._get_client()

        if rebuild:
            try:
                client.delete_collection(self.collection_name)
                print(f"[rag] deleted old collection {self.collection_name}")
            except Exception:
                # There was nothing to delete. That is fine.
                pass
            self._collection = None

        collection = self._get_collection(create_if_missing=True)
        stored_model = str((collection.metadata or {}).get("embedding_model", ""))

        if stored_model and stored_model != self.model:
            raise ValueError(
                f"Collection {self.collection_name} was built with "
                f"{stored_model}, but this run uses {self.model}. "
                "Run with --rebuild to start a fresh index."
            )

    # -----------------------------------------------------------------------
    # Writing
    # -----------------------------------------------------------------------

    def upsert_chunks(
        self, chunks: list[Chunk], vectors: list[list[float]]
    ) -> int:
        """Insert or update chunks in batches of 256."""

        if len(chunks) != len(vectors):
            raise ValueError(
                f"Got {len(chunks)} chunks but {len(vectors)} vectors."
            )

        collection = self._get_collection(create_if_missing=True)
        batch_size = 256
        written = 0

        for start in range(0, len(chunks), batch_size):
            batch = chunks[start:start + batch_size]
            batch_vectors = vectors[start:start + batch_size]

            collection.upsert(
                ids=[chunk.chunk_id for chunk in batch],
                documents=[chunk.text for chunk in batch],
                metadatas=[_clean_metadata(chunk.metadata) for chunk in batch],
                embeddings=batch_vectors,
            )
            written += len(batch)
            print(f"[rag] stored {written}/{len(chunks)} chunks")

        return written

    # -----------------------------------------------------------------------
    # Reading
    # -----------------------------------------------------------------------

    def search(
        self,
        query_vector: list[float],
        top_k: int | None = None,
        source_type: str | None = None,
    ) -> list[RetrievedChunk]:
        """Return the closest chunks, filtered by a minimum similarity score."""

        collection = self._get_collection(create_if_missing=False)
        limit = top_k or config.TOP_K

        query_args = {
            "query_embeddings": [query_vector],
            "n_results": limit,
            "include": ["documents", "metadatas", "distances"],
        }
        if source_type:
            query_args["where"] = {"source_type": source_type}

        result = collection.query(**query_args)

        documents = (result.get("documents") or [[]])[0]
        metadatas = (result.get("metadatas") or [[]])[0]
        distances = (result.get("distances") or [[]])[0]

        hits: list[RetrievedChunk] = []
        for text, metadata, distance in zip(documents, metadatas, distances):
            # Chroma returns cosine DISTANCE. Similarity is 1 - distance.
            score = 1.0 - float(distance)
            if score < config.MIN_SCORE:
                continue
            hits.append(
                RetrievedChunk(
                    text=text or "",
                    score=score,
                    metadata=metadata or {},
                )
            )

        # Chroma already sorts by distance, but sorting again keeps the
        # contract obvious and protects against future changes.
        hits.sort(key=lambda hit: hit.score, reverse=True)
        return hits

    def stats(self) -> dict:
        """Return a small, secret-free summary for GET /api/rag/status."""

        collection = self._get_collection(create_if_missing=False)
        metadata = collection.metadata or {}

        return {
            "count": collection.count(),
            "model": str(metadata.get("embedding_model", "")),
            "dim": int(metadata.get("embedding_dim", self.dim)),
            "collection": self.collection_name,
            "path": str(self.chroma_dir),
        }


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _clean_metadata(metadata: dict) -> dict:
    """Keep only values that Chroma accepts (str, int, float, bool)."""

    cleaned = {}
    for key, value in metadata.items():
        if value is None:
            continue
        if isinstance(value, (str, int, float, bool)):
            cleaned[key] = value
        else:
            cleaned[key] = str(value)
    return cleaned


def save_active_index(model: str, dim: int, collection: str) -> dict:
    """Remember which model built the current index."""

    config.CHROMA_DIR.mkdir(parents=True, exist_ok=True)
    data = {
        "model": model,
        "dim": dim,
        "collection": collection,
        "updated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    }
    ACTIVE_INDEX_FILE.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    return data


def load_active_index() -> dict | None:
    """Read active_index.json, returning None when it does not exist yet."""

    if not ACTIVE_INDEX_FILE.is_file():
        return None

    try:
        data = json.loads(ACTIVE_INDEX_FILE.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None

    if not isinstance(data, dict) or not data.get("model") or not data.get("dim"):
        return None
    return data
