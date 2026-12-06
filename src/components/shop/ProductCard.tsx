import type { ReactNode, SyntheticEvent } from 'react'
import { Link } from 'react-router-dom'
import { Eye, Heart, ShoppingBag } from 'lucide-react'
import type { Product } from '../../types'
import { useStore } from '../../store/StoreProvider'
import { Button } from '../ui/Button'
import { Price } from './Price'
import { Stock } from './Stock'

export function ProductImage({
  src,
  alt,
  className,
  eager = false,
  width = 1200,
  height = 900,
}: {
  src: string
  alt: string
  className?: string
  eager?: boolean
  width?: number
  height?: number
}) {
  function onError(event: SyntheticEvent<HTMLImageElement>) {
    const image = event.currentTarget
    if (image.dataset.fallback) return
    image.dataset.fallback = '1'
    image.src = `${import.meta.env.BASE_URL}placeholder.svg`
  }

  return (
    <img
      src={src}
      alt={alt}
      width={width}
      height={height}
      className={className}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      onError={onError}
    />
  )
}

export function ProductCard({
  product,
  onQuickView,
  eager = false,
  showStock = true,
  showSummary = false,
  actions,
}: {
  product: Product
  onQuickView?: (product: Product) => void
  eager?: boolean
  showStock?: boolean
  showSummary?: boolean
  actions?: ReactNode
}) {
  const { addToCart, toggleWishlist, isWishlisted } = useStore()
  const [primaryImage, secondaryImage] = product.images
  const saved = isWishlisted(product.id)
  const soldOut = product.stock === 'out-of-stock'
  return (
    <article className="product-card">
      <div className="product-card__media">
        {product.badge ? <span className="badge product-card__badge">{product.badge}</span> : null}
        <Link to={`/product/${product.slug}`} aria-label={`View ${product.name}`} tabIndex={-1}>
          <ProductImage src={primaryImage.src} alt={primaryImage.alt} eager={eager} />
          {secondaryImage && secondaryImage.src !== primaryImage.src ? (
            <ProductImage
              src={secondaryImage.src}
              alt=""
              className="is-alt"
            />
          ) : null}
        </Link>
        <button
          type="button"
          className="wish-btn"
          aria-pressed={saved}
          aria-label={saved ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
          onClick={() => toggleWishlist(product.id)}
        >
          <Heart size={17} strokeWidth={1.6} aria-hidden="true" />
        </button>
        {onQuickView ? (
          <button
            type="button"
            className="quickview-trigger"
            onClick={() => onQuickView(product)}
          >
            <Eye size={15} strokeWidth={1.6} aria-hidden="true" />
            Quick view
          </button>
        ) : null}
      </div>
      <div className="product-card__body">
        <p className="product-card__brand">{product.brand}</p>
        <h3 className="product-card__name">
          <Link to={`/product/${product.slug}`}>{product.name}</Link>
        </h3>
        {showSummary ? <p className="product-card__summary">{product.summary}</p> : null}
        <div className="product-card__meta">
          {showStock ? <Stock state={product.stock} /> : null}
        </div>
        <div className="product-card__foot">
          <Price price={product.price} />
          <div className="product-card__actions">
            {actions ?? (
              <>
                <Link className="card-link" to={`/product/${product.slug}`}>
                  View product
                </Link>
                <Button
                  variant="quiet"
                  size="sm"
                  onClick={() => addToCart(product.id)}
                  disabled={soldOut}
                  aria-label={soldOut ? `${product.name} is out of stock` : `Add ${product.name} to cart`}
                >
                  <ShoppingBag size={15} strokeWidth={1.6} aria-hidden="true" />
                  {soldOut ? 'Sold out' : 'Add'}
                </Button>
              </>
            )}
          </div>
        </div>
      </div>
    </article>
  )
}
