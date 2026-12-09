import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  CheckCircle2,
  LockKeyhole,
  ShoppingBag,
} from 'lucide-react'
import { apiRequest } from '../lib/api'
import { formatPrice } from '../lib/format'
import { useAuth } from '../store/AuthProvider'
import { useStore } from '../store/StoreProvider'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { Breadcrumbs } from '../components/ui/Breadcrumbs'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { OrderTracker } from '../components/shop/OrderTracker'
import { ProductImage } from '../components/shop/ProductCard'
import type { Order } from '../types'

type Fields = {
  customerName: string
  email: string
  phone: string
  address: string
  city: string
  postalCode: string
  country: string
}

type Errors = Partial<Record<keyof Fields, string>>

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export function Checkout() {
  useDocumentTitle('Checkout')
  const navigate = useNavigate()
  const { user, token } = useAuth()
  const { cart, subtotal, clearCart, getProductById } = useStore()

  const [fields, setFields] = useState<Fields>({
    customerName: user?.name ?? '',
    email: user?.email ?? '',
    phone: '',
    address: '',
    city: '',
    postalCode: '',
    country: 'United States',
  })
  const [errors, setErrors] = useState<Errors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [placedOrder, setPlacedOrder] = useState<Order | null>(null)

  // If the profile loads after the page, fill in the contact details.
  useEffect(() => {
    if (!user) return
    setFields((current) => ({
      ...current,
      customerName: current.customerName || user.name,
      email: current.email || user.email,
    }))
  }, [user])

  const lines = cart
    .map((line) => ({ line, product: getProductById(line.productId) }))
    .filter(
      (entry): entry is {
        line: (typeof cart)[number]
        product: NonNullable<ReturnType<typeof getProductById>>
      } => Boolean(entry.product),
    )

  function update<K extends keyof Fields>(key: K, value: Fields[K]) {
    setFields((current) => ({ ...current, [key]: value }))
    setErrors((current) => ({ ...current, [key]: undefined }))
  }

  function validate(): Errors {
    const next: Errors = {}

    if (fields.customerName.trim().length < 2) {
      next.customerName = 'Please enter your full name.'
    }
    if (!emailPattern.test(fields.email.trim())) {
      next.email = 'Enter a valid email address.'
    }
    if (fields.address.trim().length < 5) {
      next.address = 'Please enter your street address.'
    }
    if (fields.city.trim().length < 2) {
      next.city = 'Please enter your city.'
    }
    if (fields.postalCode.trim().length < 3) {
      next.postalCode = 'Please enter your postal code.'
    }
    if (fields.country.trim().length < 2) {
      next.country = 'Please enter your country.'
    }

    return next
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)

    if (!token) {
      setFormError('Your session has expired. Please sign in again.')
      return
    }

    if (lines.length === 0) {
      setFormError('Your cart is empty.')
      return
    }

    const nextErrors = validate()
    setErrors(nextErrors)

    if (Object.keys(nextErrors).length > 0) {
      const firstKey = Object.keys(nextErrors)[0]
      document.getElementById(`checkout-${firstKey}`)?.focus()
      return
    }

    setSubmitting(true)

    try {
      const order = await apiRequest<Order>('/api/orders', {
        method: 'POST',
        token,
        body: {
          items: cart.map((line) => ({
            product_id: line.productId,
            quantity: line.quantity,
          })),
          customer_name: fields.customerName.trim(),
          email: fields.email.trim(),
          phone: fields.phone.trim() || null,
          address: fields.address.trim(),
          city: fields.city.trim(),
          postal_code: fields.postalCode.trim(),
          country: fields.country.trim(),
        },
      })

      setPlacedOrder(order)
      clearCart({ silent: true })
      window.scrollTo({ top: 0, behavior: 'instant' })
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : 'Could not place the order. Please try again.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  if (placedOrder) {
    return (
      <div className="page">
        <div className="wrap">
          <Breadcrumbs
            items={[
              { label: 'Home', to: '/' },
              { label: 'Checkout', to: '/cart' },
              { label: 'Order placed' },
            ]}
          />

          <div className="checkout-confirm">
            <CheckCircle2 size={44} strokeWidth={1.5} aria-hidden="true" />
            <p className="eyebrow">Order placed</p>
            <h1>Thank you, {placedOrder.customer_name.split(' ')[0]}.</h1>
            <p>
              Order <strong>TW-{String(placedOrder.id).padStart(5, '0')}</strong> has been saved to
              your account. A confirmation would normally be emailed to{' '}
              <strong>{placedOrder.email}</strong>; this demo does not send email.
            </p>

            <div className="checkout-confirm__summary">
              {placedOrder.items.map((item) => (
                <div className="order-line" key={item.product_id}>
                  <span>
                    {item.product_name} × {item.quantity}
                  </span>
                  <span>{formatPrice(item.line_total)}</span>
                </div>
              ))}
              <div className="order-card__foot">
                <span>Total</span>
                <span>{formatPrice(placedOrder.total)}</span>
              </div>
            </div>

            <div className="checkout-confirm__tracker">
              <OrderTracker order={placedOrder} />
            </div>

            <div className="checkout-confirm__actions">
              <Button to="/shop">
                Continue shopping
                <ArrowRight size={16} aria-hidden="true" />
              </Button>
              <Button to="/account" variant="quiet">
                Track order on Account
              </Button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (lines.length === 0) {
    return (
      <div className="page">
        <div className="wrap">
          <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'Checkout' }]} />
          <div className="page-head">
            <div>
              <p className="eyebrow">Checkout</p>
              <h1>Your cart is empty.</h1>
            </div>
          </div>
          <EmptyState
            title="Nothing to check out yet"
            icon={<ShoppingBag size={30} strokeWidth={1.4} aria-hidden="true" />}
            actions={<Button to="/shop">Explore our products</Button>}
          >
            Add a laptop, monitor or accessory to your cart, then come back here to place the
            order.
          </EmptyState>
        </div>
      </div>
    )
  }

  return (
    <div className="page">
      <div className="wrap">
        <Breadcrumbs
          items={[
            { label: 'Home', to: '/' },
            { label: 'Cart', to: '/cart' },
            { label: 'Checkout' },
          ]}
        />

        <div className="page-head">
          <div>
            <p className="eyebrow">Checkout</p>
            <h1>Almost yours.</h1>
          </div>
          <p className="lede">
            You are signed in as <strong>{user?.email}</strong>. Confirm your delivery details and
            place the order. No payment is collected in this demo.
          </p>
        </div>

        <div className="checkout-layout">
          <form className="checkout-form" onSubmit={onSubmit} noValidate>
            <section className="checkout-section">
              <h2>Contact</h2>
              <div className="checkout-form__row">
                <div className="field">
                  <label htmlFor="checkout-customerName">Full name</label>
                  <input
                    id="checkout-customerName"
                    name="customerName"
                    autoComplete="name"
                    value={fields.customerName}
                    onChange={(event) => update('customerName', event.target.value)}
                    aria-invalid={errors.customerName ? 'true' : undefined}
                  />
                  {errors.customerName ? (
                    <p className="field__error" role="alert">
                      {errors.customerName}
                    </p>
                  ) : null}
                </div>

                <div className="field">
                  <label htmlFor="checkout-email">Email</label>
                  <input
                    id="checkout-email"
                    name="email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    spellCheck={false}
                    value={fields.email}
                    onChange={(event) => update('email', event.target.value)}
                    aria-invalid={errors.email ? 'true' : undefined}
                  />
                  {errors.email ? (
                    <p className="field__error" role="alert">
                      {errors.email}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="field" style={{ marginTop: 16 }}>
                <label htmlFor="checkout-phone">Phone (optional)</label>
                <input
                  id="checkout-phone"
                  name="phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="For delivery updates…"
                  value={fields.phone}
                  onChange={(event) => update('phone', event.target.value)}
                />
              </div>
            </section>

            <section className="checkout-section">
              <h2>Shipping address</h2>

              <div className="field">
                <label htmlFor="checkout-address">Street address</label>
                <input
                  id="checkout-address"
                  name="address"
                  autoComplete="street-address"
                  placeholder="12 Market Street, Apt 4…"
                  value={fields.address}
                  onChange={(event) => update('address', event.target.value)}
                  aria-invalid={errors.address ? 'true' : undefined}
                />
                {errors.address ? (
                  <p className="field__error" role="alert">
                    {errors.address}
                  </p>
                ) : null}
              </div>

              <div className="checkout-form__row" style={{ marginTop: 16 }}>
                <div className="field">
                  <label htmlFor="checkout-city">City</label>
                  <input
                    id="checkout-city"
                    name="city"
                    autoComplete="address-level2"
                    value={fields.city}
                    onChange={(event) => update('city', event.target.value)}
                    aria-invalid={errors.city ? 'true' : undefined}
                  />
                  {errors.city ? (
                    <p className="field__error" role="alert">
                      {errors.city}
                    </p>
                  ) : null}
                </div>

                <div className="field">
                  <label htmlFor="checkout-postalCode">Postal code</label>
                  <input
                    id="checkout-postalCode"
                    name="postalCode"
                    autoComplete="postal-code"
                    value={fields.postalCode}
                    onChange={(event) => update('postalCode', event.target.value)}
                    aria-invalid={errors.postalCode ? 'true' : undefined}
                  />
                  {errors.postalCode ? (
                    <p className="field__error" role="alert">
                      {errors.postalCode}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="field" style={{ marginTop: 16 }}>
                <label htmlFor="checkout-country">Country</label>
                <input
                  id="checkout-country"
                  name="country"
                  autoComplete="country-name"
                  value={fields.country}
                  onChange={(event) => update('country', event.target.value)}
                  aria-invalid={errors.country ? 'true' : undefined}
                />
                {errors.country ? (
                  <p className="field__error" role="alert">
                    {errors.country}
                  </p>
                ) : null}
              </div>
            </section>

            <section className="checkout-section">
              <h2>Payment</h2>
              <p className="checkout-payment-note">
                <LockKeyhole size={16} aria-hidden="true" />
                <span>
                  Demo checkout. No card details are requested and no payment is taken. Placing the
                  order records it in the local SQLite database.
                </span>
              </p>
            </section>

            {formError ? (
              <p className="auth-form__error" role="alert">
                {formError}
              </p>
            ) : null}

            <Button type="submit" block disabled={submitting}>
              {submitting ? 'Placing order…' : 'Place order'}
              {submitting ? null : <ArrowRight size={16} aria-hidden="true" />}
            </Button>

            <p className="auth-note">
              Need to change something? <Link to="/cart">Return to your cart</Link>.
            </p>
          </form>

          <aside className="checkout-summary" aria-labelledby="checkout-summary-title">
            <h2 id="checkout-summary-title">Order summary</h2>

            <div className="checkout-lines">
              {lines.map(({ line, product }) => (
                <div className="checkout-line" key={product.id}>
                  <ProductImage
                    src={product.images[0].src}
                    alt=""
                    width={112}
                    height={84}
                  />
                  <div>
                    <p className="checkout-line__name">{product.name}</p>
                    <p className="checkout-line__meta">
                      {product.brand} · Qty {line.quantity}
                    </p>
                  </div>
                  <p className="checkout-line__price">
                    {formatPrice(product.price * line.quantity)}
                  </p>
                </div>
              ))}
            </div>

            <div className="summary-row" style={{ marginTop: 16 }}>
              <span>Subtotal</span>
              <span>{formatPrice(subtotal)}</span>
            </div>
            <div className="summary-row">
              <span>Shipping</span>
              <span>Free</span>
            </div>
            <div className="summary-row summary-row--total">
              <span>Total</span>
              <span>{formatPrice(subtotal)}</span>
            </div>

            <p className="cart-note">
              You can browse and fill a cart as a guest. A free TechWorld account is only required
              when you place the order.
            </p>

            <button
              type="button"
              className="filter-clear"
              style={{ marginTop: 10 }}
              onClick={() => navigate('/cart')}
            >
              Edit cart
            </button>
          </aside>
        </div>
      </div>
    </div>
  )
}
