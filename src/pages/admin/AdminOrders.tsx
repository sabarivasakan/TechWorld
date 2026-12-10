import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ArrowRight, ReceiptText, Search } from 'lucide-react'
import {
  AdminEmptyState,
  AdminFeedback,
  AdminLoadingState,
} from '../../components/admin/AdminFeedback'
import { fetchAdminOrders, updateAdminOrder } from '../../lib/adminApi'
import { formatDate, formatPrice } from '../../lib/format'
import {
  ORDER_STAGES,
  getOrderStageIndex,
  getOrderStatusLabel,
  normalizeOrderStatus,
} from '../../lib/orders'
import { useAdminAuth } from '../../store/AdminAuthProvider'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import type { Order, OrderStatus } from '../../types'

type StageFilter = 'all' | OrderStatus

export function AdminOrders() {
  useDocumentTitle('Admin orders')
  const { token } = useAdminAuth()
  const [searchParams, setSearchParams] = useSearchParams()

  const activeStage = (searchParams.get('stage') as StageFilter) || 'all'
  const query = searchParams.get('q') || ''

  const [orders, setOrders] = useState<Order[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)

  function updateParam(key: string, value: string) {
    const next = new URLSearchParams(searchParams)
    if (!value || value === 'all') next.delete(key)
    else next.set(key, value)
    setSearchParams(next, { replace: true })
  }

  useEffect(() => {
    if (!token) return
    let active = true
    setLoading(true)

    fetchAdminOrders(token)
      .then((rows) => {
        if (active) setOrders(rows)
      })
      .catch((requestError) => {
        if (active) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : 'Could not load orders.',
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

  async function saveOrderProgress(
    orderId: number,
    payload: {
      status?: OrderStatus
      estimated_arrival?: string | null
      clear_estimated_arrival?: boolean
    },
    successMessage: string,
  ) {
    if (!token) return
    setBusyId(orderId)
    setError(null)
    setNotice(null)

    try {
      const updated = await updateAdminOrder(token, orderId, payload)
      setOrders((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      )
      setNotice(successMessage)
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Could not update order progress.',
      )
    } finally {
      setBusyId(null)
    }
  }

  const stageCounts = useMemo(() => {
    const counts: Record<StageFilter, number> = {
      all: orders.length,
      accepted: 0,
      shipped: 0,
      'out-for-delivery': 0,
      delivered: 0,
    }
    for (const order of orders) {
      const norm = normalizeOrderStatus(order.status)
      counts[norm] += 1
    }
    return counts
  }, [orders])

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return orders.filter((order) => {
      if (activeStage !== 'all' && normalizeOrderStatus(order.status) !== activeStage) return false
      if (!needle) return true
      const orderCode = `tw-${String(order.id).padStart(5, '0')}`
      return `${orderCode} ${order.customer_name} ${order.email} ${order.city}`
        .toLowerCase()
        .includes(needle)
    })
  }, [orders, activeStage, query])

  const revenue = orders.reduce((sum, order) => sum + order.total, 0)

  return (
    <div className="admin-page">
      <div className="admin-page__head">
        <div>
          <h1>Orders</h1>
          <p className="admin-page__lede">
            Review customer orders and advance fulfillment stages. Stage changes and arrival
            estimates update immediately on each customer&rsquo;s Account tracker.
          </p>
        </div>

        <div className="admin-head-stats">
          <div className="admin-head-stat">
            <span>Total orders</span>
            <strong className="admin-mono">{orders.length}</strong>
          </div>
          <div className="admin-head-stat">
            <span>Gross total</span>
            <strong className="admin-mono">{formatPrice(revenue)}</strong>
          </div>
        </div>
      </div>

      <AdminFeedback
        error={error}
        notice={notice}
        onClearError={() => setError(null)}
        onClearNotice={() => setNotice(null)}
      />

      <section className="admin-surface" aria-label="Order filter toolbar">
        <div className="admin-toolbar">
          <div className="admin-filter-tabs" role="tablist" aria-label="Filter orders by fulfillment stage">
            <button
              type="button"
              role="tab"
              aria-selected={activeStage === 'all'}
              className={`admin-filter-tab${activeStage === 'all' ? ' is-active' : ''}`}
              onClick={() => updateParam('stage', 'all')}
            >
              All ({stageCounts.all})
            </button>
            {ORDER_STAGES.map((stage) => (
              <button
                key={stage.key}
                type="button"
                role="tab"
                aria-selected={activeStage === stage.key}
                className={`admin-filter-tab${activeStage === stage.key ? ' is-active' : ''}`}
                onClick={() => updateParam('stage', stage.key)}
              >
                {stage.label} ({stageCounts[stage.key]})
              </button>
            ))}
          </div>

          <label className="admin-search">
            <Search size={15} aria-hidden="true" />
            <input
              value={query}
              onChange={(event) => updateParam('q', event.target.value)}
              placeholder="Search order ID, customer, or city…"
              aria-label="Search orders"
            />
          </label>
        </div>
      </section>

      {loading ? (
        <AdminLoadingState label="Loading orders…" />
      ) : visible.length === 0 ? (
        <AdminEmptyState
          icon={ReceiptText}
          title={orders.length === 0 ? 'No orders yet' : 'No matching orders'}
          detail={
            orders.length === 0
              ? 'Orders will appear here as soon as a customer completes checkout.'
              : 'Clear your search query or select a different stage filter.'
          }
        />
      ) : (
        <div className="admin-orders">
          {visible.map((order) => (
            <AdminOrderCard
              key={order.id}
              order={order}
              busy={busyId === order.id}
              onSave={saveOrderProgress}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function AdminOrderCard({
  order,
  busy,
  onSave,
}: {
  order: Order
  busy: boolean
  onSave: (
    orderId: number,
    payload: {
      status?: OrderStatus
      estimated_arrival?: string | null
      clear_estimated_arrival?: boolean
    },
    successMessage: string,
  ) => void
}) {
  const currentStatus = normalizeOrderStatus(order.status)
  const stageIndex = getOrderStageIndex(currentStatus)
  const nextStage = ORDER_STAGES[stageIndex + 1]
  const [etaDraft, setEtaDraft] = useState(order.estimated_arrival ?? '')

  useEffect(() => {
    setEtaDraft(order.estimated_arrival ?? '')
  }, [order.estimated_arrival])

  const orderCode = `TW-${String(order.id).padStart(5, '0')}`
  const etaChanged = (etaDraft || '') !== (order.estimated_arrival ?? '')

  return (
    <article className="admin-order">
      <header className="admin-order__head">
        <div className="admin-order__head-left">
          <div className="admin-order__id-row">
            <span className="admin-order__id admin-mono">{orderCode}</span>
            <span className={`admin-pill admin-pill--${currentStatus}`}>
              {getOrderStatusLabel(currentStatus)}
            </span>
          </div>
          <p className="admin-order__date">Placed {formatDate(order.created_at)}</p>
        </div>

        <p className="admin-order__total admin-mono">{formatPrice(order.total)}</p>
      </header>

      <div className="admin-order__body">
        <div className="admin-order__customer">
          <p className="admin-table__primary">{order.customer_name}</p>
          <p className="admin-table__secondary">{order.email}</p>
          <p className="admin-table__secondary">
            {order.address}, {order.city} {order.postal_code}, {order.country}
          </p>
        </div>

        <ul className="admin-order__items">
          {order.items.map((item) => (
            <li key={`${order.id}-${item.product_id}`}>
              <span>
                {item.product_name} × {item.quantity}
              </span>
              <span className="admin-mono">{formatPrice(item.line_total)}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="admin-order__tracking">
        <div className="admin-order__stages">
          {ORDER_STAGES.map((stage, idx) => {
            const stamp =
              stage.dateKey === 'accepted_at'
                ? order.accepted_at ?? order.created_at
                : order[stage.dateKey]
            const active = idx <= stageIndex
            return (
              <div key={stage.key} className={`admin-order__stage${active ? ' is-done' : ''}`}>
                <span className="admin-order__stage-dot" aria-hidden="true" />
                <div>
                  <strong>{stage.label}</strong>
                  <small className="admin-mono">{active && stamp ? formatDate(stamp) : '—'}</small>
                </div>
              </div>
            )
          })}
        </div>

        <div className="admin-order__controls">
          <label className="admin-order__control">
            <span>Stage</span>
            <select
              value={currentStatus}
              disabled={busy}
              aria-label={`Order status for ${orderCode}`}
              onChange={(event) => {
                const status = event.target.value as OrderStatus
                onSave(
                  order.id,
                  { status },
                  `Order ${orderCode} updated to ${getOrderStatusLabel(status)}.`,
                )
              }}
            >
              {ORDER_STAGES.map((stage, idx) => (
                <option key={stage.key} value={stage.key} disabled={idx < stageIndex}>
                  {stage.label}
                </option>
              ))}
            </select>
          </label>

          {nextStage ? (
            <button
              type="button"
              className="admin-btn admin-btn--sm admin-btn--primary"
              disabled={busy}
              onClick={() =>
                onSave(
                  order.id,
                  { status: nextStage.key },
                  `Order ${orderCode} moved to ${nextStage.label}.`,
                )
              }
            >
              <span>Advance to {nextStage.label}</span>
              <ArrowRight size={13} aria-hidden="true" />
            </button>
          ) : null}

          <div className="admin-order__eta">
            <label htmlFor={`eta-${order.id}`}>Estimated arrival</label>
            <input
              id={`eta-${order.id}`}
              type="date"
              value={etaDraft}
              disabled={busy}
              onChange={(event) => setEtaDraft(event.target.value)}
            />
            {etaChanged ? (
              <button
                type="button"
                className="admin-btn admin-btn--sm admin-btn--primary"
                disabled={busy}
                onClick={() =>
                  onSave(
                    order.id,
                    etaDraft
                      ? { estimated_arrival: etaDraft }
                      : { clear_estimated_arrival: true },
                    etaDraft
                      ? `Saved arrival estimate (${etaDraft}) for ${orderCode}.`
                      : `Cleared arrival estimate for ${orderCode}.`,
                  )
                }
              >
                Save ETA
              </button>
            ) : null}
            {order.estimated_arrival && !etaChanged ? (
              <button
                type="button"
                className="admin-btn admin-btn--sm admin-btn--ghost"
                disabled={busy}
                onClick={() =>
                  onSave(
                    order.id,
                    { clear_estimated_arrival: true },
                    `Cleared arrival estimate for ${orderCode}.`,
                  )
                }
              >
                Clear ETA
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </article>
  )
}
