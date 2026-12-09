import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  ChevronDown,
  Heart,
  Menu,
  Search,
  ShoppingBag,
  UserRound,
  X,
} from 'lucide-react'
import { useAuth } from '../../store/AuthProvider'
import { useStore } from '../../store/StoreProvider'
import { useFocusTrap } from '../../hooks/useFocusTrap'
import { BrandLogo } from '../ui/BrandLogo'
import { MegaMenu, type MegaKind } from './MegaMenu'
import { cx } from '../../lib/format'

const megaItems: Array<{ kind: MegaKind; label: string; id: string }> = [
  { kind: 'shop', label: 'Shop', id: 'mega-shop' },
  { kind: 'laptops', label: 'Laptops', id: 'mega-laptops' },
  { kind: 'accessories', label: 'Accessories', id: 'mega-accessories' },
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
  const [openMega, setOpenMega] = useState<MegaKind | null>(null)
  const hoverTimerRef = useRef<number | null>(null)
  const headerRef = useRef<HTMLElement>(null)
  const { cartCount, wishlist } = useStore()
  const { user } = useAuth()
  const location = useLocation()

  const clearHoverTimer = () => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current)
      hoverTimerRef.current = null
    }
  }

  useEffect(() => {
    clearHoverTimer()
    setOpenMega(null)
  }, [location.pathname, location.search])

  useEffect(() => {
    const closeAll = () => {
      clearHoverTimer()
      setOpenMega(null)
    }
    const handleOutside = (event: PointerEvent) => {
      if (headerRef.current && !headerRef.current.contains(event.target as Node)) {
        closeAll()
      }
    }
    window.addEventListener('scroll', closeAll, { passive: true })
    window.addEventListener('resize', closeAll, { passive: true })
    document.addEventListener('pointerdown', handleOutside)
    return () => {
      clearHoverTimer()
      window.removeEventListener('scroll', closeAll)
      window.removeEventListener('resize', closeAll)
      document.removeEventListener('pointerdown', handleOutside)
    }
  }, [])

  function isActive(to: string) {
    if (to === '/') return location.pathname === '/'
    return location.pathname === to
  }

  return (
    <header className="site-header" ref={headerRef}>
      <div className="wrap header-inner">
        <Link className="brand" to="/" aria-label="TechWorld home">
          <BrandLogo className="brand__mark" />
          <span className="brand__word" translate="no">TECHWORLD</span>
        </Link>

        <nav className="nav" aria-label="Primary">
          <Link className="nav-link" to="/" aria-current={isActive('/') ? 'page' : undefined}>
            Home
          </Link>
          {megaItems.map((item) => {
            const open = openMega === item.kind
            return (
              <div
                key={item.kind}
                className="nav-mega"
                onMouseEnter={() => {
                  clearHoverTimer()
                  if (openMega) {
                    setOpenMega(item.kind)
                  } else {
                    hoverTimerRef.current = window.setTimeout(() => {
                      setOpenMega(item.kind)
                      hoverTimerRef.current = null
                    }, 140)
                  }
                }}
                onMouseLeave={() => {
                  clearHoverTimer()
                  setOpenMega(null)
                }}
                onBlur={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node)) {
                    clearHoverTimer()
                    setOpenMega(null)
                  }
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    clearHoverTimer()
                    setOpenMega(null)
                    const trigger = event.currentTarget.querySelector('button')
                    trigger?.focus()
                  }
                }}
              >
                <button
                  type="button"
                  className={cx('nav-link', open && 'is-open')}
                  aria-expanded={open}
                  aria-controls={item.id}
                  onClick={() => {
                    clearHoverTimer()
                    setOpenMega(open ? null : item.kind)
                  }}
                >
                  {item.label}
                  <ChevronDown size={13} strokeWidth={1.8} aria-hidden="true" />
                </button>
                {open ? (
                  <MegaMenu
                    kind={item.kind}
                    id={item.id}
                    onNavigate={() => setOpenMega(null)}
                  />
                ) : null}
              </div>
            )
          })}
          <Link className="nav-link" to="/about" aria-current={isActive('/about') ? 'page' : undefined}>
            About
          </Link>
          <Link className="nav-link" to="/contact" aria-current={isActive('/contact') ? 'page' : undefined}>
            Contact
          </Link>
        </nav>

        <div className="header-actions">
          <button type="button" className="icon-btn" onClick={onOpenSearch} aria-label="Search">
            <Search size={19} strokeWidth={1.6} aria-hidden="true" />
          </button>
          <Link
            className="icon-btn"
            to="/wishlist"
            aria-label={`Wishlist${wishlist.length ? `, ${wishlist.length} saved` : ''}`}
          >
            <Heart size={19} strokeWidth={1.6} aria-hidden="true" />
            {wishlist.length ? <span className="icon-btn__count">{wishlist.length}</span> : null}
          </Link>
          <Link
            className="icon-btn"
            to="/cart"
            aria-label={`Cart${cartCount ? `, ${cartCount} items` : ''}`}
          >
            <ShoppingBag size={19} strokeWidth={1.6} aria-hidden="true" />
            {cartCount ? <span className="icon-btn__count">{cartCount}</span> : null}
          </Link>
          <Link
            className="account-link"
            to={user ? '/account' : '/login'}
            aria-label={user ? `Account for ${user.name}` : 'Sign in'}
          >
            <UserRound size={17} strokeWidth={1.6} aria-hidden="true" />
            <span>{user ? user.name.split(' ')[0] : 'Sign in'}</span>
          </Link>
          <button
            type="button"
            className="icon-btn menu-toggle"
            onClick={onToggleMobile}
            aria-expanded={mobileOpen}
            aria-controls="mobile-menu"
            aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
          >
            {mobileOpen ? <X size={21} aria-hidden="true" /> : <Menu size={21} aria-hidden="true" />}
          </button>
        </div>
      </div>
    </header>
  )
}

