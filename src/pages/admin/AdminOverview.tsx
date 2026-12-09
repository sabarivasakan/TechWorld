import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowRight,
  CircleDollarSign,
  LoaderCircle,
  ShoppingBag,
  TrendingDown,
  TrendingUp,
  Users,
} from 'lucide-react'
import { SalesChart } from '../../components/admin/SalesChart'
import { fetchOverview } from '../../lib/adminApi'
import { formatDate, formatPrice } from '../../lib/format'
import { getOrderStatusLabel, normalizeOrderStatus } from '../../lib/orders'
import { useAdminAuth } from '../../store/AdminAuthProvider'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import type { AdminOverview as OverviewData } from '../../types'

export function AdminOverview() {
  useDocumentTitle('Admin overview')
  const { token } = useAdminAuth()
  const [data, setData] = useState<OverviewData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!token) return
    let active = true
    setLoading(true)
    setError(null)

    fetchOverview(token)
      .then((overview) => {
        if (active) setData(overview)
      })
      .catch((requestError) => {
        if (active) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : 'Could not load the dashboard.',
          )
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [token])

  if (loading && !data) {
    return (
      <div className="admin-loading admin-loading--inline">
        <LoaderCircle className="spin" size={22} aria-hidden="true" />
        <p>Loading store data…</p>
      </div>
    )
  }

  if (error && !data) {
    return (
      <div className="admin-card admin-card--error" role="alert">
        <AlertTriangle size={18} aria-hidden="true" />
        {error}
      </div>
    )
  }

  if (!data) return null

  const change = data.week_change_percent
  const ChangeIcon = change !== null && change < 0 ? TrendingDown : TrendingUp

  return (
    <div className="admin-page">
      <div className="admin-page__head">
        <div>
          <p className="admin-eyebrow">Overview</p>
          <h1>Store performance</h1>
          <p className="admin-page__lede">
            A live view of sales, stock and customers. Everything is read from the local
            SQLite database.
          </p>
        </div>
        <Link className="admin-btn admin-btn--ghost" to="/admin/products">
          Manage products
          <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </div>

      <div className="admin-stats">
        <article className="admin-stat">
          <span className="admin-stat__icon">
            <CircleDollarSign size={18} aria-hidden="true" />
          </span>
          <p className="admin-stat__label">Revenue</p>
          <p className="admin-stat__value">{formatPrice(data.revenue)}</p>
          <p className="admin-stat__hint">
            {formatPrice(data.week_revenue)} in the last 7 days
          </p>
        </article>

        <article className="admin-stat">
          <span className="admin-stat__icon">
            <ShoppingBag size={18} aria-hidden="true" />
          </span>
          <p className="admin-stat__label">Orders</p>
          <p className="admin-stat__value">{data.orders}</p>
          <p className="admin-stat__hint">
            {change === null ? (
              'No previous week to compare'
            ) : (
              <span className={change < 0 ? 'admin-delta admin-delta--down' : 'admin-delta'}>
                <ChangeIcon size={13} aria-hidden="true" />
                {change > 0 ? '+' : ''}
                {change}% revenue vs last week
              </span>
            )}
          </p>
        </article>

        <article className="admin-stat">
          <span className="admin-stat__icon">
            <Users size={18} aria-hidden="true" />
          </span>
          <p className="admin-stat__label">Customers</p>
          <p className="admin-stat__value">{data.customers}</p>
          <p className="admin-stat__hint">{data.comments} comments across the shop</p>
        </article>

        <article className="admin-stat">
          <span className="admin-stat__icon admin-stat__icon--warn">
            <AlertTriangle size={18} aria-hidden="true" />
          </span>
          <p className="admin-stat__label">Needs restock</p>
          <p className="admin-stat__value">{data.low_stock}</p>
          <p className="admin-stat__hint">Low or out of stock of {data.products} products</p>
        </article>
      </div>

      <div className="admin-grid">
        <section className="admin-card admin-card--wide" aria-labelledby="sales-title">
          <header className="admin-card__head">
            <div>
              <h2 id="sales-title">Revenue, last 7 days</h2>
              <p>Hover a bar to see the day&rsquo;s takings.</p>
            </div>
            <span className="admin-tag">
              <TrendingUp size={13} aria-hidden="true" />
              {formatPrice(data.week_revenue)} this week
            </span>
          </header>
          <SalesChart days={data.sales_by_day} />
        </section>

        <section className="admin-card" aria-labelledby="top-products-title">
          <header className="admin-card__head">
            <div>
              <h2 id="top-products-title">Top products</h2>
              <p>By units sold.</p>
            </div>
          </header>

          {data.top_products.length === 0 ? (
            <p className="admin-empty">No sales yet.</p>
          ) : (
            <ol className="admin-rank">
              {data.top_products.map((product, index) => (
                <li key={product.product_id}>
                  <span className="admin-rank__number">{index + 1}</span>
                  <div>
                    <p className="admin-rank__name">{product.product_name}</p>
                    <p className="admin-rank__meta">{product.units} units sold</p>
                  </div>
                  <span className="admin-rank__value">{formatPrice(product.revenue)}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      <section className="admin-card" aria-labelledby="recent-orders-title">
        <header className="admin-card__head">
          <div>
            <h2 id="recent-orders-title">Recent orders</h2>
            <p>The five newest orders in the store.</p>
          </div>
          <Link className="admin-link" to="/admin/orders">
            View all
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </header>

        {data.recent_orders.length === 0 ? (
          <p className="admin-empty">No orders yet.</p>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Customer</th>
                  <th>Date</th>
                  <th>Status</th>
                  <th className="admin-table__right">Total</th>
                </tr>
              </thead>
              <tbody>
                {data.recent_orders.map((order) => (
                  <tr key={order.id}>
                    <td className="admin-mono">TW-{String(order.id).padStart(5, '0')}</td>
                    <td>
                      <span className="admin-table__strong">{order.customer_name}</span>
                      <span className="admin-table__sub">{order.email}</span>
                    </td>
                    <td>{formatDate(order.created_at)}</td>
                    <td>
                      <span className={`admin-status admin-status--${normalizeOrderStatus(order.status)}`}>
                        {getOrderStatusLabel(order.status)}
                      </span>
                    </td>
                    <td className="admin-table__right admin-mono">
                      {formatPrice(order.total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
