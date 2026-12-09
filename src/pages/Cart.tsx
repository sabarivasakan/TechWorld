import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react'
import { formatPrice } from '../lib/format'
import { useAuth } from '../store/AuthProvider'
import { useStore } from '../store/StoreProvider'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { Breadcrumbs } from '../components/ui/Breadcrumbs'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { ProductImage } from '../components/shop/ProductCard'

export function Cart() {
  useDocumentTitle('Cart')
  const { cart, subtotal, setQuantity, removeFromCart, clearCart, getProductById } = useStore()
  const { user } = useAuth()
  const navigate = useNavigate()

  const lines = cart
    .map((line) => ({ line, product: getProductById(line.productId) }))
    .filter(
      (entry): entry is { line: (typeof cart)[number]; product: NonNullable<ReturnType<typeof getProductById>> } =>
        Boolean(entry.product),
    )

  const estimatedShipping = 0
  const total = subtotal + estimatedShipping

  return (
    <div className="page">
      <div className="wrap">
        <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'Cart' }]} />
        <div className="page-head">
          <div>
            <p className="eyebrow">Cart</p>
            <h1>Your cart.</h1>
          </div>
          <p className="lede">
            {lines.length
              ? 'Review your selected hardware below. Adjust quantities, then continue to checkout when you are ready.'
              : 'Nothing in your cart yet. Browse our laptops, gaming gear and accessories to begin.'}
          </p>
        </div>

        {lines.length ? (
          <div className="cart-layout">
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, marginBottom: 10 }}>
                <p className="shop-count">
                  <strong>{lines.length}</strong> {lines.length === 1 ? 'item' : 'items'}
                </p>
                <button type="button" className="filter-clear" onClick={() => clearCart()}>
                  Clear cart
                </button>
              </div>

              <div className="cart-lines">
                {lines.map(({ line, product }) => (
                  <div className="cart-line" key={product.id}>
                    <Link to={`/product/${product.slug}`} tabIndex={-1} aria-hidden="true">
                      <ProductImage
                        className="cart-line__media"
                        src={product.images[0].src}
                        alt=""
                        width={208}
                        height={156}
                      />
                    </Link>
                    <div className="cart-line__body">
                      <p className="cart-line__brand">{product.brand}</p>
                      <p>
                        <Link className="cart-line__name" to={`/product/${product.slug}`}>
                          {product.name}
                        </Link>
                      </p>
                      <p style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>
                        {formatPrice(product.price)} each
                      </p>
                      <div className="cart-line__controls">
                        <div className="qty">
                          <button
                            type="button"
                            onClick={() => setQuantity(product.id, line.quantity - 1)}
                            aria-label={`Decrease quantity of ${product.name}`}
                          >
                            <Minus size={14} aria-hidden="true" />
                          </button>
                          <span className="qty__value" aria-live="polite">
                            {line.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => setQuantity(product.id, line.quantity + 1)}
                            disabled={line.quantity >= 99}
                            aria-label={`Increase quantity of ${product.name}`}
                          >
                            <Plus size={14} aria-hidden="true" />
                          </button>
                        </div>
                        <button
                          type="button"
                          className="cart-line__remove"
                          onClick={() => removeFromCart(product.id)}
                          aria-label={`Remove ${product.name} from cart`}
                        >
                          <Trash2 size={13} aria-hidden="true" style={{ display: 'inline', marginRight: 4 }} />
                          Remove
                        </button>
                      </div>
                    </div>
                    <p className="cart-line__price">{formatPrice(product.price * line.quantity)}</p>
                  </div>
                ))}
              </div>

              <div style={{ marginTop: 22, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <Button to="/shop" variant="quiet">
                  Continue shopping
                </Button>
              </div>
            </div>

            <aside className="cart-summary" aria-labelledby="summary-title">
              <h2 id="summary-title">Order summary</h2>

              <div className="summary-row">
                <span>Subtotal</span>
                <span>{formatPrice(subtotal)}</span>
              </div>
              <div className="summary-row">
                <span>Shipping</span>
                <span>Preview ({formatPrice(0)})</span>
              </div>
              <div className="summary-row summary-row--total">
                <span>Total</span>
                <span>{formatPrice(total)}</span>
              </div>

              <Button
                block
                onClick={() =>
                  navigate(user ? '/checkout' : '/login?next=%2Fcheckout')
                }
              >
                {user ? 'Proceed to checkout' : 'Sign in to checkout'}
                <ArrowRight size={16} aria-hidden="true" />
              </Button>
              <p className="cart-note">
                {user
                  ? 'Demo checkout: your order is saved to your account, but no payment is collected.'
                  : 'You can browse and build a cart as a guest. Signing in is only required when you place the order.'}
              </p>
            </aside>
          </div>
        ) : (
          <EmptyState
            title="Your cart is empty"
            icon={<ShoppingBag size={30} strokeWidth={1.4} aria-hidden="true" />}
            actions={
              <>
                <Button to="/shop">Explore our products</Button>
                <Button to="/categories" variant="quiet">
                  Browse categories
                </Button>
              </>
            }
          >
            Add a laptop, monitor or desk accessory to preview your cart. Saved contents remain on
            this device.
          </EmptyState>
        )}
      </div>
    </div>
  )
}
