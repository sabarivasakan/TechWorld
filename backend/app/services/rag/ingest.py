"""
ingest.py — build the RAG index from all public TechWorld sources.

This is the "write" half of RAG. The flow is deliberately linear:

    load documents -> chunk them -> embed chunks -> upsert into Chroma

Run it through `backend/ingest_rag.py`, for example:

    cd backend
    python ingest_rag.py --rebuild

Ingestion is a separate command (not part of FastAPI startup) because embedding
hundreds of chunks costs API quota. You normally only run it when the source
files change.
"""

from app.services.rag import config
from app.services.rag.chunker import chunk_document
from app.services.rag.embedder import GeminiEmbedder
from app.services.rag.loaders import (
    load_docs,
    load_policies,
    load_products,
    load_reviews,
)
from app.services.rag.store import ChromaKnowledgeStore, save_active_index
from app.services.rag.types import Chunk, Document

# The CLI names map to the loader functions.
LOADERS = {
    "products": load_products,
    "reviews": load_reviews,
    "docs": load_docs,
    "policies": load_policies,
}


def build_index(
    rebuild: bool = False,
    only: list[str] | None = None,
    dry_run: bool = False,
) -> dict:
    """Load, chunk and embed the knowledge base.

    Args:
        rebuild: delete the current collection first.
        only: optional list such as ["products", "reviews"].
        dry_run: stop after chunking; no API key or Chroma write is needed.
    """

    source_names = only or list(LOADERS)
    documents = _load_documents(source_names)

    if not documents:
        raise RuntimeError(
            "No documents were found. Check that the catalogue files exist "
            "and that the SQLite database has been created."
        )

    chunks = _chunk_documents(documents)
    _print_summary(documents, chunks)

    if dry_run:
        print("[rag] dry run: stopping before embedding")
        return {
            "documents": len(documents),
            "chunks": len(chunks),
            "dry_run": True,
        }

    embedder = GeminiEmbedder()
    model = embedder.pick_model()

    store = ChromaKnowledgeStore(model=model)

    # Check the existing collection first so a model mismatch fails BEFORE we
    # spend embedding quota. The old index is only deleted after the new
    # vectors are ready.
    store.prepare(rebuild=False)

    vectors = embedder.embed_documents([chunk.text for chunk in chunks])

    if rebuild:
        store.prepare(rebuild=True)
    written = store.upsert_chunks(chunks, vectors)
    store.export_sqlite_snapshot()
    save_active_index(model, store.dim, store.collection_name)

    print(
        f"[rag] done: {written} chunks in {store.collection_name} "
        f"using {model} ({store.dim} dimensions)"
    )
    return {
        "documents": len(documents),
        "chunks": written,
        "model": model,
        "dim": store.dim,
        "collection": store.collection_name,
        "dry_run": False,
    }


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _load_documents(source_names: list[str]) -> list[Document]:
    """Run the requested loaders, skipping a source that is unavailable."""

    documents: list[Document] = []

    for name in source_names:
        loader = LOADERS.get(name)
        if loader is None:
            raise ValueError(
                f"Unknown source {name!r}. Choose from: {', '.join(LOADERS)}."
            )

        try:
            loaded = loader()
        except Exception as exc:  # noqa: BLE001 - keep going with other sources
            print(f"[rag] skipped {name}: {type(exc).__name__}: {exc}")
            continue

        print(f"[rag] loaded {len(loaded):>4} documents from {name}")
        documents.extend(loaded)

    return documents


def _chunk_documents(documents: list[Document]) -> list[Chunk]:
    """Chunk every document and remove accidental duplicates by id."""

    unique: dict[str, Chunk] = {}

    for document in documents:
        for chunk in chunk_document(document):
            # If two sources produce an identical chunk, the first one wins.
            unique.setdefault(chunk.chunk_id, chunk)

    return list(unique.values())


def _print_summary(documents: list[Document], chunks: list[Chunk]) -> None:
    """Print a short table so the learner can see what was indexed."""

    document_counts: dict[str, int] = {}
    for document in documents:
        document_counts[document.source_type] = (
            document_counts.get(document.source_type, 0) + 1
        )

    chunk_counts: dict[str, int] = {}
    for chunk in chunks:
        source_type = str(chunk.metadata.get("source_type", "unknown"))
        chunk_counts[source_type] = chunk_counts.get(source_type, 0) + 1

    print("[rag] source summary:")
    for source_type in sorted(document_counts):
        print(
            f"       {source_type:<10} "
            f"{document_counts[source_type]:>4} documents, "
            f"{chunk_counts.get(source_type, 0):>4} chunks"
        )
    print(f"[rag] total: {len(documents)} documents, {len(chunks)} chunks")
