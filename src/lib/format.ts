const currency = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
})

const currencyPrecise = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
})

export function formatPrice(value: number): string {
  return currency.format(value)
}

export function formatPricePrecise(value: number): string {
  return currencyPrecise.format(value)
}

export function formatCount(value: number): string {
  return value > 999 ? `${(value / 1000).toFixed(1)}k` : String(value)
}

export function cx(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ')
}
