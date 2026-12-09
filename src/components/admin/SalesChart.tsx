import { formatPrice } from '../../lib/format'
import type { SalesDay } from '../../types'

/**
 * A small dependency-free bar chart. It is plain SVG, so it stays sharp on
 * every screen and needs no chart library.
 */
export function SalesChart({ days }: { days: SalesDay[] }) {
  const width = 720
  const height = 280
  const pad = { top: 18, right: 12, bottom: 42, left: 68 }

  const plotWidth = width - pad.left - pad.right
  const plotHeight = height - pad.top - pad.bottom
  const slot = plotWidth / Math.max(days.length, 1)
  const barWidth = Math.min(46, slot * 0.52)
  const max = Math.max(...days.map((day) => day.revenue), 1)

  const ticks = [0, 0.25, 0.5, 0.75, 1]

  return (
    <div className="sales-chart">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Revenue for the last seven days"
      >
        <defs>
          <linearGradient id="sales-bar-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#e9a319" />
            <stop offset="100%" stopColor="#b87d0a" stopOpacity="0.55" />
          </linearGradient>
        </defs>

        {ticks.map((tick) => {
          const y = pad.top + plotHeight - tick * plotHeight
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
                x={pad.left - 10}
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
          const x = pad.left + slot * index + (slot - barWidth) / 2
          const y = pad.top + plotHeight - barHeight

          return (
            <g key={day.day}>
              <rect
                x={x}
                y={y}
                width={barWidth}
                height={Math.max(barHeight, day.revenue > 0 ? 3 : 0)}
                rx={2}
                className="sales-chart__bar"
              >
                <title>
                  {day.label}: {formatPrice(day.revenue)} · {day.orders} order(s)
                </title>
              </rect>
              <text
                x={x + barWidth / 2}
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
