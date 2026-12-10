import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  MessageSquare,
  Search,
  Trash2,
} from 'lucide-react'
import { AdminConfirmDialog } from '../../components/admin/AdminConfirmDialog'
import {
  AdminEmptyState,
  AdminFeedback,
  AdminLoadingState,
} from '../../components/admin/AdminFeedback'
import {
  deleteAdminComment,
  fetchAdminComments,
} from '../../lib/adminApi'
import { formatDate } from '../../lib/format'
import { useAdminAuth } from '../../store/AdminAuthProvider'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import type { AdminComment } from '../../types'

type CommentFilter = 'all' | 'reviews' | 'live'

function isCatalogReview(comment: AdminComment): boolean {
  return (
    comment.session_id.startsWith('cust-rev-') ||
    comment.session_id.startsWith('demo-review-')
  )
}

export function AdminComments() {
  useDocumentTitle('Admin comments')
  const { token } = useAdminAuth()
  const [searchParams, setSearchParams] = useSearchParams()

  const activeFilter = (searchParams.get('origin') as CommentFilter) || 'all'
  const query = searchParams.get('q') || ''

  const [comments, setComments] = useState<AdminComment[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [deleteCandidate, setDeleteCandidate] = useState<AdminComment | null>(null)

  function updateParam(key: string, value: string) {
    const next = new URLSearchParams(searchParams)
    if (!value || value === 'all') next.delete(key)
    else next.set(key, value)
    setSearchParams(next, { replace: true })
  }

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

  const counts = useMemo(() => {
    let reviewCount = 0
    let liveCount = 0
    for (const c of comments) {
      if (isCatalogReview(c)) reviewCount += 1
      else liveCount += 1
    }
    return { all: comments.length, reviewCount, liveCount }
  }, [comments])

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return comments.filter((comment) => {
      const reviewEntry = isCatalogReview(comment)
      if (activeFilter === 'reviews' && !reviewEntry) return false
      if (activeFilter === 'live' && reviewEntry) return false
      if (!needle) return true
      return `${comment.user_name} ${comment.product_name} ${comment.body} ${comment.session_id}`
        .toLowerCase()
        .includes(needle)
    })
  }, [comments, activeFilter, query])

  async function confirmDeleteComment() {
    if (!token || !deleteCandidate) return
    const target = deleteCandidate
    setBusyId(target.id)
    setError(null)
    setNotice(null)

    try {
      await deleteAdminComment(token, target.id)
      setComments((current) => current.filter((item) => item.id !== target.id))
      setNotice(`Deleted note by ${target.user_name} on ${target.product_name}.`)
      setDeleteCandidate(null)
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
          <h1>Comments & Reviews</h1>
          <p className="admin-page__lede">
            Moderate product reviews alongside shopper notes posted from product pages.
          </p>
        </div>

        <div className="admin-head-stats">
          <div className="admin-head-stat">
            <span>Total entries</span>
            <strong className="admin-mono">{comments.length}</strong>
          </div>
          <div className="admin-head-stat">
            <span>Shopper notes</span>
            <strong className="admin-mono">{counts.liveCount}</strong>
          </div>
        </div>
      </div>

      <AdminFeedback
        error={error}
        notice={notice}
        onClearError={() => setError(null)}
        onClearNotice={() => setNotice(null)}
      />

      <section className="admin-surface" aria-label="Filter comments">
        <div className="admin-toolbar">
          <div className="admin-filter-tabs" role="tablist" aria-label="Filter comments by type">
            {(
              [
                ['all', `All (${counts.all})`],
                ['live', `Shopper notes (${counts.liveCount})`],
                ['reviews', `Product reviews (${counts.reviewCount})`],
              ] as Array<[CommentFilter, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={activeFilter === key}
                className={`admin-filter-tab${activeFilter === key ? ' is-active' : ''}`}
                onClick={() => updateParam('origin', key)}
              >
                {label}
              </button>
            ))}
          </div>

          <label className="admin-search">
            <Search size={15} aria-hidden="true" />
            <input
              value={query}
              onChange={(event) => updateParam('q', event.target.value)}
              placeholder="Search reviewer, product, or text…"
              aria-label="Search comments"
            />
          </label>
        </div>
      </section>

      {loading ? (
        <AdminLoadingState label="Loading product reviews and comments…" />
      ) : visible.length === 0 ? (
        <AdminEmptyState
          icon={MessageSquare}
          title={comments.length === 0 ? 'No comments yet' : 'No comments match filter'}
          detail="Try clearing your search term or switching between Shopper notes and Product reviews."
        />
      ) : (
        <div className="admin-comments">
          {visible.map((comment) => {
            const reviewEntry = isCatalogReview(comment)
            return (
              <article className="admin-comment" key={comment.id}>
                <header className="admin-comment__head">
                  <div className="admin-comment__who">
                    <span className="admin-avatar" aria-hidden="true">
                      {comment.user_name.charAt(0).toUpperCase()}
                    </span>
                    <div>
                      <div className="admin-comment__author-row">
                        <span className="admin-table__primary">{comment.user_name}</span>
                        <span className={`admin-pill ${reviewEntry ? 'admin-pill--neutral' : 'admin-pill--active'}`}>
                          {reviewEntry ? 'Product review' : 'Customer note'}
                        </span>
                      </div>
                      <p className="admin-table__secondary">
                        <Link
                          to={`/product/${comment.product_slug}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="admin-comment__product-link"
                        >
                          {comment.product_name}
                        </Link>
                        {' · '}
                        <span className="admin-mono">{formatDate(comment.created_at)}</span>
                      </p>
                    </div>
                  </div>

                  <div className="admin-comment__tools">
                    <span className="admin-session-chip admin-mono" title="Browser session id">
                      session {comment.session_id}
                    </span>
                    <button
                      type="button"
                      className="admin-icon-btn admin-icon-btn--danger"
                      onClick={() => setDeleteCandidate(comment)}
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
            )
          })}
        </div>
      )}

      <AdminConfirmDialog
        open={Boolean(deleteCandidate)}
        title={`Delete comment by ${deleteCandidate?.user_name ?? ''}?`}
        description={`This removes the note on “${deleteCandidate?.product_name ?? ''}” from the storefront product page immediately.`}
        consequence="Deleted comments are permanently removed from the store catalogue."
        confirmLabel="Delete comment"
        tone="danger"
        busy={Boolean(deleteCandidate && busyId === deleteCandidate.id)}
        onConfirm={() => void confirmDeleteComment()}
        onCancel={() => setDeleteCandidate(null)}
      />
    </div>
  )
}
