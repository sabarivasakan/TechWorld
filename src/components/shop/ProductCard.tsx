import { useState, type ImgHTMLAttributes, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Heart, Plus } from 'lucide-react'
import type { Product } from '../../types'
import { useStore } from '../../store/StoreProvider'
import { Price } from './Price'
import { Stock } from './Stock'
import { assetUrl } from '../../lib/format'

export function ProductImage({
  src,
  alt,
  eager = false,
  className,
  width = 800,
  height = 600,
  ...rest
}: {
  src: string
  alt: string
  eager?: boolean
  className?: string
  width?: number
  height?: number
} & Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'alt' | 'width' | 'height' | 'className'>) {
  const [failed, setFailed] = useState(false)
  const resolvedSrc = failed || !src ? assetUrl('/placeholder.svg') : assetUrl(src)

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      width={width}
      height={height}
      loading={eager ? 'eager' : 'lazy'}
      decoding={eager ? 'sync' : 'async'}
      className={className}
      onError={() => {
        if (!failed) setFailed(true)
      }}
      {...rest}
    />
  )
}

export function ProductCard({
  product,
  onQuickView,
  eager = false,
  showStock = true,
  actions,
}: {
  product: Product
  onQuickView?: (product: Product) => void
  eager?: boolean
  showStock?: boolean
  actions?: ReactNode
}) {
  const { addToCart, toggleWishlist, isWishlisted } = useStore()
  const primaryImage = product.images[0] ?? { src: '/placeholder.svg', alt: product.name }
  const isUnavailable = product.priceStatus === 'unavailable' || product.price <= 0
  const out = product.stock === 'out-of-stock' || isUnavailable
  const saved = isWishlisted(product.id)

  const badgeLabel = isUnavailable
    ? 'Not sold direct (IN)'
    : product.stock === 'out-of-stock'
      ? 'Out of stock'
      : product.priceStatus === 'indicative'
        ? 'Indicative INR'
        : product.badge

  const badgeClass =
    isUnavailable || product.stock === 'out-of-stock'
      ? 'badge--out'
      : product.badge === 'Featured'
        ? 'badge--accent'
        : 'badge--ink'

  const previewSpecs = product.specs
    .filter((spec) => !/model code|demo note/i.test(spec.label))
    .slice(0, 2)

  return (
    <article className="product-card">
      <div className="product-card__media">
        {badgeLabel ? (
          <span className={`badge ${badgeClass} product-card__badge`}>{badgeLabel}</span>
        ) : null}

        <button
          type="button"
          className="product-card__wish"
          onClick={() => toggleWishlist(product.id)}
          aria-pressed={saved}
          aria-label={saved ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
        >
          <Heart size={16} fill={saved ? 'currentColor' : 'none'} strokeWidth={1.8} aria-hidden="true" />
        </button>

        <Link to={`/product/${product.slug}`} aria-label={product.name}>
          <ProductImage src={primaryImage.src} alt={primaryImage.alt} eager={eager} />
        </Link>
      </div>

      <div className="product-card__body">
        <div className="product-card__meta">
          <span className="product-card__brand">{product.brand}</span>
          {showStock ? <Stock state={product.stock} /> : null}
        </div>

        <h3 className="product-card__name">
          <Link to={`/product/${product.slug}`}>{product.name}</Link>
        </h3>

        <p className="product-card__summary">{product.summary}</p>

        {previewSpecs.length > 0 ? (
          <div className="product-card__specs" aria-label="Key specifications">
            {previewSpecs.map((spec) => (
              <span key={spec.label} className="product-card__spec-pill" title={`${spec.label}: ${spec.value}`}>
                {spec.value}
              </span>
            ))}
          </div>
        ) : null}

        <div className="product-card__foot">
          <Price price={product.price} status={product.priceStatus} />
          <div className="product-card__actions">
            {actions ?? (
              <>
                {onQuickView ? (
                  <button
                    type="button"
                    className="quickview-trigger"
                    onClick={() => onQuickView(product)}
                    aria-label={`Quick view ${product.name}`}
                  >
                    Quick view
                  </button>
                ) : null}
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  disabled={out}
                  onClick={() => addToCart(product.id)}
                  aria-label={out ? `${product.name} unavailable` : `Add ${product.name} to cart`}
                >
                  <Plus size={14} strokeWidth={2.2} aria-hidden="true" />
                  <span>{out ? 'N/A' : 'Add'}</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </article>
  )
}
