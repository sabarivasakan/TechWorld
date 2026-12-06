import { useRef } from 'react'
import { Link } from 'react-router-dom'
import { Heart, ShoppingBag, X } from 'lucide-react'
import type { Product } from '../../types'
import { useStore } from '../../store/StoreProvider'
import { useFocusTrap } from '../../hooks/useFocusTrap'
import { Button } from '../ui/Button'
import { Price } from './Price'
import { Stock } from './Stock'
import { ProductImage } from './ProductCard'

export function QuickView({
  product,
  onClose,
}: {
  product: Product | null
  onClose: () => void
}) {
  const dialogRef = useRef<HTMLDivElement | null>(null)
  const { addToCart, toggleWishlist, isWishlisted } = useStore()
  useFocusTrap(dialogRef, Boolean(product), onClose)

  if (!product) return null
  const soldOut = product.stock === 'out-of-stock'
  const saved = isWishlisted(product.id)

  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        className="dialog quickview"
        role="dialog"
        aria-modal="true"
        aria-labelledby="quickview-title"
        ref={dialogRef}
      >
        <button type="button" className="dialog__close" onClick={onClose} aria-label="Close quick view">
          <X size={19} aria-hidden="true" />
        </button>
        <div className="quickview__media">
          <ProductImage src={product.images[0].src} alt={product.images[0].alt} eager />
        </div>
        <div className="quickview__body">
          <p className="product-card__brand">{product.brand}</p>
          <h2 id="quickview-title">{product.name}</h2>
          <Price price={product.price} />
          <Stock state={product.stock} />
          <p className="lede" style={{ fontSize: '0.94rem' }}>
            {product.summary}
          </p>
          <div className="quickview__actions">
            <Button onClick={() => addToCart(product.id)} disabled={soldOut}>
              <ShoppingBag size={16} strokeWidth={1.6} aria-hidden="true" />
              {soldOut ? 'Out of stock' : 'Add to cart'}
            </Button>
            <Button
              variant="quiet"
              onClick={() => toggleWishlist(product.id)}
              aria-pressed={saved}
            >
              <Heart
                size={16}
                strokeWidth={1.6}
                fill={saved ? 'currentColor' : 'none'}
                aria-hidden="true"
              />
              {saved ? 'Saved' : 'Save'}
            </Button>
            <Link className="card-link" to={`/product/${product.slug}`} onClick={onClose}>
              Full details
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}
