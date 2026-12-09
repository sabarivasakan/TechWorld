import { formatPrice, formatPricePrecise } from '../../lib/format'

export function Price({
  price,
  precise = false,
}: {
  price: number
  precise?: boolean
}) {
  const format = precise ? formatPricePrecise : formatPrice
  return (
    <span className="price">
      <span className="price__now">{format(price)}</span>
    </span>
  )
}
