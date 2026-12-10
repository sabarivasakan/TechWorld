"""
store.py — save vectors in ChromaDB (local dev) or compact SQLite snapshot (serverless).

Chroma is great locally, while Vercel Serverless Functions benefit from a tiny
dependency footprint without `chromadb` / `onnxruntime` / `kubernetes`. Keeping
both backends behind `ChromaKnowledgeStore` lets local development use Chroma
directly while deployments read the exact same embeddings from
`backend/data/rag_vectors.sqlite` using pure Python math.
"""

from array import array
from datetime import datetime, timezone
import json
import math
from pathlib import Path
import sqlite3
import threading

try:
    import chromadb
except ImportError:  # pragma: no cover - exercised on slim serverless deploys
    chromadb = None  # type: ignore[assignment]

from app.services.rag import config
from app.services.rag.types import Chunk, RetrievedChunk

ACTIVE_INDEX_FILE = config.CHROMA_DIR / "active_index.json"
VECTOR_SNAPSHOT_FILE = config.CHROMA_DIR.parent / "rag_vectors.sqlite"

_CACHE_LOCK = threading.Lock()
_SQLITE_CACHE_KEY: tuple[str, int, str] | None = None
_SQLITE_CACHE_ROWS: list[tuple[str, str, dict, tuple[float, ...]]] = []


def _l2_normalize(vector: list[float]) -> tuple[float, ...]:
    """Return a unit-length tuple of floats for fast cosine similarity."""

    length = math.sqrt(sum(float(v) * float(v) for v in vector))
    if length == 0:
        return tuple(float(v) for v in vector)
    return tuple(float(v) / length for v in vector)


def _cosine_dot(a: tuple[float, ...], b: tuple[float, ...]) -> float:
    """Compute dot product between two normalized vectors."""

    return max(-1.0, min(1.0, sum(x * y for x, y in zip(a, b))))


