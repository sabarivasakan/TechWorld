import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ExternalLink, Heart, Info, ShoppingBag } from 'lucide-react'
import { getCategory, relatedProducts } from '../data/products'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { useStore } from '../store/StoreProvider'
import type { Product } from '../types'
import { Price } from '../components/shop/Price'
import { ProductCard, ProductImage } from '../components/shop/ProductCard'
import { ProductComments } from '../components/shop/ProductComments'
import { QuickView } from '../components/shop/QuickView'
import { Stock } from '../components/shop/Stock'
import { Breadcrumbs } from '../components/ui/Breadcrumbs'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { SectionHead } from '../components/ui/SectionHead'

export function ProductDetail() {
  const { slug } = useParams<{ slug: string }>()
  const { getProduct, addToCart, toggleWishlist, isWishlisted } = useStore()
  const product = slug ? getProduct(slug) : undefined

  const [selectedImageIndex, setSelectedImageIndex] = useState(0)
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null)

  useDocumentTitle(product ? product.name : 'Product not found')

  useEffect(() => {
    setSelectedImageIndex(0)
  }, [slug])

  if (!product) {
    return (
      <section className="page">
        <div className="wrap">
          <EmptyState
            title="Product not found"
            actions={<Button to="/shop" variant="primary">Return to Shop</Button>}
          >
            This item may have been removed or the URL slug does not match an active catalog SKU.
          </EmptyState>
        </div>
      </section>
    )
  }

  const category = getCategory(product.category)
  const images = product.images.length
    ? product.images
    : [{ src: '/placeholder.svg', alt: product.name }]
  const activeImage = images[selectedImageIndex] ?? images[0]
  const isUnavailable = product.priceStatus === 'unavailable' || product.price <= 0
  const out = product.stock === 'out-of-stock' || isUnavailable
  const saved = isWishlisted(product.id)
  const related = relatedProducts(product, 4)

  const priceStatusCopy =
    product.priceStatus === 'unavailable'
      ? 'Not officially sold directly in India · Listed for reference only'
      : product.priceStatus === 'indicative'
        ? `Indicative reference INR price${product.verifiedDate ? ` · Checked ${product.verifiedDate}` : ''}`
        : `India retail reference verified${product.verifiedDate ? ` ${product.verifiedDate}` : ''}`

  return (
    <section className="page">
      <div className="wrap">
        <Breadcrumbs
          items={[
            { label: 'Home', to: '/' },
            { label: 'Shop', to: '/shop' },
            ...(category ? [{ label: category.name, to: `/shop?category=${category.id}` }] : []),
            { label: product.name },
          ]}
        />

        <div className="pdp">
          <div className="pdp__gallery">
            <div className="pdp__main">
              <ProductImage src={activeImage.src} alt={activeImage.alt} eager />
            </div>

            {images.length > 1 ? (
              <div className="pdp__thumbs" aria-label="Product views">
                {images.map((image, idx) => (
                  <button
                    key={`${image.src}-${idx}`}
                    type="button"
                    className="pdp__thumb"
                    aria-current={idx === selectedImageIndex ? 'true' : undefined}
                    onClick={() => setSelectedImageIndex(idx)}
                    aria-label={`View image ${idx + 1} of ${product.name}`}
                  >
                    <ProductImage src={image.src} alt="" width={120} height={90} eager />
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <div className="pdp__info">
            <p className="pdp__brand">{product.brand}</p>
            <h1>{product.name}</h1>

            <div className="pdp__availability">
              <span className="pdp__price">
                <Price price={product.price} status={product.priceStatus} showIndicativeTag />
              </span>
              <Stock state={product.stock} />
            </div>

            <div className="pdp__provenance">
              <span>{priceStatusCopy}</span>
              {product.sourceUrl ? (
                <a href={product.sourceUrl} target="_blank" rel="noreferrer noopener">
                  Manufacturer / retail source{' '}
                  <ExternalLink size={12} style={{ display: 'inline', verticalAlign: 'middle' }} aria-hidden="true" />
                </a>
              ) : null}
              {product.docsUrl ? (
                <a href={product.docsUrl} target="_blank" rel="noreferrer noopener">
                  Official documentation / specs{' '}
                  <ExternalLink size={12} style={{ display: 'inline', verticalAlign: 'middle' }} aria-hidden="true" />
                </a>
              ) : null}
            </div>

            <p className="pdp__description">{product.description}</p>

            <div className="pdp__buy">
              <Button
                variant="primary"
                disabled={out}
                onClick={() => addToCart(product.id, 1)}
              >
                <ShoppingBag size={17} aria-hidden="true" />
                <span>{out ? 'Out of stock' : 'Add to cart'}</span>
              </Button>

              <button
                type="button"
                className="wish-btn"
                aria-pressed={saved}
                onClick={() => toggleWishlist(product.id)}
              >
                <Heart size={17} fill={saved ? 'currentColor' : 'none'} aria-hidden="true" />
                <span>{saved ? 'Saved' : 'Save'}</span>
              </button>

              <Link to="/shop" className="btn btn--quiet">
                Back to catalog
              </Link>
            </div>

            {product.specs.length > 0 ? (
              <div className="pdp__specs">
                <div className="pdp__specs-head">Verified hardware specifications</div>
                <dl>
                  {product.specs.map((spec) => (
                    <div key={spec.label} className="spec-row">
                      <dt>{spec.label}</dt>
                      <dd>{spec.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ) : null}
          </div>
        </div>

        {product.insight ? (
          <section className="insight-box" aria-labelledby="insight-heading">
            <div className="insight-box__head">
              <div>
                <p className="eyebrow">
                  <Info size={14} aria-hidden="true" />
                  <span>TechWorld Product Insight</span>
                </p>
                <h2 id="insight-heading" style={{ marginTop: 6, fontSize: '1.25rem' }}>
                  Editorial summary & practical tradeoffs
                </h2>
              </div>
              <span className="badge badge--accent">Editorial summary · Not a customer review</span>
            </div>

            <div className="insight-grid">
              <article className="insight-item">
                <h3>Who it suits</h3>
                <p>{product.insight.whoItSuits}</p>
              </article>
              <article className="insight-item">
                <h3>What stands out</h3>
                <p>{product.insight.whatStandsOut}</p>
              </article>
              <article className="insight-item">
                <h3>Key tradeoff</h3>
                <p>{product.insight.tradeoff}</p>
              </article>
            </div>

            <p className="insight-box__foot">{product.insight.sourceNote}</p>
          </section>
        ) : null}

        <ProductComments slug={product.slug} />

        <div className="related">
          <SectionHead
            eyebrow="Compare alternatives"
            title="More options in the catalog"
            action={
              <Link to="/shop" className="link-underline">
                Browse full catalog
              </Link>
            }
          />
          <div className="product-grid">
            {related.map((item) => (
              <ProductCard
                key={item.id}
                product={item}
                onQuickView={setQuickViewProduct}
              />
            ))}
          </div>
        </div>
      </div>

      <QuickView product={quickViewProduct} onClose={() => setQuickViewProduct(null)} />
    </section>
  )
}
