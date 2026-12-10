import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, Search, X } from 'lucide-react'
import { categories } from '../../data/products'
import { formatProductPrice } from '../../lib/format'
import { useFocusTrap } from '../../hooks/useFocusTrap'
import { useStore } from '../../store/StoreProvider'
import { ProductImage } from './ProductCard'

export function SearchDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { products } = useStore()
  const dialogRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [query, setQuery] = useState('')
  const navigate = useNavigate()
  useFocusTrap(dialogRef, open, onClose)

  useEffect(() => {
    if (!open) return
    setQuery('')
    const timer = window.setTimeout(() => inputRef.current?.focus(), 40)
    return () => window.clearTimeout(timer)
  }, [open])

  useEffect(() => {
    if (!open) return
    document.body.classList.add('no-scroll')
    return () => document.body.classList.remove('no-scroll')
  }, [open])

  const trimmed = query.trim().toLowerCase()
  const results = useMemo(() => {
    if (!trimmed) return []
    return products
      .filter((product) =>
        `${product.name} ${product.brand} ${product.category} ${product.summary}`
          .toLowerCase()
          .includes(trimmed),
      )
      .slice(0, 6)
  }, [products, trimmed])

  const matchedCategories = useMemo(() => {
    if (!trimmed) return []
    return categories.filter((category) =>
      `${category.name} ${category.description}`.toLowerCase().includes(trimmed),
    )
  }, [trimmed])

  const featuredProducts = useMemo(
    () => products.filter((product) => product.featured).slice(0, 4),
    [products],
  )

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = query.trim()
    if (!value) return
    navigate(`/shop?q=${encodeURIComponent(value)}`)
    onClose()
  }

  if (!open) return null

  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="search-dialog" role="dialog" aria-modal="true" aria-labelledby="search-title" ref={dialogRef}>
        <h2 id="search-title" className="visually-hidden">
          Search TechWorld
        </h2>
        <form className="search-dialog__bar" onSubmit={onSubmit} role="search">
          <Search size={20} strokeWidth={1.5} aria-hidden="true" style={{ color: 'var(--muted)' }} />
          <label htmlFor="site-search" className="visually-hidden">
            Search products, brands and categories
          </label>
          <input
            ref={inputRef}
            id="site-search"
            name="q"
            type="search"
            placeholder="Search laptops, monitors, brands…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close search">
            <X size={19} aria-hidden="true" />
          </button>
        </form>
        <div className="search-dialog__body">
          {trimmed ? (
            <>
              {results.length ? (
                <div className="search-group">
                  <h3>Products</h3>
                  {results.map((product) => (
                    <Link
                      className="search-result"
                      key={product.id}
                      to={`/product/${product.slug}`}
                      onClick={onClose}
                    >
                      <ProductImage src={product.images[0].src} alt="" width={108} height={84} />
                      <span>
                        <span className="search-result__name">{product.name}</span>
                        <span className="search-result__meta" style={{ display: 'block' }}>
                          {product.brand}
                        </span>
                      </span>
                      <span className="search-result__price">
                        {formatProductPrice(product.price, product.priceStatus)}
                      </span>
                    </Link>
                  ))}
                </div>
              ) : null}
              {matchedCategories.length ? (
                <div className="search-group">
                  <h3>Categories</h3>
                  {matchedCategories.map((category) => (
                    <Link
                      className="search-result"
                      key={category.id}
                      to={`/shop?category=${category.id}`}
                      onClick={onClose}
                    >
                      <span className="search-result__name">{category.name}</span>
                      <ArrowRight size={15} aria-hidden="true" style={{ marginLeft: 'auto' }} />
                    </Link>
                  ))}
                </div>
              ) : null}
              {!results.length && !matchedCategories.length ? (
                <div className="search-empty">
                  <p>No matches for “{query}”.</p>
                  <Link className="link-underline" to={`/shop?q=${encodeURIComponent(query)}`} onClick={onClose} style={{ marginTop: 10 }}>
                    Search the full shop
                  </Link>
                </div>
              ) : null}
            </>
          ) : (
            <>
              <div className="search-group">
                <h3>Featured right now</h3>
                {featuredProducts.map((product) => (
                  <Link
                    className="search-result"
                    key={product.id}
                    to={`/product/${product.slug}`}
                    onClick={onClose}
                  >
                    <ProductImage src={product.images[0].src} alt="" width={108} height={84} />
                    <span>
                      <span className="search-result__name">{product.name}</span>
                      <span className="search-result__meta" style={{ display: 'block' }}>
                        {product.brand}
                      </span>
                    </span>
                    <span className="search-result__price">
                      {formatProductPrice(product.price, product.priceStatus)}
                    </span>
                  </Link>
                ))}
              </div>
              <div className="search-group">
                <h3>Suggested categories</h3>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {categories.slice(0, 6).map((category) => (
                    <Link
                      key={category.id}
                      to={`/shop?category=${category.id}`}
                      onClick={onClose}
                      className="chip"
                    >
                      {category.name}
                    </Link>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
