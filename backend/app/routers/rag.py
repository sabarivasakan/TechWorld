"""
rag.py — read-only endpoints for the RAG knowledge base.

Routes:
    GET  /api/rag/status
    POST /api/rag/search
    POST /api/rag/ask

These routes are thin on purpose: validation lives in `schemas.py`, searching
in `services/rag/retriever.py`, and answering in `services/rag/answer.py`.
"""

from fastapi import APIRouter, HTTPException

from app.schemas import (
    RagAskRequest,
    RagAskResponse,
    RagSearchRequest,
    RagSearchResult,
)
from app.services.rag.answer import answer_question
from app.services.rag.retriever import retrieve
from app.services.rag.store import ChromaKnowledgeStore, load_active_index

router = APIRouter(prefix="/api", tags=["rag"])


@router.get("/rag/status")
def rag_status():
    """Show what is in the current vector index."""

    active = load_active_index()
    if not active:
        raise HTTPException(
            status_code=503,
            detail=(
                "No RAG index has been built yet. Run "
                "`cd backend && python ingest_rag.py --rebuild`."
            ),
        )

    store = ChromaKnowledgeStore(
        model=str(active["model"]),
        dim=int(active["dim"]),
    )

    try:
        return store.stats()
    except Exception as exc:  # noqa: BLE001 - report a clean 503
        print(f"[rag] status error: {type(exc).__name__}")
        raise HTTPException(
            status_code=503,
            detail="The RAG index is unavailable. Rebuild it and try again.",
        ) from exc


@router.post("/rag/search", response_model=list[RagSearchResult])
def rag_search(request: RagSearchRequest):
    """Return the knowledge-base chunks closest to the query."""

    try:
        hits = retrieve(
            request.query,
            top_k=request.top_k,
            source_type=request.source_type,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:  # noqa: BLE001 - Chroma/network problems
        print(f"[rag] search error: {type(exc).__name__}")
        raise HTTPException(
            status_code=503,
            detail="The RAG search service is temporarily unavailable.",
        ) from exc

    return [
        RagSearchResult(
            text=hit.text,
            score=round(hit.score, 4),
            metadata=hit.metadata,
        )
        for hit in hits
    ]


@router.post("/rag/ask", response_model=RagAskResponse)
def rag_ask(request: RagAskRequest):
    """Retrieve context and ask Gemini for a grounded, cited answer."""

    try:
        result = answer_question(request.question, top_k=request.top_k)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:  # noqa: BLE001 - Chroma/network problems
        print(f"[rag] ask error: {type(exc).__name__}")
        raise HTTPException(
            status_code=503,
            detail="The RAG answer service is temporarily unavailable.",
        ) from exc

    return RagAskResponse(**result)
