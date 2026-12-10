import type { PriceStatus } from '../../types'
import { formatPrice, formatPricePrecise, formatProductPrice } from '../../lib/format'

export function Price({
  price,
  precise = false,
  status,
  showIndicativeTag = false,
}: {
  price: number
  precise?: boolean
  status?: PriceStatus
  showIndicativeTag?: boolean
}) {
  if (status === 'unavailable' || price <= 0) {
    return (
      <span className="price price--unavailable">
        <span className="price__unavailable">{formatProductPrice(price, 'unavailable')}</span>
      </span>
    )
  }

  const format = precise ? formatPricePrecise : formatPrice
  return (
    <span className="price">
      <span className="price__now">{format(price)}</span>
      {showIndicativeTag && status === 'indicative' ? (
        <span className="price__tag" title="Reference estimate — confirm retail listing">
          Indicative
        </span>
      ) : null}
    </span>
  )
}
