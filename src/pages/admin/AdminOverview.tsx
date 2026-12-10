import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CircleDollarSign,
  Info,
  PackageCheck,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Users,
} from 'lucide-react'
import {
  AdminEmptyState,
  AdminFeedback,
  AdminLoadingState,
} from '../../components/admin/AdminFeedback'
import { SalesChart } from '../../components/admin/SalesChart'
import { fetchOverview, fetchSuggestions } from '../../lib/adminApi'
import { formatDate, formatPrice } from '../../lib/format'
import { getOrderStatusLabel, normalizeOrderStatus } from '../../lib/orders'
import { useAdminAuth } from '../../store/AdminAuthProvider'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import type { AdminOverview as OverviewData, Suggestion } from '../../types'

const TONE_ICONS = {
  warning: AlertTriangle,
  success: CheckCircle2,
  info: Info,
}

export function AdminOverview() {
  useDocumentTitle('Admin overview')
  const { token } = useAdminAuth()
  const [data, setData] = useState<OverviewData | null>(null)
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [suggestionsError, setSuggestionsError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadingInsights, setLoadingInsights] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadAll = useCallback(async () => {
    if (!token) return
    setLoading(true)
    setLoadingInsights(true)
    setError(null)
    setSuggestionsError(null)

    const [overviewRes, suggestionsRes] = await Promise.allSettled([
      fetchOverview(token),
      fetchSuggestions(token),
    ])

    if (overviewRes.status === 'fulfilled') {
      setData(overviewRes.value)
    } else {
      setError(
        overviewRes.reason instanceof Error
          ? overviewRes.reason.message
          : 'Could not load store metrics.',
      )
    }

    if (suggestionsRes.status === 'fulfilled') {
      setSuggestions(suggestionsRes.value.suggestions)
    } else {
      setSuggestionsError(
        suggestionsRes.reason instanceof Error
          ? suggestionsRes.reason.message
          : 'Could not load store insights preview.',
      )
    }

    setLoading(false)
    setLoadingInsights(false)
  }, [token])

  const refreshInsights = useCallback(async () => {
    if (!token) return
    setLoadingInsights(true)
    setSuggestionsError(null)
    try {
      const res = await fetchSuggestions(token)
      setSuggestions(res.suggestions)
    } catch (err) {
      setSuggestionsError(
        err instanceof Error ? err.message : 'Could not refresh insights preview.',
      )
    } finally {
      setLoadingInsights(false)
    }
  }, [token])

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  if (loading && !data) {
    return <AdminLoadingState label="Loading store metrics and insights…" />
  }

  if (error && !data) {
    return (
      <div className="admin-page">
        <AdminFeedback error={error} notice={null} />
        <button type="button" className="admin-btn admin-btn--primary" onClick={() => void loadAll()}>
          Retry loading overview
        </button>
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
          <h1>Store performance</h1>
          <p className="admin-page__lede">
            Live snapshot of order volume, INR revenue, customer accounts, and stock health across
            the TechWorld catalogue.
          </p>
        </div>

        <div className="admin-page__actions">
          <button
            type="button"
            className="admin-btn admin-btn--ghost"
            onClick={() => void loadAll()}
            disabled={loading}
          >
            <RefreshCw size={15} className={loading ? 'spin' : undefined} aria-hidden="true" />
            <span>Refresh data</span>
          </button>
          <Link className="admin-btn admin-btn--primary" to="/admin/products">
            <span>Manage products</span>
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </div>

      <div className="admin-kpi-grid">
        <article className="admin-kpi">
          <div className="admin-kpi__top">
            <span className="admin-kpi__label">Total revenue</span>
            <span className="admin-kpi__icon" aria-hidden="true">
              <CircleDollarSign size={17} />
            </span>
          </div>
          <p className="admin-kpi__value admin-mono">{formatPrice(data.revenue)}</p>
          <p className="admin-kpi__meta">
            {formatPrice(data.week_revenue)} in the last 7 days
          </p>
        </article>

        <article className="admin-kpi">
          <div className="admin-kpi__top">
            <span className="admin-kpi__label">Orders placed</span>
            <span className="admin-kpi__icon" aria-hidden="true">
              <ShoppingBag size={17} />
            </span>
          </div>
          <p className="admin-kpi__value admin-mono">{data.orders}</p>
          <p className="admin-kpi__meta">
            {change === null ? (
              'No prior week comparison'
            ) : (
              <span className={`admin-delta${change < 0 ? ' is-down' : ''}`}>
                <ChangeIcon size={13} aria-hidden="true" />
                {change > 0 ? '+' : ''}
                {change}% vs last week
              </span>
            )}
          </p>
        </article>

        <article className="admin-kpi">
          <div className="admin-kpi__top">
            <span className="admin-kpi__label">Registered customers</span>
            <span className="admin-kpi__icon" aria-hidden="true">
              <Users size={17} />
            </span>
          </div>
          <p className="admin-kpi__value admin-mono">{data.customers}</p>
          <p className="admin-kpi__meta">{data.comments} product reviews & notes</p>
        </article>

        <Link to="/admin/products?filter=restock" className="admin-kpi admin-kpi--link">
          <div className="admin-kpi__top">
            <span className="admin-kpi__label">Restock attention</span>
            <span className="admin-kpi__icon admin-kpi__icon--warn" aria-hidden="true">
              <AlertTriangle size={17} />
            </span>
          </div>
          <p className="admin-kpi__value admin-mono">{data.low_stock}</p>
          <p className="admin-kpi__meta">
            Low or out of stock out of {data.products} active SKUs
          </p>
        </Link>
      </div>

      <div className="admin-overview-split">
        <section className="admin-surface" aria-labelledby="sales-title">
          <header className="admin-surface__head">
            <div>
              <h2 id="sales-title">Revenue, last 7 days</h2>
              <p>Daily order totals across the last seven days.</p>
            </div>
            <span className="admin-badge admin-badge--accent admin-mono">
              {formatPrice(data.week_revenue)} (7d)
            </span>
          </header>
          <SalesChart days={data.sales_by_day} />
        </section>

        <section className="admin-surface" aria-labelledby="insights-preview-title">
          <header className="admin-surface__head">
            <div>
              <div className="admin-surface__title-row">
                <h2 id="insights-preview-title">Recommendations</h2>
                <span className="admin-preview-badge">
                  <Sparkles size={11} aria-hidden="true" />
                  Store insights
                </span>
              </div>
              <p>Automated highlights from current inventory and order activity.</p>
            </div>
            <button
              type="button"
              className="admin-icon-btn"
              onClick={() => void refreshInsights()}
              disabled={loadingInsights}
              aria-label="Refresh store insights"
              title="Refresh insights"
            >
              <RefreshCw
                size={14}
                className={loadingInsights ? 'spin' : undefined}
                aria-hidden="true"
              />
            </button>
          </header>

          {loadingInsights && suggestions.length === 0 ? (
            <AdminLoadingState label="Checking inventory insights…" />
          ) : suggestionsError ? (
            <AdminFeedback error={suggestionsError} notice={null} />
          ) : suggestions.length === 0 ? (
            <AdminEmptyState
              icon={PackageCheck}
              title="All store checks clear"
              detail="Stock levels and recent order metrics are healthy."
            />
          ) : (
            <div className="admin-insights-list">
              {suggestions.map((suggestion) => {
                const Icon = TONE_ICONS[suggestion.tone] ?? Info
                return (
                  <article
                    key={suggestion.id}
                    className={`admin-insight admin-insight--${suggestion.tone}`}
                  >
                    <span className="admin-insight__icon" aria-hidden="true">
                      <Icon size={15} />
                    </span>
                    <div>
                      <h3>{suggestion.title}</h3>
                      <p>{suggestion.detail}</p>
                    </div>
                  </article>
                )
              })}
            </div>
          )}

          <p className="admin-surface__footnote">
            Review{' '}
            <Link to="/admin/products?filter=restock">low-stock items</Link> or ask Riko for
            inventory action plans.
          </p>
        </section>
      </div>

      <div className="admin-overview-bottom">
        <section className="admin-surface" aria-labelledby="top-products-title">
          <header className="admin-surface__head">
            <div>
              <h2 id="top-products-title">Top selling products</h2>
              <p>Ranked by recorded units sold.</p>
            </div>
            <Link className="admin-text-link" to="/admin/products">
              Catalogue
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </header>

          {data.top_products.length === 0 ? (
            <AdminEmptyState
              icon={ShoppingBag}
              title="No recorded product sales"
              detail="Completed customer orders will populate sales rankings automatically."
            />
          ) : (
            <ol className="admin-rank-list">
              {data.top_products.map((product, index) => (
                <li key={product.product_id} className="admin-rank-item">
                  <span className="admin-rank-item__idx admin-mono">{index + 1}</span>
                  <div className="admin-rank-item__info">
                    <p className="admin-rank-item__name">{product.product_name}</p>
                    <p className="admin-rank-item__units">
                      {product.units} {product.units === 1 ? 'unit' : 'units'} sold
                    </p>
                  </div>
                  <span className="admin-rank-item__val admin-mono">
                    {formatPrice(product.revenue)}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section className="admin-surface" aria-labelledby="recent-orders-title">
          <header className="admin-surface__head">
            <div>
              <h2 id="recent-orders-title">Recent orders</h2>
              <p>Latest storefront checkout orders.</p>
            </div>
            <Link className="admin-text-link" to="/admin/orders">
              All orders
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </header>

          {data.recent_orders.length === 0 ? (
            <AdminEmptyState
              icon={ShoppingBag}
              title="No orders yet"
              detail="Recent checkout orders will appear here automatically."
            />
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
                      <td className="admin-mono admin-table__code">
                        TW-{String(order.id).padStart(5, '0')}
                      </td>
                      <td>
                        <span className="admin-table__primary">{order.customer_name}</span>
                        <span className="admin-table__secondary">{order.email}</span>
                      </td>
                      <td className="admin-mono">{formatDate(order.created_at)}</td>
                      <td>
                        <span
                          className={`admin-pill admin-pill--${normalizeOrderStatus(order.status)}`}
                        >
                          {getOrderStatusLabel(order.status)}
                        </span>
                      </td>
                      <td className="admin-table__right admin-mono admin-table__price">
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
    </div>
  )
}
