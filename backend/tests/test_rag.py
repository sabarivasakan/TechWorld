"""
test_rag.py — fast tests for the RAG pieces that do not need the internet.

The chunker is pure logic, so it can be tested directly. The store test uses a
temporary Chroma folder and hand-written vectors, so no Gemini key is needed.
"""

from app.services.rag import config
from app.services.rag.chunker import chunk_document, split_text
from app.services.rag.embedder import GeminiEmbedder
from app.services.rag.store import ChromaKnowledgeStore
from app.services.rag.types import Chunk, Document


# ---------------------------------------------------------------------------
# Chunker
# ---------------------------------------------------------------------------

def test_split_text_adds_a_title_and_respects_the_size_limit():
    body = " ".join(
        f"Sentence {number} is about laptops and useful specifications."
        for number in range(80)
    )
    text = f"## Specifications\n\n{body}\n\n## Warranty\n\nOne year of coverage."

    chunks = split_text(text, "Demo product")

    assert chunks, "the chunker should return at least one chunk"
    assert all(chunk.startswith("Demo product") for chunk in chunks)
    assert all(
        len(chunk) <= config.CHUNK_SIZE + 200 for chunk in chunks
    ), "chunks should stay close to the configured size"


def test_chunk_ids_are_stable_between_runs():
    document = Document(
        doc_id="p01",
        title="Demo product",
        text="## Overview\n\nA short description for the test.",
        source="test.json",
        source_type="product",
    )

    first = chunk_document(document)
    second = chunk_document(document)

    assert [chunk.chunk_id for chunk in first] == [
        chunk.chunk_id for chunk in second
    ]


def test_very_long_words_are_split_without_losing_text():
    long_word = "x" * (config.CHUNK_SIZE * 2)
    chunks = split_text(f"## Big\n\n{long_word}", "Demo")

    assert len(chunks) >= 2
    joined = "".join(chunks)
    assert joined.count("x") == len(long_word)


# ---------------------------------------------------------------------------
# Embedder (fake client, no network)
# ---------------------------------------------------------------------------

def test_embed_batch_wraps_each_text_in_its_own_content(monkeypatch):
    embedder = GeminiEmbedder(
        models=["fake-model"],
        dim=2,
        model="fake-model",
    )
    captured: dict = {}

    class FakeModels:
        def embed_content(self, *, model, contents, config):
            captured["contents"] = contents

            class Item:
                values = [1.0, 0.0]

            class Response:
                embeddings = [Item() for _ in contents]

            return Response()

    class FakeClient:
        models = FakeModels()

    monkeypatch.setattr(embedder, "_get_client", lambda: FakeClient())

    vectors = embedder._embed_batch(
        ["one", "two", "three"], "RETRIEVAL_DOCUMENT", "fake-model"
    )

    assert len(vectors) == 3
    assert len(captured["contents"]) == 3
    assert all(len(content.parts) == 1 for content in captured["contents"])


# ---------------------------------------------------------------------------
# Chroma store
# ---------------------------------------------------------------------------

def test_store_round_trip_and_source_filter(tmp_path):
    store = ChromaKnowledgeStore(
        model="test-model",
        dim=3,
        chroma_dir=tmp_path,
    )
    store.prepare(rebuild=True)

    chunks = [
        Chunk(
            chunk_id="product-a",
            text="gaming laptop",
            metadata={"source_type": "product", "title": "Laptop A"},
        ),
        Chunk(
            chunk_id="product-b",
            text="office chair",
            metadata={"source_type": "product", "title": "Chair B"},
        ),
        Chunk(
            chunk_id="policy-c",
            text="shipping policy",
            metadata={"source_type": "policy", "title": "Shipping"},
        ),
    ]
    vectors = [
        [1.0, 0.0, 0.0],
        [0.0, 1.0, 0.0],
        [1.0, 0.0, 0.0],
    ]

    written = store.upsert_chunks(chunks, vectors)
    assert written == 3

    hits = store.search([1.0, 0.0, 0.0], top_k=5)
    texts = {hit.text for hit in hits}

    assert "gaming laptop" in texts
    assert "shipping policy" in texts
    assert "office chair" not in texts, "the low score should be filtered out"

    product_hits = store.search(
        [1.0, 0.0, 0.0], top_k=5, source_type="product"
    )
    assert len(product_hits) == 1
    assert product_hits[0].text == "gaming laptop"

    stats = store.stats()
    assert stats["count"] == 3
    assert stats["model"] == "test-model"
    assert stats["dim"] == 3
