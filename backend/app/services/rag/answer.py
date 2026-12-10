"""
answer.py — optional final step: let Gemini answer from retrieved chunks.

Retrieval alone returns passages. This module turns those passages into a
grounded answer with citations. The important rule is that the model may only
use the provided context; otherwise it must say the knowledge base does not
contain the answer. That keeps prices, stock and policies honest.
"""

from app.services.ai_client import run_gemini_text
from app.services.rag.retriever import retrieve

SYSTEM_INSTRUCTION = """You are the TechWorld knowledge assistant.

Answer the customer's question using ONLY the context passages below.

Rules:
1. If the context does not contain the answer, say:
   "I don't have that information in the TechWorld knowledge base."
   Do not guess or invent details.
2. Cite the passage you used with its number in square brackets, for example
   [1] or [2].
3. Never invent prices, stock levels, delivery times or return policies.
4. Reply in short, clear sentences. Use a small bullet list when it helps.
"""

NOT_FOUND = "I don't have that information in the TechWorld knowledge base."


def answer_question(
    question: str,
    top_k: int | None = None,
    source_type: str | None = None,
) -> dict:
    """Retrieve context, ask Gemini, and return the answer plus its sources."""

    hits = retrieve(question, top_k=top_k, source_type=source_type)

    if not hits:
        return {"answer": NOT_FOUND, "sources": []}

    context_blocks: list[str] = []
    sources: list[dict] = []
    seen_sources: set[tuple[str, str]] = set()

    for number, hit in enumerate(hits, start=1):
        title = str(hit.metadata.get("title", "Untitled"))
        url = str(hit.metadata.get("url", ""))

        context_blocks.append(f"[{number}] {title}\n{hit.text}")

        # Several chunks often come from the same document. Show that document
        # only once in the sources list, keeping its best score.
        source_key = (title, url)
        if source_key not in seen_sources:
            seen_sources.add(source_key)
            sources.append(
                {
                    "title": title,
                    "url": url,
                    "score": round(hit.score, 4),
                }
            )

    prompt = (
        f"Question: {question.strip()}\n\n"
        "Context passages:\n\n"
        + "\n\n".join(context_blocks)
    )

    result = run_gemini_text(
        system_instruction=SYSTEM_INSTRUCTION,
        user_prompt=prompt,
        temperature=0.2,
    )

    if not result.ok:
        # The vector search still worked, so return the best passages instead
        # of an empty screen. The wording makes the fallback obvious.
        print(f"[rag] answer fallback: {result.mode}")
        passages = "\n\n".join(
            f"[{number}] {hit.text}"
            for number, hit in enumerate(hits, start=1)
        )
        return {
            "answer": (
                "The language model is unavailable right now, so here are the "
                "closest passages from the TechWorld knowledge base:\n\n"
                + passages
            ),
            "sources": sources,
        }

    return {"answer": result.text, "sources": sources}
