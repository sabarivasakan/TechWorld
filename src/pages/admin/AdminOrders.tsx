import { useEffect, useState } from 'react'
import { AlertTriangle, ArrowRight, CheckCircle2, LoaderCircle, ReceiptText } from 'lucide-react'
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

export function AdminOrders() {
  useDocumentTitle('Admin orders')
  const { token } = useAdminAuth()
  const [orders, setOrders] = useState<Order[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)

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
          : 'Could not update the order.',
      )
    } finally {
      setBusyId(null)
    }
  }

  const revenue = orders.reduce((sum, order) => sum + order.total, 0)

  return (
    <div className="admin-page">
      <div className="admin-page__head">
        <div>
          <p className="admin-eyebrow">Sales & Demo Fulfillment</p>
          <h1>Orders</h1>
          <p className="admin-page__lede">
            Every order placed through the storefront, newest first. Advance demo fulfillment
            stages (Accepted → Shipped → Out for delivery → Delivered) or set a demo arrival
            estimate; customers see updates on their Account page.
          </p>
        </div>

        <div className="admin-head-meta">
          <span>
            <strong>{orders.length}</strong> orders
          </span>
          <span>
            <strong>{formatPrice(revenue)}</strong> revenue
          </span>
        </div>
      </div>

      {error ? (
        <p className="admin-form-error" role="alert">
          <AlertTriangle size={15} aria-hidden="true" /> {error}
        </p>
      ) : null}

      {notice ? (
        <p className="admin-notice" role="status">
          <CheckCircle2 size={15} aria-hidden="true" /> {notice}
        </p>
      ) : null}

      {loading ? (
        <div className="admin-loading admin-loading--inline">
          <LoaderCircle className="spin" size={20} aria-hidden="true" />
          <p>Loading orders…</p>
        </div>
      ) : orders.length === 0 ? (
        <div className="admin-card admin-empty-card">
          <ReceiptText size={26} aria-hidden="true" />
          <h2>No orders yet</h2>
          <p>Orders will appear here as soon as a customer checks out.</p>
        </div>
      ) : (
        <div className="admin-orders">
          {orders.map((order) => (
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
        <div>
          <p className="admin-order__id">
            {orderCode}
            <span className={`admin-status admin-status--${currentStatus}`}>
              {getOrderStatusLabel(currentStatus)}
            </span>
          </p>
          <p className="admin-order__date">Placed {formatDate(order.created_at)}</p>
        </div>
        <p className="admin-order__total">{formatPrice(order.total)}</p>
      </header>

      <div className="admin-order__body">
        <div className="admin-order__customer">
          <p className="admin-table__strong">{order.customer_name}</p>
          <p className="admin-table__sub">{order.email}</p>
          <p className="admin-table__sub">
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
            const stamp = stage.dateKey === 'accepted_at' ? order.accepted_at ?? order.created_at : order[stage.dateKey]
            const active = idx <= stageIndex
            return (
              <span key={stage.key} className={`admin-order__stage${active ? ' is-done' : ''}`}>
                <strong>{stage.label}</strong>
                <small>{active && stamp ? formatDate(stamp) : '—'}</small>
              </span>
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
              className="admin-btn admin-btn--tiny admin-btn--primary"
              disabled={busy}
              onClick={() =>
                onSave(
                  order.id,
                  { status: nextStage.key },
                  `Order ${orderCode} moved to ${nextStage.label}.`,
                )
              }
            >
              Advance to {nextStage.label}
              <ArrowRight size={13} aria-hidden="true" />
            </button>
          ) : null}

          <div className="admin-order__eta">
            <label htmlFor={`eta-${order.id}`}>Demo arrival estimate</label>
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
                className="admin-btn admin-btn--tiny"
                disabled={busy}
                onClick={() =>
                  onSave(
                    order.id,
                    etaDraft
                      ? { estimated_arrival: etaDraft }
                      : { clear_estimated_arrival: true },
                    etaDraft
                      ? `Saved demo arrival estimate (${etaDraft}) for ${orderCode}.`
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
                className="admin-btn admin-btn--tiny admin-btn--ghost"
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
