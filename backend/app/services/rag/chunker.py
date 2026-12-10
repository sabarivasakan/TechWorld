"""
chunker.py — turn long documents into small, searchable pieces.

Embedding models work best on short passages. A whole product page or README
is too long, so this file cuts it into "chunks" of roughly CHUNK_SIZE
characters. Each chunk keeps a little overlap with the previous one so a
sentence that lands on a boundary is not lost.

The two public functions are:

    split_text(text, title)      -> list[str]   (easy to test)
    chunk_document(document)     -> list[Chunk] (used by the ingest step)
"""

import hashlib
import re
from datetime import datetime, timezone

from app.services.rag import config
from app.services.rag.types import Chunk, Document

# Very short pieces ("Yes.", a lone table cell) are not useful search results.
MIN_CHUNK_CHARS = 40

# Matches lines such as "## Shipping" or "# TechWorld".
_HEADING_PATTERN = re.compile(r"^(#{1,6})\s+(.*)$")

# Removes simple HTML tags in case a source ever contains them.
_HTML_TAG_PATTERN = re.compile(r"</?[a-zA-Z][^>]*>")

# Splits on sentence endings OR blank lines/bullet lines.
_SENTENCE_SPLIT_PATTERN = re.compile(r"(?<=[.!?])\s+|\n+")


# ---------------------------------------------------------------------------
# Cleaning and splitting helpers
# ---------------------------------------------------------------------------

def normalize_text(text: str) -> str:
    """Make whitespace predictable before we start cutting."""

    cleaned = text.replace("\r\n", "\n").replace("\r", "\n")
    cleaned = _HTML_TAG_PATTERN.sub(" ", cleaned)
    cleaned = re.sub(r"[ \t]+", " ", cleaned)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return cleaned.strip()


def _split_sections(text: str) -> list[tuple[str, str]]:
    """Split text on markdown headings.

    Returns a list of (heading, body) pairs. The heading keeps its meaning in
    the chunk title, for example "Shipping" inside the store FAQ.
    """

    sections: list[tuple[str, str]] = []
    heading = ""
    body_lines: list[str] = []

    for line in text.split("\n"):
        match = _HEADING_PATTERN.match(line.strip())
        if match:
            # A new heading starts a new section. Save the previous one first.
            if body_lines:
                sections.append((heading, "\n".join(body_lines).strip()))
            heading = match.group(2).strip()
            body_lines = []
        else:
            body_lines.append(line)

    if body_lines:
        sections.append((heading, "\n".join(body_lines).strip()))

    # A document without headings still needs to be indexed.
    return sections or [("", text)]


def _split_sentences(body: str) -> list[str]:
    """Break a section into sentences and list items."""

    pieces = _SENTENCE_SPLIT_PATTERN.split(body)
    return [piece.strip() for piece in pieces if piece.strip()]


def _split_long_text(text: str) -> list[str]:
    """Split one very long sentence by words.

    A "word" longer than one chunk (a base64 string, a very long URL) is cut by
    characters as a last resort so it cannot break the size limit.
    """

    parts: list[str] = []
    current = ""

    for word in text.split():
        if len(word) > config.CHUNK_SIZE:
            if current:
                parts.append(current)
                current = ""
            for start in range(0, len(word), config.CHUNK_SIZE):
                parts.append(word[start:start + config.CHUNK_SIZE])
            continue

        candidate = f"{current} {word}".strip()
        if len(candidate) > config.CHUNK_SIZE and current:
            parts.append(current)
            current = word
        else:
            current = candidate

    if current:
        parts.append(current)
    return parts


def _overlap_tail(text: str) -> str:
    """Return the last CHUNK_OVERLAP characters, starting at a word boundary."""

    if config.CHUNK_OVERLAP == 0 or len(text) <= config.CHUNK_OVERLAP:
        return ""

    tail = text[-config.CHUNK_OVERLAP:]
    first_space = tail.find(" ")
    if first_space != -1:
        tail = tail[first_space + 1:]
    return tail.strip()


def _pack_sentences(sentences: list[str]) -> list[str]:
    """Greedily pack sentences into chunks of at most CHUNK_SIZE characters."""

    chunks: list[str] = []
    buffer = ""

    for sentence in sentences:
        # A table row or URL with no spaces can be longer than one chunk.
        if len(sentence) > config.CHUNK_SIZE:
            if buffer:
                chunks.append(buffer)
                buffer = ""
            word_parts = _split_long_text(sentence)
            chunks.extend(word_parts[:-1])
            buffer = word_parts[-1]
            continue

        if not buffer:
            buffer = sentence
            continue

        if len(buffer) + 1 + len(sentence) <= config.CHUNK_SIZE:
            buffer = f"{buffer} {sentence}"
            continue

        # The buffer is full. Save it, then start the next chunk with a small
        # overlap so context is not lost at the boundary.
        chunks.append(buffer)
        overlap = _overlap_tail(buffer)
        if overlap and len(overlap) + 1 + len(sentence) <= config.CHUNK_SIZE:
            buffer = f"{overlap} {sentence}"
        else:
            buffer = sentence

    if buffer:
        chunks.append(buffer)
    return chunks


def _section_title(document_title: str, heading: str) -> str:
    """Combine the document title and section heading into one clear label."""

    clean_heading = heading.strip()
    if not clean_heading or clean_heading.lower() == document_title.lower():
        return document_title
    return f"{document_title} - {clean_heading}"


# ---------------------------------------------------------------------------
# Public functions
# ---------------------------------------------------------------------------

def chunk_document(document: Document) -> list[Chunk]:
    """Split one document into chunks with deterministic ids and metadata.

    The id is a hash of the source, document id, chunk number and chunk text.
    Running ingestion twice therefore updates the same rows instead of adding
    duplicates.
    """

    text = normalize_text(document.text)
    chunks: list[Chunk] = []

    for heading, body in _split_sections(text):
        title = _section_title(document.title, heading)

        for body_text in _pack_sentences(_split_sentences(body)):
            if len(body_text) < MIN_CHUNK_CHARS:
                continue

            # The title is repeated inside the chunk so a single search result
            # still makes sense to a reader (and to the language model later).
            chunk_text = f"{title}\n\n{body_text}"

            content_hash = hashlib.sha256(
                chunk_text.encode("utf-8")
            ).hexdigest()[:12]
            chunk_index = len(chunks)
            raw_id = (
                f"{document.source}|{document.doc_id}|"
                f"{chunk_index}|{content_hash}"
            )
            chunk_id = hashlib.sha256(raw_id.encode("utf-8")).hexdigest()[:32]

            metadata = {
                "source": document.source,
                "source_type": document.source_type,
                "title": document.title,
                "url": document.url,
                "product_id": document.product_id,
                "category": document.category,
                "chunk_index": chunk_index,
                "content_hash": content_hash,
                "indexed_at": datetime.now(timezone.utc).strftime(
                    "%Y-%m-%dT%H:%M:%SZ"
                ),
            }

            chunks.append(
                Chunk(chunk_id=chunk_id, text=chunk_text, metadata=metadata)
            )

    return chunks


def split_text(text: str, title: str = "Untitled") -> list[str]:
    """Convenience wrapper used by the unit tests and the CLI dry run."""

    preview = Document(
        doc_id="preview",
        title=title,
        text=text,
        source="preview",
        source_type="doc",
    )
    return [chunk.text for chunk in chunk_document(preview)]
