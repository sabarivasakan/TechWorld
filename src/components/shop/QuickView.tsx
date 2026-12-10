import { useEffect, useRef } from 'react'
import { ArrowRight, ExternalLink, X } from 'lucide-react'
import type { Product } from '../../types'
import { useFocusTrap } from '../../hooks/useFocusTrap'
import { useStore } from '../../store/StoreProvider'
import { Button } from '../ui/Button'
import { Price } from './Price'
import { ProductImage } from './ProductCard'
import { Stock } from './Stock'

export function QuickView({ product, onClose }: { product: Product | null; onClose: () => void }) {
  const { addToCart } = useStore()
  const dialogRef = useRef<HTMLDivElement | null>(null)
  useFocusTrap(dialogRef, Boolean(product), onClose)

  useEffect(() => {
    if (!product) return
    document.body.classList.add('no-scroll')
    return () => document.body.classList.remove('no-scroll')
  }, [product])

  if (!product) return null

  const out = product.stock === 'out-of-stock' || product.priceStatus === 'unavailable' || product.price <= 0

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
        <button
          type="button"
          className="dialog__close"
          onClick={onClose}
          aria-label="Close quick view"
        >
          <X size={18} strokeWidth={1.8} aria-hidden="true" />
        </button>

        <div className="quickview__media">
          <ProductImage
            src={product.images[0]?.src ?? '/placeholder.svg'}
            alt={product.images[0]?.alt ?? product.name}
            eager
          />
        </div>

        <div className="quickview__body">
          <p className="eyebrow">{product.brand}</p>
          <h2 id="quickview-title" style={{ fontSize: '1.35rem' }}>
            {product.name}
          </h2>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
            <Price price={product.price} status={product.priceStatus} showIndicativeTag />
            <Stock state={product.stock} />
          </div>

          <p className="pdp__description" style={{ fontSize: '0.9rem' }}>
            {product.summary}
          </p>

          {product.specs.length > 0 ? (
            <dl style={{ borderTop: '1px solid var(--line)', paddingTop: 10 }}>
              {product.specs.slice(0, 4).map((spec) => (
                <div key={spec.label} className="spec-row" style={{ paddingInline: 0 }}>
                  <dt>{spec.label}</dt>
                  <dd>{spec.value}</dd>
                </div>
              ))}
            </dl>
          ) : null}

          {product.insight?.tradeoff ? (
            <p className="field__hint" style={{ borderLeft: '2px solid var(--line-strong)', paddingLeft: 10 }}>
              Editorial tradeoff: {product.insight.tradeoff}
            </p>
          ) : null}

          {product.verifiedDate ? (
            <p className="field__hint">
              Checked {product.verifiedDate}
              {product.sourceUrl ? (
                <>
                  {' · '}
                  <a
                    href={product.sourceUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="link-underline"
                    style={{ fontSize: '0.78rem' }}
                  >
                    Source reference <ExternalLink size={12} aria-hidden="true" />
                  </a>
                </>
              ) : null}
              {product.docsUrl ? (
                <>
                  {' · '}
                  <a
                    href={product.docsUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="link-underline"
                    style={{ fontSize: '0.78rem' }}
                  >
                    Official docs <ExternalLink size={12} aria-hidden="true" />
                  </a>
                </>
              ) : null}
            </p>
          ) : null}

          <div className="quickview__actions">
            <Button
              variant="primary"
              disabled={out}
              onClick={() => {
                addToCart(product.id)
                onClose()
              }}
            >
              {out ? 'Unavailable in cart' : 'Add to cart'}
            </Button>
            <Button variant="quiet" to={`/product/${product.slug}`}>
              <span>Full details</span>
              <ArrowRight size={15} aria-hidden="true" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
