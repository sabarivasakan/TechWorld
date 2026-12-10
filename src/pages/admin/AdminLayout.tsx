import { useEffect, useRef, useState } from 'react'
import {
  Link,
  Navigate,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
} from 'react-router-dom'
import {
  ExternalLink,
  LayoutDashboard,
  LoaderCircle,
  LogOut,
  Menu,
  MessageSquare,
  Package,
  ReceiptText,
  Users,
  X,
} from 'lucide-react'
import { BrandLogo } from '../../components/ui/BrandLogo'
import { AdminChat } from '../../components/admin/AdminChat'
import { RikoLogo } from '../../components/admin/RikoLogo'
import { useFocusTrap } from '../../hooks/useFocusTrap'
import { useAdminAuth } from '../../store/AdminAuthProvider'

const NAV_ITEMS = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/admin/products', label: 'Products', icon: Package },
  { to: '/admin/users', label: 'Customers', icon: Users },
  { to: '/admin/orders', label: 'Orders', icon: ReceiptText },
  { to: '/admin/comments', label: 'Comments', icon: MessageSquare },
]

const PAGE_TITLES: Record<string, { title: string; subtitle: string }> = {
  '/admin': { title: 'Overview', subtitle: 'Store metrics, sales trends, and stock alerts' },
  '/admin/products': { title: 'Products', subtitle: 'Manage catalogue items, pricing, stock, and media' },
  '/admin/users': { title: 'Customers', subtitle: 'Inspect shopper accounts and access status' },
  '/admin/orders': { title: 'Orders', subtitle: 'Fulfillment stages and arrival estimates' },
  '/admin/comments': { title: 'Comments', subtitle: 'Moderation across product reviews and customer notes' },
}

export function AdminLayout() {
  const navigate = useNavigate()
  const location = useLocation()
  const { profile, isLoading, logout } = useAdminAuth()

  const [chatOpen, setChatOpen] = useState(false)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const mobileDrawerRef = useRef<HTMLElement>(null)
  const mobileCloseRef = useRef<HTMLButtonElement>(null)

  useFocusTrap(mobileDrawerRef, mobileNavOpen, () => setMobileNavOpen(false), mobileCloseRef)

  useEffect(() => {
    setMobileNavOpen(false)
  }, [location.pathname])

  if (isLoading) {
    return (
      <div className="admin-root admin-boot">
        <div className="admin-boot__card" role="status" aria-live="polite">
          <LoaderCircle className="spin" size={24} aria-hidden="true" />
          <p>Verifying administrator session…</p>
        </div>
      </div>
    )
  }

  if (!profile) return <Navigate to="/admin/login" replace />

  async function onSignOut() {
    await logout()
    navigate('/admin/login', { replace: true })
  }

  const currentMeta = PAGE_TITLES[location.pathname] ?? PAGE_TITLES['/admin']

  const navContent = (
    <>
      <div className="admin-sidebar__brand">
        <BrandLogo className="admin-sidebar__mark" />
        <div className="admin-sidebar__brand-text">
          <span className="admin-sidebar__word" translate="no">
            TechWorld
          </span>
          <span className="admin-sidebar__sub">Operations</span>
        </div>
      </div>

      <nav className="admin-sidebar__nav" aria-label="Admin sections">
        {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `admin-nav-link${isActive ? ' is-active' : ''}`
            }
          >
            <Icon size={17} aria-hidden="true" />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="admin-sidebar__riko">
        <button
          type="button"
          className="admin-riko-launcher"
          onClick={() => {
            setMobileNavOpen(false)
            setChatOpen(true)
          }}
        >
          <span className="admin-riko-launcher__emblem">
            <RikoLogo size={24} />
          </span>
          <span className="admin-riko-launcher__copy">
            <strong>Open Riko</strong>
            <small>Voice, specs &amp; store actions</small>
          </span>
        </button>
      </div>

      <div className="admin-sidebar__footer">
        <div className="admin-operator" title={`Session ${profile.session_id}`}>
          <span className="admin-operator__avatar" aria-hidden="true">
            {profile.username.charAt(0).toUpperCase()}
          </span>
          <div className="admin-operator__meta">
            <strong>{profile.username}</strong>
            <small className="admin-mono">session {profile.session_id}</small>
          </div>
        </div>

        <div className="admin-sidebar__foot-actions">
          <Link
            to="/"
            target="_blank"
            rel="noopener noreferrer"
            className="admin-sidebar__foot-btn"
          >
            <ExternalLink size={14} aria-hidden="true" />
            <span>View storefront</span>
          </Link>
          <button
            type="button"
            className="admin-sidebar__foot-btn admin-sidebar__foot-btn--signout"
            onClick={onSignOut}
          >
            <LogOut size={14} aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </div>
      </div>
    </>
  )

  return (
    <div className="admin-root admin-shell">
      <a className="admin-skip-link" href="#admin-main-content">
        Skip to workspace content
      </a>

      <aside className="admin-sidebar" aria-label="Primary console navigation">
        {navContent}
      </aside>

      {mobileNavOpen ? (
        <div className="admin-drawer" role="dialog" aria-modal="true" aria-label="Console navigation menu">
          <button
            type="button"
            className="admin-drawer__backdrop"
            aria-label="Close navigation menu"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside ref={mobileDrawerRef} className="admin-drawer__panel" tabIndex={-1}>
            <div className="admin-drawer__close-row">
              <span className="admin-drawer__label">Navigation</span>
              <button
                ref={mobileCloseRef}
                type="button"
                className="admin-icon-btn admin-icon-btn--on-dark"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation menu"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            {navContent}
          </aside>
        </div>
      ) : null}

      <div className="admin-workspace">
        <header className="admin-topbar">
          <div className="admin-topbar__left">
            <button
              type="button"
              className="admin-topbar__menu-btn"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open admin navigation menu"
              aria-expanded={mobileNavOpen}
            >
              <Menu size={19} aria-hidden="true" />
            </button>

            <div className="admin-topbar__context">
              <span className="admin-topbar__crumb">{currentMeta.title}</span>
              <span className="admin-topbar__sep" aria-hidden="true">/</span>
              <span className="admin-topbar__sub">{currentMeta.subtitle}</span>
            </div>
          </div>

          <div className="admin-topbar__right">
            <span className="admin-env-pill">
              TechWorld Console
            </span>

            <button
              type="button"
              className="admin-btn admin-btn--riko admin-btn--sm"
              onClick={() => setChatOpen(true)}
            >
              <RikoLogo size={17} />
              <span>Riko</span>
            </button>

            <button
              type="button"
              className="admin-btn admin-btn--ghost admin-btn--sm admin-topbar__signout"
              onClick={onSignOut}
            >
              <LogOut size={14} aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </div>
        </header>

        <main id="admin-main-content" className="admin-main" tabIndex={-1}>
          <Outlet />
        </main>
      </div>

      {!chatOpen ? (
        <button
          type="button"
          className="admin-chat-fab"
          onClick={() => setChatOpen(true)}
          aria-label="Open Riko admin assistant workspace"
        >
          <RikoLogo size={22} />
          <span>Ask Riko</span>
        </button>
      ) : null}

      {chatOpen ? <AdminChat onClose={() => setChatOpen(false)} /> : null}
    </div>
  )
}
