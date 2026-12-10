import { useEffect, useRef } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ChevronRight, Heart, Menu, Search, ShoppingBag, UserRound, X } from 'lucide-react'
import { useFocusTrap } from '../../hooks/useFocusTrap'
import { formatCount } from '../../lib/format'
import { useAuth } from '../../store/AuthProvider'
import { useStore } from '../../store/StoreProvider'
import { BrandLogo } from '../ui/BrandLogo'

const NAV_LINKS = [
  { label: 'Home', to: '/' },
  { label: 'Shop', to: '/shop' },
  { label: 'About', to: '/about' },
  { label: 'Contact', to: '/contact' },
]

export function Header({
  onOpenSearch,
  mobileOpen,
  onToggleMobile,
}: {
  onOpenSearch: () => void
  mobileOpen: boolean
  onToggleMobile: () => void
}) {
  const location = useLocation()
  const { cartCount, wishlist } = useStore()
  const { user, isLoading: authLoading } = useAuth()

  const isActive = (path: string) =>
    path === '/' ? location.pathname === '/' : location.pathname.startsWith(path)

  const accountLabel = authLoading
    ? 'Account'
    : user
      ? user.name.split(' ')[0]
      : 'Sign in'

  return (
    <>
      <header className="site-header">
        <div className="wrap site-header__inner">
          <div className="header-left">
            <button
              type="button"
              className="icon-btn nav-mobile-btn"
              onClick={onToggleMobile}
              aria-label="Open menu"
              aria-expanded={mobileOpen}
              aria-controls="mobile-menu"
            >
              <Menu size={20} strokeWidth={1.8} aria-hidden="true" />
            </button>
            <Link to="/" className="brand-mark" aria-label="TechWorld home">
              <BrandLogo />
              <span>TechWorld</span>
            </Link>
          </div>

          <nav className="nav" aria-label="Primary">
            {NAV_LINKS.map((item) => (
              <Link
                key={item.to}
                className="nav-link"
                to={item.to}
                aria-current={isActive(item.to) ? 'page' : undefined}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="header-actions">
            <button
              type="button"
              className="icon-btn"
              onClick={onOpenSearch}
              aria-label="Search catalog"
              title="Search (/)"
            >
              <Search size={19} strokeWidth={1.8} aria-hidden="true" />
            </button>

            <Link
              to={user ? '/account' : '/login'}
              className="account-link"
              aria-label={user ? 'My account' : 'Sign in'}
            >
              <UserRound size={16} strokeWidth={1.8} aria-hidden="true" />
              <span>{accountLabel}</span>
            </Link>

            <Link
              to="/wishlist"
              className="icon-btn"
              aria-label={`Wishlist (${wishlist.length} saved)`}
            >
              <Heart size={19} strokeWidth={1.8} aria-hidden="true" />
              {wishlist.length > 0 ? (
                <span className="icon-btn__count">{formatCount(wishlist.length)}</span>
              ) : null}
            </Link>

            <Link
              to="/cart"
              className="icon-btn"
              aria-label={`Shopping cart (${cartCount} items)`}
            >
              <ShoppingBag size={19} strokeWidth={1.8} aria-hidden="true" />
              {cartCount > 0 ? (
                <span className="icon-btn__count icon-btn__count--brand">
                  {formatCount(cartCount)}
                </span>
              ) : null}
            </Link>
          </div>
        </div>
      </header>
    </>
  )
}

export function MobileMenu({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const location = useLocation()
  const { cartCount, wishlist } = useStore()
  const { user } = useAuth()
  const drawerRef = useRef<HTMLDivElement | null>(null)
  useFocusTrap(drawerRef, open, onClose)

  useEffect(() => {
    if (!open) return
    document.body.classList.add('no-scroll')
    return () => document.body.classList.remove('no-scroll')
  }, [open])

  if (!open) return null

  const isActive = (path: string) =>
    path === '/' ? location.pathname === '/' : location.pathname.startsWith(path)

  return (
    <div
      className="mobile-drawer"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        id="mobile-menu"
        ref={drawerRef}
        className="mobile-drawer__panel"
        role="dialog"
        aria-modal="true"
        aria-label="Mobile navigation"
      >
        <div className="mobile-drawer__top">
          <Link to="/" className="brand-mark" onClick={onClose}>
            <BrandLogo />
            <span>TechWorld</span>
          </Link>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close navigation menu"
          >
            <X size={20} strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>

        <p className="mobile-drawer__section-label">Navigation</p>
        <nav className="mobile-drawer__links" aria-label="Mobile links">
          {NAV_LINKS.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="mobile-drawer__link"
              aria-current={isActive(item.to) ? 'page' : undefined}
              onClick={onClose}
            >
              <span>{item.label}</span>
              <ChevronRight size={16} aria-hidden="true" />
            </Link>
          ))}
          <Link to="/categories" className="mobile-drawer__link" onClick={onClose}>
            <span>All categories</span>
            <ChevronRight size={16} aria-hidden="true" />
          </Link>
        </nav>

        <p className="mobile-drawer__section-label">Account & Bag</p>
        <div className="mobile-drawer__links">
          <Link to={user ? '/account' : '/login'} className="mobile-drawer__link" onClick={onClose}>
            <span>{user ? `${user.name} · Account` : 'Sign in'}</span>
            <ChevronRight size={16} aria-hidden="true" />
          </Link>
          <Link to="/wishlist" className="mobile-drawer__link" onClick={onClose}>
            <span>Wishlist ({wishlist.length})</span>
            <ChevronRight size={16} aria-hidden="true" />
          </Link>
          <Link to="/cart" className="mobile-drawer__link" onClick={onClose}>
            <span>Cart ({cartCount})</span>
            <ChevronRight size={16} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </div>
  )
}
