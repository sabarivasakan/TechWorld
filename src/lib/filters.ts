export type SortKey = 'featured' | 'price-asc' | 'price-desc' | 'newest'

export type FilterState = {
  categories: string[]
  brands: string[]
  maxPrice: number | null
  inStockOnly: boolean
  query: string
  sort: SortKey
}

export const defaultFilters: FilterState = {
  categories: [],
  brands: [],
  maxPrice: null,
  inStockOnly: false,
  query: '',
  sort: 'featured',
}

type FilterableProduct = {
  id: string
  name: string
  brand: string
  category: string
  price: number
  priceStatus?: 'verified' | 'indicative' | 'unavailable'
  stock: string
  summary: string
  releasedAt: string
  featured?: boolean
}

export function filterProducts<T extends FilterableProduct>(
  products: T[],
  filters: FilterState,
): T[] {
  const query = filters.query.trim().toLowerCase()

  const result = products.filter((product) => {
    if (filters.categories.length && !filters.categories.includes(product.category)) {
      return false
    }
    if (filters.brands.length && !filters.brands.includes(product.brand)) {
      return false
    }
    if (
      filters.maxPrice !== null &&
      (product.priceStatus === 'unavailable' || product.price <= 0 || product.price > filters.maxPrice)
    ) {
      return false
    }
    if (filters.inStockOnly && product.stock === 'out-of-stock') {
      return false
    }
    if (query) {
      const haystack = `${product.name} ${product.brand} ${product.category} ${product.summary}`.toLowerCase()
      if (!haystack.includes(query)) return false
    }
    return true
  })

  const sorted = [...result]
  switch (filters.sort) {
    case 'price-asc':
      sorted.sort((a, b) => {
        const ap = a.priceStatus === 'unavailable' || a.price <= 0 ? Number.MAX_SAFE_INTEGER : a.price
        const bp = b.priceStatus === 'unavailable' || b.price <= 0 ? Number.MAX_SAFE_INTEGER : b.price
        return ap - bp
      })
      break
    case 'price-desc':
      sorted.sort((a, b) => b.price - a.price)
      break
    case 'newest':
      sorted.sort((a, b) => b.releasedAt.localeCompare(a.releasedAt))
      break
    default:
      sorted.sort((a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)))
  }

  return sorted
}

export function countBy<T>(items: T[], getKey: (item: T) => string): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const item of items) {
    const key = getKey(item)
    counts[key] = (counts[key] ?? 0) + 1
  }
  return counts
}

export function parseList(value: string | null): string[] {
  if (!value) return []
  return Array.from(new Set(value.split(',').map((item) => item.trim()).filter(Boolean)))
}

export function toggleValue(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value]
}
