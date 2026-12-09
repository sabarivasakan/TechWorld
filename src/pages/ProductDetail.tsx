import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  Check,
  Heart,
  Info,
  Minus,
  Plus,
  ShoppingBag,
} from 'lucide-react'
import { getCategory } from '../data/products'
import { apiRequest } from '../lib/api'
import { useStore } from '../store/StoreProvider'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { Breadcrumbs } from '../components/ui/Breadcrumbs'
import { Button } from '../components/ui/Button'
import { SectionHead } from '../components/ui/SectionHead'
import { ProductCard, ProductImage } from '../components/shop/ProductCard'
import { Price } from '../components/shop/Price'
import { Stock } from '../components/shop/Stock'
import { QuickView } from '../components/shop/QuickView'
import { ProductComments } from '../components/shop/ProductComments'
import { NotFound } from './NotFound'
import type { Product } from '../types'

export function ProductDetail() {
  const { slug } = useParams<{ slug: string }>()
  const { products, getProduct, addToCart, toggleWishlist, isWishlisted } = useStore()
  const storeProduct = slug ? getProduct(slug) : undefined
  const [fetchedProduct, setFetchedProduct] = useState<Product | null>(null)
  const [checkingRemote, setCheckingRemote] = useState(false)
  const [imageIndex, setImageIndex] = useState(0)
  const [quantity, setQuantity] = useState(1)
  const [quickView, setQuickView] = useState<Product | null>(null)

  const product = storeProduct ?? fetchedProduct ?? undefined

  useDocumentTitle(product ? product.name : 'Product not found')

  useEffect(() => {
    setImageIndex(0)
    setQuantity(1)
  }, [product?.id])

  useEffect(() => {
    if (!slug || storeProduct) {
      setFetchedProduct(null)
      setCheckingRemote(false)
      return
    }
    let active = true
    setCheckingRemote(true)
    apiRequest<Omit<Product, 'releasedAt'> & { released_at?: string | null }>(
      `/api/products/${encodeURIComponent(slug)}`,
    )
      .then((raw) => {
        if (active) {
          setFetchedProduct({
            ...raw,
            badge: raw.featured ? 'Featured' : undefined,
            releasedAt: raw.released_at ?? '',
          })
        }
      })
      .catch(() => {
        if (active) setFetchedProduct(null)
      })
      .finally(() => {
        if (active) setCheckingRemote(false)
      })

    return () => {
      active = false
    }
  }, [slug, storeProduct])

  if (!product && checkingRemote) {
    return (
      <div className="page">
        <div className="wrap">
          <div className="page-loader" aria-live="polite">
            <p>Loading product…</p>
          </div>
        </div>
      </div>
    )
  }

  if (!product) return <NotFound />

  const category = getCategory(product.category)
  const sameCategory = products.filter(
    (candidate) => candidate.id !== product.id && candidate.category === product.category,
  )
  const extras = products.filter(
    (candidate) => candidate.id !== product.id && candidate.category !== product.category,
  )
  const related = [...sameCategory, ...extras].slice(0, 4)
  const soldOut = product.stock === 'out-of-stock'
  const saved = isWishlisted(product.id)
  const activeImage = product.images[imageIndex] ?? product.images[0] ?? { src: '/placeholder.svg', alt: product.name }

  return (
    <div className="page">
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
              <ProductImage src={activeImage.src} alt={activeImage.alt} eager width={1200} height={900} />
            </div>
            <div className="pdp__thumbs">
              {product.images.map((image, index) => (
                <button
                  key={`${image.src}-${index}`}
                  type="button"
                  className="pdp__thumb"
                  aria-pressed={imageIndex === index}
                  aria-label={`Show image ${index + 1} of ${product.images.length}`}
                  onClick={() => setImageIndex(index)}
                >
                  <ProductImage src={image.src} alt="" width={240} height={180} />
                </button>
              ))}
            </div>
          </div>

          <div className="pdp__info">
            <p className="pdp__brand">
              {product.brand} ·{' '}
              {category ? (
                <Link to={`/shop?category=${category.id}`} style={{ textDecoration: 'underline', textUnderlineOffset: 3 }}>
                  {category.name}
                </Link>
              ) : null}
            </p>
            <h1>{product.name}</h1>
            <div className="pdp__availability">
              <Stock state={product.stock} />
              {product.badge ? <span className="badge badge--accent">{product.badge}</span> : null}
            </div>

            <div className="pdp__price">
              <Price price={product.price} />
            </div>

            <p className="pdp__description">{product.description}</p>

            <div className="pdp__buy">
              <div className="qty" aria-label="Quantity">
                <button
                  type="button"
                  onClick={() => setQuantity((value) => Math.max(1, value - 1))}
                  disabled={quantity <= 1}
                  aria-label="Decrease quantity"
                >
                  <Minus size={15} aria-hidden="true" />
                </button>
                <span className="qty__value" aria-live="polite">
                  {quantity}
                </span>
                <button
                  type="button"
                  onClick={() => setQuantity((value) => Math.min(99, value + 1))}
                  disabled={quantity >= 99}
                  aria-label="Increase quantity"
                >
                  <Plus size={15} aria-hidden="true" />
                </button>
              </div>
              <Button
                onClick={() => addToCart(product.id, quantity)}
                disabled={soldOut}
              >
                <ShoppingBag size={16} strokeWidth={1.6} aria-hidden="true" />
                {soldOut ? 'Out of stock' : 'Add to cart'}
              </Button>
              <Button
                variant="quiet"
                onClick={() => toggleWishlist(product.id)}
                aria-pressed={saved}
                aria-label={saved ? 'Remove from wishlist' : 'Save to wishlist'}
              >
                <Heart
                  size={17}
                  strokeWidth={1.6}
                  fill={saved ? 'currentColor' : 'none'}
                  aria-hidden="true"
                />
                {saved ? 'Saved' : 'Save'}
              </Button>
            </div>

            {soldOut ? (
              <p className="pdp__note">
                <Info size={15} aria-hidden="true" />
                Currently listed as out of stock in this mock catalogue.{' '}
                <Link to="/shop" style={{ textDecoration: 'underline', textUnderlineOffset: 3 }}>
                  Browse similar gear
                </Link>
                .
              </p>
            ) : (
              <p className="pdp__note">
                <Check size={15} aria-hidden="true" />
                Available to add to your local demonstration cart and wishlist.
              </p>
            )}

            <div className="pdp__specs">
              <h2>Specifications</h2>
              <dl>
                {product.specs.map((spec) => (
                  <div className="spec-row" key={spec.label}>
                    <dt>{spec.label}</dt>
                    <dd>{spec.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </div>

        <ProductComments slug={product.slug} />

        <section className="related" aria-labelledby="related-title">
          <SectionHead
            id="related-title"
            eyebrow="Related Products"
            title="Pair with matching hardware"
            aside="Explore additional hardware and peripherals from the TechWorld catalogue."
            action={
              <Link className="link-underline" to={`/shop?category=${product.category}`}>
                More in {category?.name ?? 'this category'}
              </Link>
            }
          />
          <div className="acc-grid">
            {related.map((item) => (
              <ProductCard key={item.id} product={item} onQuickView={setQuickView} />
            ))}
          </div>
        </section>
      </div>

      <QuickView product={quickView} onClose={() => setQuickView(null)} />
    </div>
  )
}
