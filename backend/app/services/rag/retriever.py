"""
retriever.py — the "read" half of RAG.

Given a user query, this module:
1. reads which embedding model built the active index,
2. embeds the query with that exact model,
3. asks Chroma for the closest chunks.

Nothing here talks to the language model. Keeping retrieval separate makes it
easy to test search quality on its own.
"""

from app.services.rag.embedder import GeminiEmbedder
from app.services.rag.store import ChromaKnowledgeStore, load_active_index
from app.services.rag.types import RetrievedChunk

_CACHED_INDEX_KEY: tuple[str, int] | None = None
_CACHED_EMBEDDER: GeminiEmbedder | None = None
_CACHED_STORE: ChromaKnowledgeStore | None = None


def _get_retriever_clients(model: str, dim: int) -> tuple[GeminiEmbedder, ChromaKnowledgeStore]:
    """Reuse embedder and Chroma store clients when index config matches."""

    global _CACHED_INDEX_KEY, _CACHED_EMBEDDER, _CACHED_STORE
    key = (model, dim)
    if _CACHED_INDEX_KEY != key or _CACHED_EMBEDDER is None or _CACHED_STORE is None:
        _CACHED_INDEX_KEY = key
        _CACHED_EMBEDDER = GeminiEmbedder(models=[model], dim=dim, model=model)
        _CACHED_STORE = ChromaKnowledgeStore(model=model, dim=dim)
    return _CACHED_EMBEDDER, _CACHED_STORE


def retrieve(
    query: str,
    top_k: int | None = None,
    source_type: str | None = None,
) -> list[RetrievedChunk]:
    """Return the chunks most similar to `query`.

    `source_type` can narrow the search to "product", "review", "doc" or
    "policy". Leave it as None to search everything.
    """

    clean_query = query.strip()
    if not clean_query:
        raise ValueError("The search query cannot be empty.")

    active = load_active_index()
    if not active:
        raise RuntimeError(
            "No RAG index has been built yet. Run:\n"
            "    cd backend && python ingest_rag.py --rebuild"
        )

    model = str(active["model"])
    dim = int(active["dim"])

    # Pass the saved model explicitly so the query uses the same vector space
    # as the stored documents. Do not re-run the model priority list here.
    embedder, store = _get_retriever_clients(model, dim)

    query_vector = embedder.embed_query(clean_query)
    return store.search(
        query_vector,
        top_k=top_k,
        source_type=source_type,
    )


if __name__ == "__main__":
    # Small manual demo. Run from the backend folder after ingesting:
    #     python -m app.services.rag.retriever
    hits = retrieve("gaming laptop under 80000")

    for hit in hits:
        title = hit.metadata.get("title", "Untitled")
        preview = hit.text[:120].replace("\n", " ")
        print(f"{hit.score:.3f}  {title}")
        print(f"        {preview}...")
