import type { CSSProperties } from 'react'
import { CalendarClock, Check, CircleDot, Info, PackageCheck, Truck } from 'lucide-react'
import { formatDate } from '../../lib/format'
import {
  ORDER_STAGES,
  getOrderStageIndex,
  getOrderStatusLabel,
  getStageDate,
} from '../../lib/orders'
import type { Order, OrderStatus } from '../../types'

const STAGE_ICONS: Record<OrderStatus, typeof Check> = {
  accepted: Check,
  shipped: PackageCheck,
  'out-for-delivery': Truck,
  delivered: Check,
}

export function OrderTracker({ order }: { order: Order }) {
  const activeIndex = getOrderStageIndex(order.status)
  const isComplete = activeIndex === ORDER_STAGES.length - 1
  const progressPercent = (activeIndex / (ORDER_STAGES.length - 1)) * 100
  const currentLabel = getOrderStatusLabel(order.status)

  return (
    <div
      className={`order-tracker${isComplete ? ' is-complete' : ''}`}
      aria-label={`Order TW-${String(order.id).padStart(5, '0')} tracking: ${currentLabel}`}
    >
      <div className="order-tracker__top">
        <p className="order-tracker__current">
          <CircleDot size={14} aria-hidden="true" />
          <span>
            Status: <strong>{currentLabel}</strong>
          </span>
        </p>

        {order.estimated_arrival ? (
          <p className="order-tracker__eta">
            <CalendarClock size={14} aria-hidden="true" />
            <span>
              Demo arrival estimate: <strong>{formatDate(order.estimated_arrival)}</strong>
            </span>
          </p>
        ) : null}
      </div>

      <div
        className="order-tracker__rail"
        style={{ '--tracker-progress': `${progressPercent}%` } as CSSProperties}
      >
        <div className="order-tracker__line" aria-hidden="true">
          <div className="order-tracker__fill" />
        </div>

        <ol className="order-tracker__steps">
          {ORDER_STAGES.map((stage, index) => {
            const reached = index <= activeIndex
            const current = index === activeIndex
            const stageDate = getStageDate(order, stage.dateKey)
            const Icon = STAGE_ICONS[stage.key]

            return (
              <li
                key={stage.key}
                className={`order-step${reached ? ' is-reached' : ''}${current ? ' is-current' : ''}`}
                aria-current={current ? 'step' : undefined}
              >
                <span className="order-step__node" aria-hidden="true">
                  {reached ? <Icon size={13} strokeWidth={2.2} /> : <span className="order-step__dot" />}
                </span>
                <div className="order-step__copy">
                  <span className="order-step__label">{stage.label}</span>
                  <span className="order-step__date">
                    {reached && stageDate ? formatDate(stageDate) : 'Pending'}
                  </span>
                </div>
              </li>
            )
          })}
        </ol>
      </div>

      <p className="order-tracker__demo">
        <Info size={13} aria-hidden="true" />
        <span>Demo fulfillment progress managed in TechWorld admin (no live carrier tracking).</span>
      </p>
    </div>
  )
}