export function MobileMenu({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const { cartCount, wishlist } = useStore()
  const { user } = useAuth()
  const navigate = useNavigate()
  const sheetRef = useRef<HTMLDivElement | null>(null)
  useFocusTrap(sheetRef, open, onClose)

  useEffect(() => {
    if (!open) return
    document.body.classList.add('no-scroll')
    return () => document.body.classList.remove('no-scroll')
  }, [open])

  useEffect(() => {
    if (!open) setQuery('')
  }, [open])

  if (!open) return null

  return (
    <div
      className="mobile-menu"
      id="mobile-menu"
      role="dialog"
      aria-modal="true"
      aria-label="Navigation menu"
      ref={sheetRef}
    >
      <div className="mobile-menu__head">
        <span className="eyebrow">Menu</span>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close menu">
          <X size={20} aria-hidden="true" />
        </button>
      </div>

      <form
        className="mobile-menu__search"
        role="search"
        onSubmit={(event) => {
          event.preventDefault()
          const value = query.trim()
          if (!value) return
          onClose()
          navigate(`/shop?q=${encodeURIComponent(value)}`)
        }}
      >
        <Search size={18} strokeWidth={1.6} aria-hidden="true" style={{ color: 'var(--muted)' }} />
        <label htmlFor="mobile-search" className="visually-hidden">
          Search products
        </label>
        <input
          id="mobile-search"
          name="q"
          type="search"
          autoComplete="off"
          spellCheck={false}
          placeholder="Search products…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </form>

      <nav aria-label="Mobile">
        <ul className="mobile-links">
          <li>
            <Link to="/" onClick={onClose}>
              Home
            </Link>
          </li>
          <li>
            <Link to="/shop" onClick={onClose}>
              Shop all
              <ArrowRight size={18} aria-hidden="true" />
            </Link>
          </li>
          <li>
            <details>
              <summary>Laptops</summary>
              <div className="mobile-sub">
                <Link to="/shop?category=laptops" onClick={onClose}>
                  <span>Everyday laptops</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </Link>
                <Link to="/shop?category=gaming-laptops" onClick={onClose}>
                  <span>Gaming laptops</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </Link>
                <Link to="/shop?category=laptops,gaming-laptops" onClick={onClose}>
                  <span>All laptops</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </Link>
              </div>
            </details>
          </li>
          <li>
            <details>
              <summary>Accessories</summary>
              <div className="mobile-sub">
                <Link to="/shop?category=monitors" onClick={onClose}>
                  <span>Monitors</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </Link>
                <Link to="/shop?category=keyboards" onClick={onClose}>
                  <span>Keyboards</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </Link>
                <Link to="/shop?category=mice" onClick={onClose}>
                  <span>Mice</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </Link>
                <Link to="/shop?category=headphones" onClick={onClose}>
                  <span>Headphones</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </Link>
                <Link to="/shop?category=storage" onClick={onClose}>
                  <span>Storage devices</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </Link>
                <Link to="/shop?category=accessories" onClick={onClose}>
                  <span>Laptop accessories</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </Link>
              </div>
            </details>
          </li>
          <li>
            <Link to="/categories" onClick={onClose}>
              Categories
            </Link>
          </li>
          <li>
            <Link to="/about" onClick={onClose}>
              About
            </Link>
          </li>
          <li>
            <Link to="/contact" onClick={onClose}>
              Contact
            </Link>
          </li>
        </ul>
      </nav>

      <div className="mobile-menu__foot">
        <Link to={user ? '/account' : '/login'} onClick={onClose}>
          {user ? `Account · ${user.name.split(' ')[0]}` : 'Sign in'}
        </Link>
        <Link to="/wishlist" onClick={onClose}>
          Wishlist {wishlist.length ? `(${wishlist.length})` : ''}
        </Link>
        <Link to="/cart" onClick={onClose}>
          Cart {cartCount ? `(${cartCount})` : ''}
        </Link>
      </div>
    </div>
  )
}
