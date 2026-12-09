"""
comments.py — customer comments on products.

Anyone can READ the comments, but only a signed-in customer can WRITE one.
Every comment also stores the browser `session_id` sent by the frontend.
The admin console shows that id so support can recognise a visit.

Routes:
    GET    /api/products/{slug}/comments
    POST   /api/products/{slug}/comments   (login required)
    DELETE /api/comments/{comment_id}      (author only)
"""

import sqlite3

from fastapi import APIRouter, Depends, HTTPException, status

from app.database import get_db
from app.dependencies import get_current_user
from app.schemas import CommentCreateRequest

router = APIRouter(prefix="/api", tags=["comments"])


def _comment_dict(row: sqlite3.Row) -> dict:
    """Turn a joined comment row into the JSON shape the frontend uses."""

    return {
        "id": row["id"],
        "product_id": row["product_id"],
        "user_id": row["user_id"],
        "user_name": row["user_name"],
        "session_id": row["session_id"],
        "body": row["body"],
        "created_at": row["created_at"],
    }


def _find_product(db: sqlite3.Connection, slug: str) -> sqlite3.Row:
    """Look a product up by slug or stop with a friendly 404."""

    product = db.execute(
        "SELECT id, name FROM products WHERE slug = ?",
        (slug,),
    ).fetchone()

    if product is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Product not found.",
        )

    return product


@router.get("/products/{slug}/comments")
def list_comments(slug: str, db: sqlite3.Connection = Depends(get_db)):
    """Return every comment for one product, newest first."""

    product = _find_product(db, slug)

    rows = db.execute(
        """
        SELECT comments.*, users.name AS user_name
        FROM comments
        JOIN users ON users.id = comments.user_id
        WHERE comments.product_id = ?
        ORDER BY comments.id DESC
        """,
        (product["id"],),
    ).fetchall()

    return [_comment_dict(row) for row in rows]


@router.post(
    "/products/{slug}/comments",
    status_code=status.HTTP_201_CREATED,
)
def create_comment(
    slug: str,
    payload: CommentCreateRequest,
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    """Add a comment as the signed-in customer."""

    product = _find_product(db, slug)

    cursor = db.execute(
        """
        INSERT INTO comments (product_id, user_id, session_id, body)
        VALUES (?, ?, ?, ?)
        """,
        (product["id"], user["id"], payload.session_id, payload.body),
    )
    db.commit()

    row = db.execute(
        """
        SELECT comments.*, users.name AS user_name
        FROM comments
        JOIN users ON users.id = comments.user_id
        WHERE comments.id = ?
        """,
        (cursor.lastrowid,),
    ).fetchone()

    return _comment_dict(row)


@router.delete("/comments/{comment_id}")
def delete_comment(
    comment_id: int,
    user: sqlite3.Row = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    """Delete one of your own comments."""

    comment = db.execute(
        "SELECT user_id FROM comments WHERE id = ?",
        (comment_id,),
    ).fetchone()

    if comment is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Comment not found.",
        )

    if comment["user_id"] != user["id"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only delete your own comments.",
        )

    db.execute("DELETE FROM comments WHERE id = ?", (comment_id,))
    db.commit()

    return {"message": "Comment deleted."}
