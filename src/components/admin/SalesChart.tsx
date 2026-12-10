import { useId, useState } from 'react'
import { formatPrice } from '../../lib/format'
import type { SalesDay } from '../../types'

/**
 * Compact, keyboard-accessible SVG bar chart built directly from `/api/admin/overview`.
 * Uses pure SVG + CSS transitions for crisp rendering without heavy chart dependencies.
 */
export function SalesChart({ days }: { days: SalesDay[] }) {
  const gradId = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const [activeIndex, setActiveIndex] = useState<number | null>(() => {
    const latestWithSales = [...days].reverse().findIndex((d) => d.revenue > 0)
    return latestWithSales >= 0 ? days.length - 1 - latestWithSales : null
  })

  const width = 760
  const height = 256
  const pad = { top: 18, right: 16, bottom: 38, left: 74 }

  const plotWidth = width - pad.left - pad.right
  const plotHeight = height - pad.top - pad.bottom
  const slot = plotWidth / Math.max(days.length, 1)
  const barWidth = Math.min(44, slot * 0.48)
  const max = Math.max(...days.map((day) => day.revenue), 1)
  const ticks = [0, 0.25, 0.5, 0.75, 1]

  const inspectedDay =
    activeIndex !== null && days[activeIndex] ? days[activeIndex] : null

  return (
    <div className="sales-chart">
      <div className="sales-chart__readout" aria-live="polite">
        {inspectedDay ? (
          <>
            <span className="sales-chart__readout-day">{inspectedDay.label} ({inspectedDay.day})</span>
            <strong className="admin-mono">{formatPrice(inspectedDay.revenue)}</strong>
            <span className="sales-chart__readout-orders">
              {inspectedDay.orders} {inspectedDay.orders === 1 ? 'order' : 'orders'}
            </span>
          </>
        ) : (
          <span className="sales-chart__readout-orders">
            Select or hover a day column to inspect revenue details.
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Daily revenue over the last seven days from local order records"
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1d4ed8" />
            <stop offset="100%" stopColor="#3b82f6" stopOpacity="0.68" />
          </linearGradient>
        </defs>

        {ticks.map((tick) => {
          const y = Math.round(pad.top + plotHeight - tick * plotHeight)
          return (
            <g key={tick}>
              <line
                x1={pad.left}
                x2={width - pad.right}
                y1={y}
                y2={y}
                className="sales-chart__grid"
              />
              <text
                x={pad.left - 12}
                y={y + 4}
                textAnchor="end"
                className="sales-chart__tick"
              >
                {formatPrice(max * tick)}
              </text>
            </g>
          )
        })}

        {days.map((day, index) => {
          const barHeight = (day.revenue / max) * plotHeight
          const x = Math.round(pad.left + slot * index + (slot - barWidth) / 2)
          const clampedHeight = Math.max(barHeight, day.revenue > 0 ? 4 : 2)
          const y = Math.round(pad.top + plotHeight - clampedHeight)
          const isSelected = activeIndex === index

          return (
            <g
              key={day.day}
              className={`sales-chart__col${isSelected ? ' is-selected' : ''}${day.revenue === 0 ? ' is-zero' : ''}`}
              tabIndex={0}
              role="button"
              aria-label={`${day.label} ${day.day}: ${formatPrice(day.revenue)}, ${day.orders} orders`}
              onMouseEnter={() => setActiveIndex(index)}
              onFocus={() => setActiveIndex(index)}
              onClick={() => setActiveIndex(index)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  setActiveIndex(index)
                }
              }}
            >
              <rect
                x={Math.round(pad.left + slot * index + 4)}
                y={pad.top}
                width={Math.max(slot - 8, barWidth)}
                height={plotHeight}
                rx={6}
                className="sales-chart__hit"
              />
              <rect
                x={x}
                y={y}
                width={Math.round(barWidth)}
                height={Math.round(clampedHeight)}
                rx={4}
                fill={day.revenue > 0 ? `url(#${gradId})` : undefined}
                className="sales-chart__bar"
              />
              <text
                x={Math.round(x + barWidth / 2)}
                y={height - pad.bottom + 24}
                textAnchor="middle"
                className="sales-chart__label"
              >
                {day.label}
              </text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}
