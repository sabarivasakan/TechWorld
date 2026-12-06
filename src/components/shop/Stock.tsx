import type { StockState } from '../../types'
import { cx } from '../../lib/format'

const labels: Record<StockState, string> = {
  'in-stock': 'In stock',
  'low-stock': 'Low stock',
  'out-of-stock': 'Out of stock',
}

export function Stock({ state }: { state: StockState }) {
  const modifier =
    state === 'low-stock' ? 'stock--low' : state === 'out-of-stock' ? 'stock--out' : ''
  return <span className={cx('stock', modifier)}>{labels[state]}</span>
}
