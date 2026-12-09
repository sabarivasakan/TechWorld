import { useId, useMemo } from 'react'
import { categories } from '../../data/products'
import { countBy, toggleValue } from '../../lib/filters'
import { formatPrice } from '../../lib/format'
import { useStore } from '../../store/StoreProvider'

const MAX_PRICE = 300_000

type Props = {
  selectedCategories: string[]
  selectedBrands: string[]
  maxPrice: number
  inStockOnly: boolean
  onChangeCategories: (next: string[]) => void
  onChangeBrands: (next: string[]) => void
  onChangeMaxPrice: (next: number | null) => void
  onChangeInStock: (next: boolean) => void
  onClear: () => void
  activeCount: number
}

export function FilterPanel({
  selectedCategories,
  selectedBrands,
  maxPrice,
  inStockOnly,
  onChangeCategories,
  onChangeBrands,
  onChangeMaxPrice,
  onChangeInStock,
  onClear,
  activeCount,
}: Props) {
  const { products } = useStore()
  const priceId = useId()
  const categoryCounts = useMemo(() => countBy(products, (product) => product.category), [products])
  const brandCounts = useMemo(() => countBy(products, (product) => product.brand), [products])
  const brands = useMemo(
    () => Array.from(new Set(products.map((product) => product.brand))).sort((a, b) => a.localeCompare(b)),
    [products],
  )

  return (
    <div className="filters">
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
        <h2 className="eyebrow" style={{ letterSpacing: '0.04em' }}>
          Filter
        </h2>
        {activeCount > 0 ? (
          <button type="button" className="filter-clear" onClick={onClear}>
            Clear all ({activeCount})
          </button>
        ) : null}
      </div>

      <fieldset className="filter-group" style={{ margin: 0, border: 0, borderTop: '1px solid var(--line)' }}>
        <legend className="visually-hidden">Category</legend>
        <h3 aria-hidden="true">Category</h3>
        <div className="filter-group__list">
          {categories.map((category) => {
            const checked = selectedCategories.includes(category.id)
            return (
              <label className="check" key={category.id}>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => onChangeCategories(toggleValue(selectedCategories, category.id))}
                />
                <span>{category.name}</span>
                <span className="check__count">{categoryCounts[category.id] ?? 0}</span>
              </label>
            )
          })}
        </div>
      </fieldset>

      <fieldset className="filter-group" style={{ margin: 0, border: 0, borderTop: '1px solid var(--line)' }}>
        <legend className="visually-hidden">Brand</legend>
        <h3 aria-hidden="true">Brand</h3>
        <div className="filter-group__list">
          {brands.map((brand) => {
            const checked = selectedBrands.includes(brand)
            return (
              <label className="check" key={brand}>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => onChangeBrands(toggleValue(selectedBrands, brand))}
                />
                <span>{brand}</span>
                <span className="check__count">{brandCounts[brand] ?? 0}</span>
              </label>
            )
          })}
        </div>
      </fieldset>

      <div className="filter-group">
        <h3 id={`${priceId}-label`}>Price</h3>
        <div className="price-range">
          <span>{formatPrice(0)}</span>
          <input
            type="range"
            min={0}
            max={MAX_PRICE}
            step={5_000}
            value={maxPrice}
            aria-labelledby={`${priceId}-label`}
            aria-valuetext={maxPrice >= MAX_PRICE ? 'Any price' : `Up to ${formatPrice(maxPrice)}`}
            onChange={(event) => {
              const next = Number(event.target.value)
              onChangeMaxPrice(next >= MAX_PRICE ? null : next)
            }}
          />
          <span>{formatPrice(MAX_PRICE)}</span>
        </div>
        <p style={{ fontSize: '0.82rem', color: 'var(--muted)', marginTop: 8 }} aria-live="polite">
          {maxPrice >= MAX_PRICE ? 'Any price' : `Up to ${formatPrice(maxPrice)}`}
        </p>
      </div>

      <div className="filter-group">
        <h3>Availability</h3>
        <label className="check">
          <input
            type="checkbox"
            checked={inStockOnly}
            onChange={(event) => onChangeInStock(event.target.checked)}
          />
          <span>In stock only</span>
        </label>
      </div>
    </div>
  )
}
