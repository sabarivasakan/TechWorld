import { formatPrice } from '../../lib/format'

export function Price({
  price,
  precise = false,
}: {
  price: number
  precise?: boolean
}) {
  const format = precise ? (value: number) => `$${value.toFixed(2)}` : formatPrice
  return (
    <span className="price">
      <span className="price__now">{format(price)}</span>
    </span>
  )
}
