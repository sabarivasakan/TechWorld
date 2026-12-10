"""
types.py — the three small data shapes used by the RAG pipeline.

Think of the pipeline as a factory line:

    Document  ->  Chunk  ->  RetrievedChunk
    (a file)      (a piece     (a search
                   of text)     result)

A "document" is one whole product, review page or markdown file.
A "chunk" is one piece small enough to embed and search.
A "retrieved chunk" is a chunk that came back from Chroma with a score.
"""

from dataclasses import dataclass, field


# Chroma only stores simple values in metadata. This alias documents that rule
# and keeps the annotations short.
Metadata = dict[str, str | int | float | bool]


@dataclass
class Document:
    """One readable source, before it is split into chunks."""

    doc_id: str
    title: str
    text: str
    source: str
    source_type: str  # "product" | "review" | "doc" | "policy"
    url: str = ""
    product_id: str = ""
    category: str = ""


@dataclass
class Chunk:
    """One searchable piece of a document."""

    chunk_id: str
    text: str
    metadata: Metadata = field(default_factory=dict)


@dataclass
class RetrievedChunk:
    """A chunk returned by a similarity search, with a 0-1 score."""

    text: str
    score: float
    metadata: Metadata = field(default_factory=dict)
