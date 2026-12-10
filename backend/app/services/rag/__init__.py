"""
rag — TechWorld's retrieval-augmented generation package.

The pipeline is split into small files so each step is easy to read:

    config.py    settings from environment variables
    types.py     Document, Chunk and RetrievedChunk data classes
    chunker.py   split long text into searchable pieces
    loaders.py   read products, reviews, project docs and policies
    embedder.py  turn text into Gemini vectors
    store.py     save and search vectors in ChromaDB
    ingest.py    the "build the index" flow
    retriever.py the "search the index" flow
    answer.py    optional Gemini answer with citations

Typical use from Python:

    from app.services.rag.ingest import build_index
    from app.services.rag.retriever import retrieve
    from app.services.rag.answer import answer_question
"""
