import { useCallback, useEffect, useState } from 'react'
import { Navigate, NavLink, Outlet, useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  LayoutDashboard,
  LoaderCircle,
  LogOut,
  MessageSquare,
  Package,
  ReceiptText,
  RefreshCw,
  Users,
} from 'lucide-react'
import { BrandLogo } from '../../components/ui/BrandLogo'
import { AdminChat } from '../../components/admin/AdminChat'
import { RikoLogo } from '../../components/admin/RikoLogo'
import { fetchSuggestions } from '../../lib/adminApi'
import { useAdminAuth } from '../../store/AdminAuthProvider'
import type { Suggestion } from '../../types'

const NAV_ITEMS = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/admin/products', label: 'Products', icon: Package },
  { to: '/admin/users', label: 'Customers', icon: Users },
  { to: '/admin/orders', label: 'Orders', icon: ReceiptText },
  { to: '/admin/comments', label: 'Comments', icon: MessageSquare },
]

const TONE_ICONS = {
  warning: AlertTriangle,
  success: CheckCircle2,
  info: Info,
}

export function AdminLayout() {
  const navigate = useNavigate()
  const { profile, token, isLoading, logout } = useAdminAuth()

  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [suggestionsNote, setSuggestionsNote] = useState('')
  const [loadingSuggestions, setLoadingSuggestions] = useState(false)
  const [suggestionsError, setSuggestionsError] = useState<string | null>(null)
  const [chatOpen, setChatOpen] = useState(false)

  const loadSuggestions = useCallback(async () => {
    if (!token) return
    setLoadingSuggestions(true)
    setSuggestionsError(null)

    try {
      const data = await fetchSuggestions(token)
      setSuggestions(data.suggestions)
      setSuggestionsNote(data.note)
    } catch (error) {
      setSuggestionsError(
        error instanceof Error ? error.message : 'Could not load suggestions.',
      )
    } finally {
      setLoadingSuggestions(false)
    }
  }, [token])

  useEffect(() => {
    void loadSuggestions()
  }, [loadSuggestions])

  if (isLoading) {
    return (
      <div className="admin-loading">
        <LoaderCircle className="spin" size={24} aria-hidden="true" />
        <p>Opening the admin console…</p>
      </div>
    )
  }

  if (!profile) return <Navigate to="/admin/login" replace />

  async function onSignOut() {
    await logout()
    navigate('/admin/login', { replace: true })
  }

  return (
    <div className="admin-shell">
      <header className="admin-topbar">
        <div className="admin-topbar__brand">
          <BrandLogo className="admin-topbar__mark" />
          <span className="admin-topbar__word" translate="no">
            TECHWORLD
          </span>
          <span className="admin-chip">Admin console</span>
        </div>

        <div className="admin-topbar__right">
          <span className="admin-session" title={`Admin session ${profile.session_id}`}>
            <span className="admin-session__dot" aria-hidden="true" />
            session {profile.session_id}
          </span>
          <span className="admin-user">{profile.username}</span>
          <button type="button" className="admin-ghost-btn" onClick={onSignOut}>
            <LogOut size={15} aria-hidden="true" />
            Sign out
          </button>
        </div>
      </header>

      <div className="admin-body">
        <main className="admin-main">
          <Outlet />
        </main>

        <aside className="admin-rail" aria-label="Console navigation and placeholder recommendations">
          <nav className="admin-nav">
            {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `admin-nav__link${isActive ? ' is-active' : ''}`
                }
              >
                <Icon size={17} aria-hidden="true" />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>

          <section className="admin-rail__section" aria-labelledby="ai-suggestions-title">
            <header className="admin-rail__head">
              <h2 id="ai-suggestions-title">
                <Info size={15} aria-hidden="true" />
                Recommendations
                <span className="admin-placeholder-badge">Dummy placeholder</span>
              </h2>
              <button
                type="button"
                className="admin-icon-btn"
                onClick={() => void loadSuggestions()}
                disabled={loadingSuggestions}
                aria-label="Refresh placeholder recommendations"
              >
                <RefreshCw
                  size={14}
                  className={loadingSuggestions ? 'spin' : undefined}
                  aria-hidden="true"
                />
              </button>
            </header>

            <div className="admin-suggestions">
              {loadingSuggestions && suggestions.length === 0 ? (
                <p className="admin-rail__empty">Loading placeholder cards…</p>
              ) : suggestionsError ? (
                <p className="admin-rail__empty" role="alert">
                  {suggestionsError}
                </p>
              ) : suggestions.length === 0 ? (
                <p className="admin-rail__empty">
                  Nothing needs attention right now. Everything looks healthy.
                </p>
              ) : (
                suggestions.map((suggestion) => {
                  const Icon = TONE_ICONS[suggestion.tone] ?? Info
                  return (
                    <article
                      key={suggestion.id}
                      className={`admin-suggestion admin-suggestion--${suggestion.tone}`}
                    >
                      <Icon size={15} aria-hidden="true" />
                      <div>
                        <h3>{suggestion.title}</h3>
                        <p>{suggestion.detail}</p>
                      </div>
                    </article>
                  )
                })
              )}
            </div>

            <p className="admin-rail__note">
              {suggestionsNote ||
                'Dummy placeholder recommendations — not live AI analysis. Ready for future low-stock and out-of-stock alerts.'}
            </p>
          </section>
        </aside>
      </div>

      <button
        type="button"
        className="admin-chat-fab"
        onClick={() => setChatOpen(true)}
        aria-label="Open Riko admin assistant"
      >
        <RikoLogo size={22} />
        <span>Ask Riko</span>
      </button>

      {chatOpen ? <AdminChat onClose={() => setChatOpen(false)} /> : null}
    </div>
  )
}
