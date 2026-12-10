import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, LoaderCircle, LogOut, PackageOpen, RefreshCw, UserRound } from 'lucide-react'
import { apiRequest } from '../lib/api'
import { formatDate, formatPrice } from '../lib/format'
import { getOrderStatusLabel, normalizeOrderStatus } from '../lib/orders'
import { useAuth } from '../store/AuthProvider'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { Breadcrumbs } from '../components/ui/Breadcrumbs'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { OrderTracker } from '../components/shop/OrderTracker'
import type { Order } from '../types'

export function Account() {
  useDocumentTitle('Account')
  const navigate = useNavigate()
  const { user, token, logout } = useAuth()

  const [orders, setOrders] = useState<Order[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [signingOut, setSigningOut] = useState(false)

  const loadOrders = useCallback(
    async (silent = false) => {
      if (!token) {
        setLoading(false)
        return
      }
      if (silent) setRefreshing(true)
      else setLoading(true)
      setError(null)

      try {
        const data = await apiRequest<Order[]>('/api/orders', { token })
        setOrders(data)
      } catch (requestError) {
        setError(
          requestError instanceof Error
            ? requestError.message
            : 'Could not load your orders. Please try again.',
        )
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [token],
  )

  useEffect(() => {
    void loadOrders(false)
  }, [loadOrders])

  // Refresh silently when returning to this tab or placing an order from Rioto chat.
  useEffect(() => {
    function onFocus() {
      if (document.visibilityState === 'visible') {
        void loadOrders(true)
      }
    }
    function onOrdersUpdated() {
      void loadOrders(true)
    }
    window.addEventListener('focus', onFocus)
    window.addEventListener('techworld:orders-updated', onOrdersUpdated)
    document.addEventListener('visibilitychange', onFocus)
    return () => {
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('techworld:orders-updated', onOrdersUpdated)
      document.removeEventListener('visibilitychange', onFocus)
    }
  }, [loadOrders])

  async function onSignOut() {
    setSigningOut(true)
    await logout()
    navigate('/', { replace: true })
  }

  if (!user) return null

  const firstName = user.name.split(' ')[0]
  const orderCount = orders.length

  return (
    <div className="page">
      <div className="wrap">
        <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'Account' }]} />

        <div className="page-head">
          <div>
            <p className="eyebrow">Your account</p>
            <h1>Hello, {firstName}.</h1>
          </div>
          <p className="lede">
            Your TechWorld profile and order history live here. Browsing stays open to everyone;
            signing in only matters when you place an order.
          </p>
        </div>

        <div className="account-layout">
          <aside className="account-card" aria-labelledby="account-details-title">
            <h2 id="account-details-title">Profile</h2>

            <dl className="account-meta">
              <div>
                <dt>Name</dt>
                <dd>{user.name}</dd>
              </div>
              <div>
                <dt>Email</dt>
                <dd>{user.email}</dd>
              </div>
              <div>
                <dt>Member since</dt>
                <dd>{formatDate(user.created_at)}</dd>
              </div>
              <div>
                <dt>Orders</dt>
                <dd>{loading ? '…' : orderCount}</dd>
              </div>
            </dl>

            <Button
              variant="quiet"
              block
              onClick={onSignOut}
              disabled={signingOut}
              style={{ marginTop: 20 }}
            >
              <LogOut size={16} aria-hidden="true" />
              {signingOut ? 'Signing out…' : 'Sign out'}
            </Button>

            <p className="auth-note">
              <UserRound size={13} aria-hidden="true" style={{ display: 'inline', marginRight: 4 }} />
              Keep browsing as a guest any time. Your cart is saved in this browser.
            </p>
          </aside>

          <section aria-labelledby="order-history-title">
            <div className="account-orders-head">
              <h2 id="order-history-title">Order history</h2>
              <div className="account-orders-actions">
                <Button
                  type="button"
                  variant="quiet"
                  size="sm"
                  onClick={() => void loadOrders(true)}
                  disabled={loading || refreshing}
                >
                  <RefreshCw size={14} className={refreshing ? 'spin' : undefined} aria-hidden="true" />
                  {refreshing ? 'Refreshing…' : 'Refresh status'}
                </Button>
                <Button to="/shop" variant="quiet" size="sm">
                  Shop again
                  <ArrowRight size={14} aria-hidden="true" />
                </Button>
              </div>
            </div>

            {loading ? (
              <div className="page-loader" aria-live="polite">
                <LoaderCircle className="spin" size={22} aria-hidden="true" />
                <p>Loading your orders…</p>
              </div>
            ) : error ? (
              <div className="auth-form__error" role="alert">
                {error}
              </div>
            ) : orders.length === 0 ? (
              <EmptyState
                title="No orders yet"
                icon={<PackageOpen size={30} strokeWidth={1.4} aria-hidden="true" />}
                actions={<Button to="/shop">Start shopping</Button>}
              >
                When you place an order, it will appear here with its products and total.
              </EmptyState>
            ) : (
              <div className="account-orders">
                {orders.map((order) => {
                  const statusSlug = normalizeOrderStatus(order.status)
                  const statusLabel = getOrderStatusLabel(order.status)
                  return (
                    <article className="order-card" key={order.id}>
                      <div className="order-card__head">
                        <div>
                          <p className="order-card__id">
                            Order TW-{String(order.id).padStart(5, '0')}
                          </p>
                          <p className="order-card__date">Placed {formatDate(order.created_at)}</p>
                        </div>
                        <span className={`order-card__status order-card__status--${statusSlug}`}>
                          {statusLabel}
                        </span>
                      </div>

                      <OrderTracker order={order} />

                      <div className="order-card__items">
                        {order.items.map((item) => (
                          <div className="order-line" key={`${order.id}-${item.product_id}`}>
                            <span>
                              {item.product_name} × {item.quantity}
                            </span>
                            <span>{formatPrice(item.line_total)}</span>
                          </div>
                        ))}
                      </div>

                      <div className="order-card__foot">
                        <span>Total</span>
                        <span>{formatPrice(order.total)}</span>
                      </div>
                    </article>
                  )
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
