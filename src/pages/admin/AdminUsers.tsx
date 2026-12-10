import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Ban,
  CheckCircle2,
  Search,
  Trash2,
  Users,
} from 'lucide-react'
import { AdminConfirmDialog } from '../../components/admin/AdminConfirmDialog'
import {
  AdminEmptyState,
  AdminFeedback,
  AdminLoadingState,
} from '../../components/admin/AdminFeedback'
import {
  deleteAdminUser,
  fetchAdminUsers,
  setUserBanned,
} from '../../lib/adminApi'
import { formatDate, formatPrice } from '../../lib/format'
import { useAdminAuth } from '../../store/AdminAuthProvider'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import type { AdminUser } from '../../types'

type UserFilter = 'all' | 'active' | 'banned' | 'buyers'

type PendingUserAction =
  | { type: 'ban'; user: AdminUser }
  | { type: 'delete'; user: AdminUser }
  | null

export function AdminUsers() {
  useDocumentTitle('Admin customers')
  const { token } = useAdminAuth()
  const [searchParams, setSearchParams] = useSearchParams()

  const activeFilter = (searchParams.get('filter') as UserFilter) || 'all'
  const query = searchParams.get('q') || ''

  const [users, setUsers] = useState<AdminUser[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [pendingAction, setPendingAction] = useState<PendingUserAction>(null)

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

    fetchAdminUsers(token)
      .then((rows) => {
        if (active) setUsers(rows)
      })
      .catch((requestError) => {
        if (active) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : 'Could not load customer accounts.',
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
    let activeCount = 0
    let bannedCount = 0
    let buyersCount = 0
    let totalSpent = 0
    for (const u of users) {
      if (u.is_banned) bannedCount += 1
      else activeCount += 1
      if (u.order_count > 0) buyersCount += 1
      totalSpent += u.spent
    }
    return { all: users.length, activeCount, bannedCount, buyersCount, totalSpent }
  }, [users])

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return users.filter((user) => {
      if (activeFilter === 'active' && user.is_banned) return false
      if (activeFilter === 'banned' && !user.is_banned) return false
      if (activeFilter === 'buyers' && user.order_count === 0) return false
      if (!needle) return true
      return `${user.name} ${user.email}`.toLowerCase().includes(needle)
    })
  }, [users, query, activeFilter])

  async function unbanUser(user: AdminUser) {
    if (!token) return
    setBusyId(user.id)
    setError(null)
    setNotice(null)
    try {
      const response = await setUserBanned(token, user.id, false)
      setUsers((current) =>
        current.map((item) => (item.id === user.id ? { ...item, is_banned: false } : item)),
      )
      setNotice(response.message)
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : 'Could not restore customer access.',
      )
    } finally {
      setBusyId(null)
    }
  }

  async function executePendingAction() {
    if (!token || !pendingAction) return
    const { type, user } = pendingAction
    setBusyId(user.id)
    setError(null)
    setNotice(null)

    try {
      if (type === 'ban') {
        const response = await setUserBanned(token, user.id, true)
        setUsers((current) =>
          current.map((item) => (item.id === user.id ? { ...item, is_banned: true } : item)),
        )
        setNotice(response.message)
      } else {
        const response = await deleteAdminUser(token, user.id)
        setUsers((current) => current.filter((item) => item.id !== user.id))
        setNotice(response.message)
      }
      setPendingAction(null)
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Could not complete that customer action.',
      )
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="admin-page">
      <div className="admin-page__head">
        <div>
          <h1>Customers</h1>
          <p className="admin-page__lede">
            Inspect registered customer accounts. Banning blocks storefront sign-in immediately;
            deleting permanently removes an account.
          </p>
        </div>

        <div className="admin-head-stats">
          <div className="admin-head-stat">
            <span>Accounts</span>
            <strong className="admin-mono">{counts.all}</strong>
          </div>
          <div className="admin-head-stat">
            <span>Recorded spend</span>
            <strong className="admin-mono">{formatPrice(counts.totalSpent)}</strong>
          </div>
        </div>
      </div>

      <AdminFeedback
        error={error}
        notice={notice}
        onClearError={() => setError(null)}
        onClearNotice={() => setNotice(null)}
      />

      <section className="admin-surface" aria-labelledby="customers-title">
        <div className="admin-toolbar">
          <div className="admin-filter-tabs" role="tablist" aria-label="Filter customers by status">
            {(
              [
                ['all', `All (${counts.all})`],
                ['active', `Active (${counts.activeCount})`],
                ['banned', `Banned (${counts.bannedCount})`],
                ['buyers', `With orders (${counts.buyersCount})`],
              ] as Array<[UserFilter, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={activeFilter === key}
                className={`admin-filter-tab${activeFilter === key ? ' is-active' : ''}`}
                onClick={() => updateParam('filter', key)}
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
              placeholder="Search customer name or email…"
              aria-label="Search customers"
            />
          </label>
        </div>

        <h2 id="customers-title" className="admin-sr-only">
          Customer accounts table
        </h2>

        {loading ? (
          <AdminLoadingState label="Loading customer accounts…" />
        ) : visible.length === 0 ? (
          <AdminEmptyState
            icon={Users}
            title="No customer accounts match"
            detail="Clear your search text or switch customer status filters."
          />
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table admin-table--responsive">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Joined</th>
                  <th className="admin-table__right">Orders</th>
                  <th className="admin-table__right">Total spend</th>
                  <th>Account status</th>
                  <th className="admin-table__right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((user) => (
                  <tr key={user.id} className={user.is_banned ? 'is-archived' : undefined}>
                    <td data-label="Customer">
                      <span className="admin-table__primary">{user.name}</span>
                      <span className="admin-table__secondary">{user.email}</span>
                    </td>
                    <td data-label="Joined" className="admin-mono">
                      {formatDate(user.created_at)}
                    </td>
                    <td data-label="Orders" className="admin-table__right admin-mono">
                      {user.order_count}
                    </td>
                    <td data-label="Spend" className="admin-table__right admin-mono">
                      {formatPrice(user.spent)}
                    </td>
                    <td data-label="Status">
                      <span
                        className={`admin-pill ${
                          user.is_banned ? 'admin-pill--banned' : 'admin-pill--active'
                        }`}
                      >
                        {user.is_banned ? 'Banned' : 'Active'}
                      </span>
                    </td>
                    <td className="admin-table__right" data-label="Actions">
                      <div className="admin-row-actions">
                        {user.is_banned ? (
                          <button
                            type="button"
                            className="admin-btn admin-btn--sm admin-btn--ghost"
                            onClick={() => void unbanUser(user)}
                            disabled={busyId === user.id}
                          >
                            <CheckCircle2 size={14} aria-hidden="true" />
                            <span>Restore</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="admin-btn admin-btn--sm admin-btn--warn"
                            onClick={() => setPendingAction({ type: 'ban', user })}
                            disabled={busyId === user.id}
                          >
                            <Ban size={14} aria-hidden="true" />
                            <span>Ban</span>
                          </button>
                        )}
                        <button
                          type="button"
                          className="admin-icon-btn admin-icon-btn--danger"
                          onClick={() => setPendingAction({ type: 'delete', user })}
                          disabled={busyId === user.id}
                          title={`Delete ${user.name}`}
                          aria-label={`Delete ${user.name}`}
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <AdminConfirmDialog
        open={Boolean(pendingAction)}
        title={
          pendingAction?.type === 'ban'
            ? `Ban ${pendingAction.user.name}?`
            : `Delete ${pendingAction?.user.name ?? ''} permanently?`
        }
        description={
          pendingAction?.type === 'ban'
            ? `Account ${pendingAction.user.email} will be blocked from signing in to the storefront.`
            : `This removes ${pendingAction?.user.email ?? ''} along with all recorded orders and comments.`
        }
        consequence={
          pendingAction?.type === 'ban'
            ? 'Existing order records and comments remain visible to administrators, and you can restore access later.'
            : 'This action is permanent and cannot be undone.'
        }
        confirmLabel={pendingAction?.type === 'ban' ? 'Ban account' : 'Delete permanently'}
        tone={pendingAction?.type === 'ban' ? 'warn' : 'danger'}
        busy={Boolean(pendingAction && busyId === pendingAction.user.id)}
        onConfirm={() => void executePendingAction()}
        onCancel={() => setPendingAction(null)}
      />
    </div>
  )
}
