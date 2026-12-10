"""
ingest_rag.py — build the RAG knowledge base from the command line.

Run it from the `backend/` folder:

    python ingest_rag.py --rebuild

Useful options:

    --rebuild          delete the old index and start fresh
    --only products    index only one source (repeatable)
    --dry-run          chunk the sources but do not call Gemini or Chroma

Ingestion is a separate command instead of startup code because embedding
hundreds of chunks uses API quota. Rerun it only when the source files change.
"""

import argparse
import sys

from app.services.rag.ingest import LOADERS, build_index


def _parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Build the TechWorld RAG knowledge base."
    )
    parser.add_argument(
        "--rebuild",
        action="store_true",
        help="delete the current Chroma collection before indexing",
    )
    parser.add_argument(
        "--only",
        action="append",
        choices=sorted(LOADERS),
        help="index only this source (can be repeated)",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="load and chunk the sources without embedding anything",
    )
    return parser.parse_args()


def main() -> int:
    args = _parse_args()

    try:
        build_index(
            rebuild=args.rebuild,
            only=args.only,
            dry_run=args.dry_run,
        )
    except (RuntimeError, ValueError) as exc:
        print(f"[rag] error: {exc}")
        return 1

    return 0


if __name__ == "__main__":
    sys.exit(main())
