import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  CheckCircle2,
  LoaderCircle,
  MessageSquare,
  Trash2,
} from 'lucide-react'
import {
  deleteAdminComment,
  fetchAdminComments,
} from '../../lib/adminApi'
import { formatDate } from '../../lib/format'
import { useAdminAuth } from '../../store/AdminAuthProvider'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import type { AdminComment } from '../../types'

export function AdminComments() {
  useDocumentTitle('Admin comments')
  const { token } = useAdminAuth()

  const [comments, setComments] = useState<AdminComment[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)

  useEffect(() => {
    if (!token) return
    let active = true
    setLoading(true)

    fetchAdminComments(token)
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
  }, [token])

  async function removeComment(comment: AdminComment) {
    if (!token) return
    if (!window.confirm('Delete this comment from the storefront?')) return

    setBusyId(comment.id)
    setError(null)

    try {
      await deleteAdminComment(token, comment.id)
      setComments((current) => current.filter((item) => item.id !== comment.id))
      setNotice('Comment deleted.')
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : 'Could not delete the comment.',
      )
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="admin-page">
      <div className="admin-page__head">
        <div>
          <p className="admin-eyebrow">Community</p>
          <h1>Comments</h1>
          <p className="admin-page__lede">
            Signed-in customers can leave notes on product pages. Each comment stores the
            browser session id so two visits can be told apart.
          </p>
        </div>
        <div className="admin-head-meta">
          <span>
            <strong>{comments.length}</strong> comments
          </span>
        </div>
      </div>

      {error ? (
        <p className="admin-form-error" role="alert">
          <AlertTriangle size={15} aria-hidden="true" /> {error}
        </p>
      ) : null}

      {notice ? (
        <p className="admin-notice" role="status">
          <CheckCircle2 size={15} aria-hidden="true" /> {notice}
        </p>
      ) : null}

      {loading ? (
        <div className="admin-loading admin-loading--inline">
          <LoaderCircle className="spin" size={20} aria-hidden="true" />
          <p>Loading comments…</p>
        </div>
      ) : comments.length === 0 ? (
        <div className="admin-card admin-empty-card">
          <MessageSquare size={26} aria-hidden="true" />
          <h2>No comments yet</h2>
          <p>Customer notes from product pages will appear here.</p>
        </div>
      ) : (
        <div className="admin-comments">
          {comments.map((comment) => (
            <article className="admin-comment" key={comment.id}>
              <header className="admin-comment__head">
                <div className="admin-comment__who">
                  <span className="admin-avatar" aria-hidden="true">
                    {comment.user_name.charAt(0).toUpperCase()}
                  </span>
                  <div>
                    <p className="admin-table__strong">{comment.user_name}</p>
                    <p className="admin-table__sub">
                      <Link to={`/product/${comment.product_slug}`}>{comment.product_name}</Link>
                      {' · '}
                      {formatDate(comment.created_at)}
                    </p>
                  </div>
                </div>

                <div className="admin-comment__tools">
                  <span className="admin-session-chip" title="Browser session id">
                    session {comment.session_id}
                  </span>
                  <button
                    type="button"
                    className="admin-icon-btn admin-icon-btn--danger"
                    onClick={() => removeComment(comment)}
                    disabled={busyId === comment.id}
                    title="Delete comment"
                    aria-label={`Delete comment by ${comment.user_name}`}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                </div>
              </header>

              <p className="admin-comment__body">{comment.body}</p>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
