import { useEffect, useState, type FormEvent } from 'react'
import { useLocation } from 'react-router-dom'
import { MessageSquare, Trash2 } from 'lucide-react'
import type { Comment as ProductComment } from '../../types'
import { ApiError, apiRequest } from '../../lib/api'
import { formatDate } from '../../lib/format'
import { getBrowserSessionId } from '../../lib/session'
import { useAuth } from '../../store/AuthProvider'
import { useStore } from '../../store/StoreProvider'
import { Button } from '../ui/Button'

export function ProductComments({ slug }: { slug: string }) {
  const { user, token } = useAuth()
  const { pushToast } = useStore()
  const location = useLocation()

  const [comments, setComments] = useState<ProductComment[]>([])
  const [showAll, setShowAll] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [body, setBody] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setLoadError(null)
    setShowAll(false)

    apiRequest<ProductComment[]>(`/api/products/${encodeURIComponent(slug)}/comments`)
      .then((rows) => {
        if (!cancelled) setComments(rows)
      })
      .catch(() => {
        if (!cancelled) setLoadError('Could not load customer reviews.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [slug])

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!token) return
    const text = body.trim()
    if (text.length < 2) {
      setFormError('Please write a short note before submitting.')
      return
    }
    setFormError(null)
    setSubmitting(true)

    try {
      const created = await apiRequest<ProductComment>(
        `/api/products/${encodeURIComponent(slug)}/comments`,
        {
          method: 'POST',
          token,
          body: { body: text, session_id: getBrowserSessionId() },
        },
      )
      setComments((prev) => [created, ...prev])
      setBody('')
      pushToast('info', 'Review added', 'Your feedback is now posted on this product page.')
    } catch (error) {
      setFormError(
        error instanceof ApiError ? error.message : 'Unable to save review right now.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  async function onDelete(commentId: number) {
    if (!token) return
    try {
      await apiRequest(`/api/comments/${commentId}`, { method: 'DELETE', token })
      setComments((prev) => prev.filter((c) => c.id !== commentId))
    } catch {
      pushToast('info', 'Delete failed', 'Could not remove that review.')
    }
  }

  return (
    <section className="comments" aria-labelledby="comments-heading">
      <div className="comments__head">
        <div>
          <p className="eyebrow">
            <MessageSquare size={14} aria-hidden="true" />
            <span>Product Reviews</span>
          </p>
          <h2 id="comments-heading" style={{ marginTop: 6, fontSize: '1.22rem' }}>
            Customer reviews &amp; notes
          </h2>
          <p className="comments__note">
            Real-world feedback, setup experiences, and notes from TechWorld customers.
          </p>
        </div>
        <span className="comments__count">
          {comments.length} {comments.length === 1 ? 'review' : 'reviews'}
        </span>
      </div>

      {user ? (
        <form className="comment-form" onSubmit={onSubmit}>
          <label className="comment-form__label" htmlFor="comment-body">
            Write a review as {user.name}
          </label>
          <textarea
            id="comment-body"
            placeholder="Share your experience with this hardware…"
            value={body}
            onChange={(event) => {
              setBody(event.target.value)
              if (formError) setFormError(null)
            }}
            maxLength={500}
            required
          />
          {formError ? <p className="field__error" role="alert">{formError}</p> : null}
          <div className="comment-form__foot">
            <span className="comment-session">Session {getBrowserSessionId()}</span>
            <Button type="submit" size="sm" variant="primary" disabled={submitting}>
              {submitting ? 'Posting…' : 'Post review'}
            </Button>
          </div>
        </form>
      ) : (
        <div className="comment-signin">
          <p style={{ fontSize: '0.88rem', color: 'var(--muted)' }}>
            Sign in with your customer account to share a review on this product.
          </p>
          <div>
            <Button
              to={`/login?next=${encodeURIComponent(location.pathname)}`}
              size="sm"
              variant="quiet"
            >
              Sign in to write a review
            </Button>
          </div>
        </div>
      )}

      {loading ? (
        <p className="comments__empty">Loading reviews…</p>
      ) : loadError ? (
        <p className="comments__empty">{loadError}</p>
      ) : comments.length === 0 ? (
        <p className="comments__empty">
          No customer reviews posted for this model yet. Refer to the TechWorld Product Insight above for verified specifications and tradeoffs.
        </p>
      ) : (
        <>
          <ul className="comment-list">
            {(showAll ? comments : comments.slice(0, 5)).map((comment) => {
              const isProductReview =
                comment.session_id.startsWith('cust-rev-') ||
                comment.session_id.startsWith('demo-review-')
              return (
                <li key={comment.id} className="comment">
                  <span className="comment__avatar" aria-hidden="true">
                    {comment.user_name.slice(0, 1).toUpperCase()}
                  </span>
                  <div className="comment__main">
                    <div className="comment__meta">
                      <strong>{comment.user_name}</strong>
                      <span>{formatDate(comment.created_at)}</span>
                      <span className="badge">
                        {isProductReview ? 'Customer review' : 'Customer note'}
                      </span>
                      {user && user.id === comment.user_id ? (
                        <button
                          type="button"
                          className="comment__delete"
                          onClick={() => void onDelete(comment.id)}
                        >
                          <Trash2 size={13} style={{ display: 'inline', verticalAlign: 'middle' }} aria-hidden="true" />{' '}
                          Delete
                        </button>
                      ) : null}
                    </div>
                    <p>{comment.body}</p>
                  </div>
                </li>
              )
            })}
          </ul>
          {comments.length > 5 ? (
            <div style={{ marginTop: 14 }}>
              <Button
                type="button"
                size="sm"
                variant="quiet"
                onClick={() => setShowAll((prev) => !prev)}
              >
                {showAll ? 'Show fewer reviews' : `Show all ${comments.length} reviews`}
              </Button>
            </div>
          ) : null}
        </>
      )}
    </section>
  )
}
