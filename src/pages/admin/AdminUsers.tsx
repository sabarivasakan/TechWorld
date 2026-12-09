import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  LoaderCircle,
  Search,
  Trash2,
} from 'lucide-react'
import {
  deleteAdminUser,
  fetchAdminUsers,
  setUserBanned,
} from '../../lib/adminApi'
import { formatDate, formatPrice } from '../../lib/format'
import { useAdminAuth } from '../../store/AdminAuthProvider'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import type { AdminUser } from '../../types'

export function AdminUsers() {
  useDocumentTitle('Admin customers')
  const { token } = useAdminAuth()

  const [users, setUsers] = useState<AdminUser[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [query, setQuery] = useState('')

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
              : 'Could not load customers.',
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

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return users
    return users.filter((user) =>
      `${user.name} ${user.email}`.toLowerCase().includes(needle),
    )
  }, [users, query])

  async function toggleBan(user: AdminUser) {
    if (!token) return
    setBusyId(user.id)
    setError(null)

    try {
      const response = await setUserBanned(token, user.id, !user.is_banned)
      setUsers((current) =>
        current.map((item) =>
          item.id === user.id ? { ...item, is_banned: !item.is_banned } : item,
        ),
      )
      setNotice(response.message)
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : 'Could not update the customer.',
      )
    } finally {
      setBusyId(null)
    }
  }

  async function removeUser(user: AdminUser) {
    if (!token) return
    if (
      !window.confirm(
        `Delete ${user.name} (${user.email}) and all of their orders and comments? This cannot be undone.`,
      )
    ) {
      return
    }

    setBusyId(user.id)
    setError(null)

    try {
      const response = await deleteAdminUser(token, user.id)
      setUsers((current) => current.filter((item) => item.id !== user.id))
      setNotice(response.message)
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : 'Could not delete the customer.',
      )
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="admin-page">
      <div className="admin-page__head">
        <div>
          <p className="admin-eyebrow">People</p>
          <h1>Customers</h1>
          <p className="admin-page__lede">
            Ban an account to block sign-in immediately, or delete it to remove the account
            and its data.
          </p>
        </div>

        <label className="admin-search">
          <Search size={15} aria-hidden="true" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search name or email"
            aria-label="Search customers"
          />
        </label>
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

      <section className="admin-card" aria-labelledby="customers-title">
        <header className="admin-card__head">
          <div>
            <h2 id="customers-title">All accounts</h2>
            <p>
              {users.length} account(s) ·{' '}
              {users.filter((user) => user.is_banned).length} banned
            </p>
          </div>
        </header>

        {loading ? (
          <div className="admin-loading admin-loading--inline">
            <LoaderCircle className="spin" size={20} aria-hidden="true" />
            <p>Loading customers…</p>
          </div>
        ) : visible.length === 0 ? (
          <p className="admin-empty">No customers match that search.</p>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Joined</th>
                  <th className="admin-table__right">Orders</th>
                  <th className="admin-table__right">Spent</th>
                  <th>Status</th>
                  <th className="admin-table__right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((user) => (
                  <tr key={user.id} className={user.is_banned ? 'is-archived' : undefined}>
                    <td>
                      <span className="admin-table__strong">{user.name}</span>
                      <span className="admin-table__sub">{user.email}</span>
                    </td>
                    <td>{formatDate(user.created_at)}</td>
                    <td className="admin-table__right admin-mono">{user.order_count}</td>
                    <td className="admin-table__right admin-mono">
                      {formatPrice(user.spent)}
                    </td>
                    <td>
                      <span
                        className={`admin-status ${
                          user.is_banned
                            ? 'admin-status--banned'
                            : 'admin-status--active'
                        }`}
                      >
                        {user.is_banned ? 'Banned' : 'Active'}
                      </span>
                    </td>
                    <td className="admin-table__right">
                      <button
                        type="button"
                        className={`admin-btn admin-btn--tiny ${
                          user.is_banned ? 'admin-btn--ghost' : 'admin-btn--warn'
                        }`}
                        onClick={() => toggleBan(user)}
                        disabled={busyId === user.id}
                      >
                        {user.is_banned ? (
                          <>
                            <CheckCircle2 size={14} aria-hidden="true" />
                            Unban
                          </>
                        ) : (
                          <>
                            <Ban size={14} aria-hidden="true" />
                            Ban
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        className="admin-icon-btn admin-icon-btn--danger"
                        onClick={() => removeUser(user)}
                        disabled={busyId === user.id}
                        title="Delete customer"
                        aria-label={`Delete ${user.name}`}
                        style={{ marginLeft: 6 }}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
