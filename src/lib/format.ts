import { API_BASE_URL } from './api'

const currency = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
})

const currencyPrecise = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
})

export function formatPrice(value: number): string {
  return currency.format(value)
}

export function formatProductPrice(
  value: number,
  priceStatus?: 'verified' | 'indicative' | 'unavailable',
): string {
  if (priceStatus === 'unavailable' || value <= 0) {
    return 'Unavailable in India'
  }
  return currency.format(value)
}

export function formatPricePrecise(value: number): string {
  return currencyPrecise.format(value)
}

export function formatCount(value: number): string {
  return value > 999 ? `${(value / 1000).toFixed(1)}k` : String(value)
}

export function formatDate(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value

  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date)
}

export function cx(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ')
}

/** Resolve local /public assets safely regardless of Vite BASE_URL subpath. */
export function assetUrl(src: string | undefined | null): string {
  if (!src) return ''
  if (/^(https?:)?\/\//i.test(src) || src.startsWith('data:') || src.startsWith('blob:')) {
    return src
  }
  if (src.startsWith('/api/')) {
    return API_BASE_URL ? `${API_BASE_URL}${src}` : src
  }
  const base = import.meta.env.BASE_URL || '/'
  const normalizedBase = base.endsWith('/') ? base : `${base}/`
  const trimmed = src.replace(/^\/+/, '')
  if (normalizedBase !== '/' && src.startsWith(normalizedBase)) {
    return src
  }
  return `${normalizedBase}${trimmed}`
}
