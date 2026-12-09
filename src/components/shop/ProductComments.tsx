import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { MessageSquare, Send, Trash2, UserRound } from 'lucide-react'
import { deleteOwnComment, fetchComments, postComment } from '../../lib/adminApi'
import { getBrowserSessionId } from '../../lib/session'
import { formatDate } from '../../lib/format'
import { useAuth } from '../../store/AuthProvider'
import { useStore } from '../../store/StoreProvider'
import { Button } from '../ui/Button'
import type { Comment } from '../../types'

/**
 * Customer comments on a product page.
 *
 * Reading is public. Writing needs a customer login, and every comment also
 * carries the current browser session id.
 */
export function ProductComments({ slug }: { slug: string }) {
  const { user, token } = useAuth()
  const { pushToast } = useStore()
  const location = useLocation()

  const [comments, setComments] = useState<Comment[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [body, setBody] = useState('')
  const [posting, setPosting] = useState(false)
  const [deletingId, setDeletingId] = useState<number | null>(null)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError(null)

    fetchComments(slug)
      .then((rows) => {
        if (active) setComments(rows)
      })
      .catch((requestError) => {
        if (active) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : 'Could not load comments.',
          )
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [slug])

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!token || !user) return

    const text = body.trim()
    if (text.length < 2) {
      setError('Write at least a couple of words before posting.')
      return
    }

    setPosting(true)
    setError(null)

    try {
      const comment = await postComment(token, slug, text, getBrowserSessionId())
      setComments((current) => [comment, ...current])
      setBody('')
      pushToast('info', 'Comment posted', 'Your note is now on this product page.')
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Could not post your comment. Please try again.',
      )
    } finally {
      setPosting(false)
    }
  }

  async function onDelete(comment: Comment) {
    if (!token) return
    setDeletingId(comment.id)
    setError(null)

    try {
      await deleteOwnComment(token, comment.id)
      setComments((current) => current.filter((item) => item.id !== comment.id))
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Could not delete the comment.',
      )
    } finally {
      setDeletingId(null)
    }
  }

  const signInHref = `/login?next=${encodeURIComponent(location.pathname)}`

  return (
    <section className="comments" aria-labelledby="comments-title">
      <div className="comments__head">
        <div>
          <p className="eyebrow">Customer notes</p>
          <h2 id="comments-title">What owners are saying</h2>
        </div>
        <span className="comments__count">
          <MessageSquare size={15} aria-hidden="true" />
          {comments.length}
        </span>
      </div>

      {user && token ? (
        <form className="comment-form" onSubmit={onSubmit}>
          <label className="comment-form__label" htmlFor="comment-body">
            Your note
          </label>
          <textarea
            id="comment-body"
            rows={3}
            maxLength={1000}
            value={body}
            onChange={(event) => setBody(event.target.value)}
            placeholder={`Share your thoughts, ${user.name.split(' ')[0]}…`}
          />
          <div className="comment-form__foot">
            <p>
              Signed in as <strong>{user.email}</strong>
              <span className="comment-session" title="This browser session id is saved with your comment">
                session {getBrowserSessionId()}
              </span>
            </p>
            <Button type="submit" size="sm" disabled={posting || body.trim().length < 2}>
              {posting ? 'Posting…' : 'Post comment'}
              {posting ? null : <Send size={14} aria-hidden="true" />}
            </Button>
          </div>
        </form>
      ) : (
        <div className="comment-signin">
          <UserRound size={18} aria-hidden="true" />
          <p>Sign in to join the conversation. Browsing stays open to everyone.</p>
          <Button to={signInHref} variant="quiet" size="sm">
            Sign in to comment
          </Button>
        </div>
      )}

      {error ? (
        <p className="auth-form__error" role="alert">
          {error}
        </p>
      ) : null}

      {loading ? (
        <p className="comments__empty">Loading notes…</p>
      ) : comments.length === 0 ? (
        <p className="comments__empty">
          No comments yet. Be the first to add a note about this product.
        </p>
      ) : (
        <ul className="comment-list">
          {comments.map((comment) => (
            <li className="comment" key={comment.id}>
              <span className="comment__avatar" aria-hidden="true">
                {comment.user_name.charAt(0).toUpperCase()}
              </span>
              <div className="comment__main">
                <div className="comment__meta">
                  <strong>{comment.user_name}</strong>
                  <span>{formatDate(comment.created_at)}</span>
                  <span className="comment__session" title="Browser session id">
                    session {comment.session_id}
                  </span>
                  {user?.id === comment.user_id ? (
                    <button
                      type="button"
                      className="comment__delete"
                      onClick={() => onDelete(comment)}
                      disabled={deletingId === comment.id}
                    >
                      <Trash2 size={13} aria-hidden="true" />
                      {deletingId === comment.id ? 'Deleting…' : 'Delete'}
                    </button>
                  ) : null}
                </div>
                <p className="comment__body">{comment.body}</p>
              </div>
            </li>
          ))}
        </ul>
      )}

      {!user ? (
        <p className="comments__note">
          <Link to={signInHref}>Sign in</Link> to post a comment. Guests can read every note.
        </p>
      ) : null}
    </section>
  )
}