def _ensure_snapshot_schema(conn: sqlite3.Connection) -> None:
    """Create tables for the lightweight SQLite vector snapshot."""

    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS index_meta (
            key   TEXT PRIMARY KEY,
            value TEXT NOT NULL
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS rag_chunks (
            chunk_id        TEXT PRIMARY KEY,
            collection_name TEXT NOT NULL,
            source_type     TEXT NOT NULL,
            text            TEXT NOT NULL,
            metadata_json   TEXT NOT NULL,
            vector_blob     BLOB NOT NULL
        )
        """
    )
    conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_rag_chunks_col_src ON rag_chunks (collection_name, source_type)"
    )


class ChromaKnowledgeStore:
    """Unified vector store wrapping ChromaDB locally and SQLite on serverless runtimes."""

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
        self.snapshot_file = (
            VECTOR_SNAPSHOT_FILE
            if self.chroma_dir.resolve() == config.CHROMA_DIR.resolve()
            else self.chroma_dir / "rag_vectors.sqlite"
        )
        self._client = None
        self._collection = None

    def _uses_sqlite(self) -> bool:
        """Choose SQLite vector fallback when Chroma is absent or excluded."""

        if chromadb is None:
            return True
        is_default_dir = self.chroma_dir.resolve() == config.CHROMA_DIR.resolve()
        chroma_db = self.chroma_dir / "chroma.sqlite3"
        if is_default_dir and not chroma_db.is_file() and self.snapshot_file.is_file():
            return True
        return False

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

        if self._uses_sqlite():
            self.snapshot_file.parent.mkdir(parents=True, exist_ok=True)
            conn = sqlite3.connect(self.snapshot_file)
            try:
                _ensure_snapshot_schema(conn)
                if rebuild:
                    conn.execute(
                        "DELETE FROM rag_chunks WHERE collection_name = ?",
                        (self.collection_name,),
                    )
                conn.commit()
            finally:
                conn.close()
            return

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

        if self._uses_sqlite():
            return self._upsert_sqlite_chunks(chunks, vectors)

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

    def _upsert_sqlite_chunks(
        self, chunks: list[Chunk], vectors: list[list[float]]
    ) -> int:
        """Write normalized chunk vectors into SQLite for dependency-free retrieval."""

        self.snapshot_file.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(self.snapshot_file)
        try:
            _ensure_snapshot_schema(conn)
            rows = []
            for chunk, vector in zip(chunks, vectors):
                meta = _clean_metadata(chunk.metadata)
                source_type = str(meta.get("source_type", "doc"))
                blob = array("f", _l2_normalize(vector)).tobytes()
                rows.append(
                    (
                        chunk.chunk_id,
                        self.collection_name,
                        source_type,
                        chunk.text,
                        json.dumps(meta, separators=(",", ":")),
                        blob,
                    )
                )
            conn.executemany(
                """
                INSERT INTO rag_chunks
                    (chunk_id, collection_name, source_type, text, metadata_json, vector_blob)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(chunk_id) DO UPDATE SET
                    collection_name = excluded.collection_name,
                    source_type = excluded.source_type,
                    text = excluded.text,
                    metadata_json = excluded.metadata_json,
                    vector_blob = excluded.vector_blob
                """,
                rows,
            )
            conn.commit()
        finally:
            conn.close()
        return len(chunks)

    def export_sqlite_snapshot(self, output_path: Path | None = None) -> int:
        """Export the active Chroma collection to a compact pure-Python SQLite file."""

        if chromadb is None:
            return self.stats()["count"]

        target = output_path or self.snapshot_file
        collection = self._get_collection(create_if_missing=False)
        data = collection.get(include=["documents", "metadatas", "embeddings"])
        ids = data.get("ids") or []
        docs = data.get("documents") or []
        metas = data.get("metadatas") or []
        embeddings = data.get("embeddings")
        if embeddings is None:
            embeddings = []

        target.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(target)
        try:
            _ensure_snapshot_schema(conn)
            conn.execute("DELETE FROM rag_chunks WHERE collection_name = ?", (self.collection_name,))
            rows = []
            for cid, doc, meta, emb in zip(ids, docs, metas, embeddings):
                cleaned_meta = _clean_metadata(meta or {})
                source_type = str(cleaned_meta.get("source_type", "doc"))
                vec = [float(x) for x in emb]
                blob = array("f", _l2_normalize(vec)).tobytes()
                rows.append(
                    (
                        str(cid),
                        self.collection_name,
                        source_type,
                        str(doc or ""),
                        json.dumps(cleaned_meta, separators=(",", ":")),
                        blob,
                    )
                )
            conn.executemany(
                """
                INSERT INTO rag_chunks
                    (chunk_id, collection_name, source_type, text, metadata_json, vector_blob)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                rows,
            )
            meta_payload = {
                "model": self.model,
                "dim": self.dim,
                "collection": self.collection_name,
                "updated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            }
            conn.execute(
                """
                INSERT INTO index_meta (key, value) VALUES ('active_index', ?)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value
                """,
                (json.dumps(meta_payload, separators=(",", ":")),),
            )
            conn.commit()
        finally:
            conn.close()
        return len(rows)

    # -----------------------------------------------------------------------
    # Reading
    # -----------------------------------------------------------------------

    def _load_sqlite_rows(self) -> list[tuple[str, str, dict, tuple[float, ...]]]:
        """Read and cache chunk vectors from the SQLite snapshot."""

        global _SQLITE_CACHE_KEY, _SQLITE_CACHE_ROWS

        if not self.snapshot_file.is_file():
            raise RuntimeError(
                "The RAG index does not exist yet. Build it first with:\n"
                "    cd backend && python ingest_rag.py --rebuild"
            )

        mtime = self.snapshot_file.stat().st_mtime_ns
        cache_key = (str(self.snapshot_file.resolve()), mtime, self.collection_name)
        with _CACHE_LOCK:
            if _SQLITE_CACHE_KEY == cache_key:
                return _SQLITE_CACHE_ROWS

        uri = f"file:{self.snapshot_file.resolve()}?mode=ro"
        conn = sqlite3.connect(uri, uri=True)
        try:
            raw_rows = conn.execute(
                """
                SELECT source_type, text, metadata_json, vector_blob
                FROM rag_chunks
                WHERE collection_name = ?
                """,
                (self.collection_name,),
            ).fetchall()
        finally:
            conn.close()

        if not raw_rows:
            raise RuntimeError(
                "The RAG index does not exist yet. Build it first with:\n"
                "    cd backend && python ingest_rag.py --rebuild"
            )

        parsed: list[tuple[str, str, dict, tuple[float, ...]]] = []
        for source_type, text, metadata_json, vector_blob in raw_rows:
            arr = array("f")
            arr.frombytes(vector_blob)
            try:
                metadata = json.loads(metadata_json)
            except json.JSONDecodeError:
                metadata = {}
            parsed.append((str(source_type), str(text or ""), metadata, tuple(arr)))

        with _CACHE_LOCK:
            _SQLITE_CACHE_KEY = cache_key
            _SQLITE_CACHE_ROWS = parsed
        return parsed

    def search(
        self,
        query_vector: list[float],
        top_k: int | None = None,
        source_type: str | None = None,
    ) -> list[RetrievedChunk]:
        """Return the closest chunks, filtered by a minimum similarity score."""

        limit = top_k or config.TOP_K

        if self._uses_sqlite():
            q_vec = _l2_normalize(query_vector)
            rows = self._load_sqlite_rows()
            hits: list[RetrievedChunk] = []
            for row_source, text, metadata, doc_vec in rows:
                if source_type and row_source != source_type:
                    continue
                score = _cosine_dot(q_vec, doc_vec)
                if score < config.MIN_SCORE:
                    continue
                hits.append(RetrievedChunk(text=text, score=score, metadata=metadata))
            hits.sort(key=lambda hit: hit.score, reverse=True)
            return hits[:limit]

        collection = self._get_collection(create_if_missing=False)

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

        if self._uses_sqlite():
            rows = self._load_sqlite_rows()
            return {
                "count": len(rows),
                "model": self.model,
                "dim": self.dim,
                "collection": self.collection_name,
                "path": str(self.snapshot_file),
            }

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

    if VECTOR_SNAPSHOT_FILE.is_file():
        conn = sqlite3.connect(VECTOR_SNAPSHOT_FILE)
        try:
            _ensure_snapshot_schema(conn)
            conn.execute(
                """
                INSERT INTO index_meta (key, value) VALUES ('active_index', ?)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value
                """,
                (json.dumps(data, separators=(",", ":")),),
            )
            conn.commit()
        finally:
            conn.close()

    return data


def load_active_index() -> dict | None:
    """Read active_index.json, falling back to the SQLite vector snapshot."""

    if ACTIVE_INDEX_FILE.is_file():
        try:
            data = json.loads(ACTIVE_INDEX_FILE.read_text(encoding="utf-8"))
            if isinstance(data, dict) and data.get("model") and data.get("dim"):
                return data
        except (OSError, json.JSONDecodeError):
            pass

    if VECTOR_SNAPSHOT_FILE.is_file():
        try:
            uri = f"file:{VECTOR_SNAPSHOT_FILE.resolve()}?mode=ro"
            conn = sqlite3.connect(uri, uri=True)
            try:
                row = conn.execute(
                    "SELECT value FROM index_meta WHERE key = 'active_index'"
                ).fetchone()
            finally:
                conn.close()
            if row and row[0]:
                data = json.loads(row[0])
                if isinstance(data, dict) and data.get("model") and data.get("dim"):
                    return data
        except (OSError, sqlite3.Error, json.JSONDecodeError):
            pass

    return None
