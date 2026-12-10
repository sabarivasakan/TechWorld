import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { SlidersHorizontal, X } from 'lucide-react'
import { categories, getCategory } from '../data/products'
import { useStore } from '../store/StoreProvider'
import {
  filterProducts,
  parseList,
  toggleValue,
  type FilterState,
  type SortKey,
} from '../lib/filters'
import { formatPrice } from '../lib/format'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { useFocusTrap } from '../hooks/useFocusTrap'
import { Breadcrumbs } from '../components/ui/Breadcrumbs'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { FilterPanel } from '../components/shop/FilterPanel'
import { ProductCard } from '../components/shop/ProductCard'
import { QuickView } from '../components/shop/QuickView'
import type { Product } from '../types'

const MAX_PRICE = 300_000
const PAGE_SIZE = 18

const sortOptions: Array<{ value: SortKey; label: string }> = [
  { value: 'featured', label: 'Featured' },
  { value: 'newest', label: 'Newest' },
  { value: 'price-asc', label: 'Price: low to high' },
  { value: 'price-desc', label: 'Price: high to low' },
]

export function Shop() {
  const { products } = useStore()
  const [searchParams, setSearchParams] = useSearchParams()
  const [quickView, setQuickView] = useState<Product | null>(null)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const drawerRef = useRef<HTMLDivElement | null>(null)

  useFocusTrap(drawerRef, filtersOpen, () => setFiltersOpen(false))

  const categoryParam = searchParams.get('category')
  const brandParam = searchParams.get('brand')
  const selectedCategories = useMemo(() => parseList(categoryParam), [categoryParam])
  const selectedBrands = useMemo(() => parseList(brandParam), [brandParam])
  const maxParam = searchParams.get('max')
  const parsedMax = maxParam && Number.isFinite(Number(maxParam)) ? Number(maxParam) : null
  const maxPrice = parsedMax && parsedMax < MAX_PRICE ? parsedMax : null
  const inStockOnly = searchParams.get('stock') === 'in'
  const query = searchParams.get('q') ?? ''
  const rawSort = searchParams.get('sort') as SortKey | null
  const sort: SortKey = sortOptions.some((option) => option.value === rawSort)
    ? (rawSort as SortKey)
    : 'featured'

  const filters: FilterState = useMemo(
    () => ({
      categories: selectedCategories,
      brands: selectedBrands,
      maxPrice,
      inStockOnly,
      query,
      sort,
    }),
    [inStockOnly, maxPrice, query, selectedBrands, selectedCategories, sort],
  )

  const results = useMemo(() => filterProducts(products, filters), [products, filters])
  const totalPages = Math.max(1, Math.ceil(results.length / PAGE_SIZE))
  const rawPage = Number(searchParams.get('page') || '1')
  const currentPage =
    Number.isFinite(rawPage) && rawPage >= 1
      ? Math.min(Math.floor(rawPage), totalPages)
      : 1
  const pageStart = (currentPage - 1) * PAGE_SIZE
  const paginatedResults = useMemo(
    () => results.slice(pageStart, pageStart + PAGE_SIZE),
    [results, pageStart],
  )
  const showingEnd = Math.min(pageStart + PAGE_SIZE, results.length)

  const activeCount =
    selectedCategories.length +
    selectedBrands.length +
    (maxPrice !== null ? 1 : 0) +
    (inStockOnly ? 1 : 0) +
    (query ? 1 : 0)

  const singleCategory =
    selectedCategories.length === 1 ? getCategory(selectedCategories[0]) : undefined

  const heading = singleCategory
    ? singleCategory.name
    : query
      ? 'Search results'
      : 'All technology'

  useDocumentTitle(singleCategory ? singleCategory.name : 'Shop')

  const lede = singleCategory
    ? singleCategory.description
    : query
      ? `Showing matches for “${query}”. Narrow the list with the filters, or search again from the header.`
      : 'Laptops, desktops, gaming machines, mice, monitors, accessories and technical gadgets. Filter by category, brand and budget.'

  function update(mutate: (params: URLSearchParams) => void, resetPage = true) {
    const next = new URLSearchParams(searchParams)
    mutate(next)
    if (resetPage) next.delete('page')
    setSearchParams(next, { replace: true })
  }

  function setPage(nextPage: number) {
    const clamped = Math.max(1, Math.min(nextPage, totalPages))
    update((params) => {
      if (clamped <= 1) params.delete('page')
      else params.set('page', String(clamped))
    }, false)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function setCategories(next: string[]) {
    update((params) => {
      if (next.length) params.set('category', next.join(','))
      else params.delete('category')
    })
  }

  function setBrands(next: string[]) {
    update((params) => {
      if (next.length) params.set('brand', next.join(','))
      else params.delete('brand')
    })
  }

  function setMax(next: number | null) {
    update((params) => {
      if (next === null || next >= MAX_PRICE) params.delete('max')
      else params.set('max', String(next))
    })
  }

  function setInStock(next: boolean) {
    update((params) => {
      if (next) params.set('stock', 'in')
      else params.delete('stock')
    })
  }

  function setSort(next: SortKey) {
    update((params) => {
      if (next === 'featured') params.delete('sort')
      else params.set('sort', next)
    })
  }

  function clearAll() {
    setSearchParams(new URLSearchParams(), { replace: true })
  }

  useEffect(() => {
    if (!filtersOpen) return
    document.body.classList.add('no-scroll')
    return () => document.body.classList.remove('no-scroll')
  }, [filtersOpen])

  const filterPanel = (
    <FilterPanel
      selectedCategories={selectedCategories}
      selectedBrands={selectedBrands}
      maxPrice={maxPrice ?? MAX_PRICE}
      inStockOnly={inStockOnly}
      onChangeCategories={setCategories}
      onChangeBrands={setBrands}
      onChangeMaxPrice={setMax}
      onChangeInStock={setInStock}
      onClear={clearAll}
      activeCount={activeCount}
    />
  )

  return (
    <div className="page">
      <div className="wrap">
        <Breadcrumbs
          items={[
            { label: 'Home', to: '/' },
            { label: 'Shop', to: singleCategory ? '/shop' : undefined },
            ...(singleCategory ? [{ label: singleCategory.name }] : []),
          ]}
        />
        <div className="page-head">
          <div>
            <p className="eyebrow">Shop</p>
            <h1>{heading}</h1>
          </div>
          <p className="lede">{lede}</p>
        </div>

        <div className="shop-layout">
          <aside className="shop-sidebar" aria-label="Filters">
            {filterPanel}
          </aside>

          <section aria-label="Products">
            <div className="shop-toolbar">
              <p className="shop-count" aria-live="polite">
                {results.length === 0 ? (
                  <>
                    <strong>0</strong> products
                  </>
                ) : totalPages > 1 ? (
                  <>
                    Showing <strong>{pageStart + 1}–{showingEnd}</strong> of{' '}
                    <strong>{results.length}</strong> products (Page {currentPage} of {totalPages})
                  </>
                ) : (
                  <>
                    <strong>{results.length}</strong>{' '}
                    {results.length === 1 ? 'product' : 'products'}
                  </>
                )}
              </p>
              <div className="shop-tools">
                <button
                  type="button"
                  className="btn btn--quiet btn--sm filter-toggle"
                  onClick={() => setFiltersOpen(true)}
                  aria-expanded={filtersOpen}
                  aria-controls="filter-drawer"
                >
                  <SlidersHorizontal size={15} aria-hidden="true" />
                  Filters{activeCount ? ` (${activeCount})` : ''}
                </button>
                <label className="sort-select">
                  <span>Sort</span>
                  <select value={sort} onChange={(event) => setSort(event.target.value as SortKey)}>
                    {sortOptions.map((option) => (
                      <option value={option.value} key={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>

            {activeCount > 0 ? (
              <div className="chips" aria-label="Active filters">
                {selectedCategories.map((id) => {
                  const category = categories.find((item) => item.id === id)
                  return (
                    <span className="chip" key={`category-${id}`}>
                      {category?.name ?? id}
                      <button
                        type="button"
                        aria-label={`Remove ${category?.name ?? id} filter`}
                        onClick={() => setCategories(toggleValue(selectedCategories, id))}
                      >
                        <X size={13} aria-hidden="true" />
                      </button>
                    </span>
                  )
                })}
                {selectedBrands.map((brand) => (
                  <span className="chip" key={`brand-${brand}`}>
                    {brand}
                    <button
                      type="button"
                      aria-label={`Remove ${brand} filter`}
                      onClick={() => setBrands(toggleValue(selectedBrands, brand))}
                    >
                      <X size={13} aria-hidden="true" />
                    </button>
                  </span>
                ))}
                {maxPrice !== null ? (
                  <span className="chip">
                    Up to {formatPrice(maxPrice)}
                    <button type="button" aria-label="Remove price filter" onClick={() => setMax(null)}>
                      <X size={13} aria-hidden="true" />
                    </button>
                  </span>
                ) : null}
                {inStockOnly ? (
                  <span className="chip">
                    In stock
                    <button
                      type="button"
                      aria-label="Remove in-stock filter"
                      onClick={() => setInStock(false)}
                    >
                      <X size={13} aria-hidden="true" />
                    </button>
                  </span>
                ) : null}
                {query ? (
                  <span className="chip">
                    “{query}”
                    <button
                      type="button"
                      aria-label="Remove search filter"
                      onClick={() =>
                        update((params) => {
                          params.delete('q')
                        })
                      }
                    >
                      <X size={13} aria-hidden="true" />
                    </button>
                  </span>
                ) : null}
                <button type="button" className="filter-clear" onClick={clearAll}>
                  Clear all
                </button>
              </div>
            ) : null}

            {paginatedResults.length ? (
              <>
                <div className="shop-grid">
                  {paginatedResults.map((product, index) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      eager={index < 6}
                      onQuickView={setQuickView}
                    />
                  ))}
                </div>

                {totalPages > 1 ? (
                  <nav className="pagination" aria-label="Catalog pages">
                    <button
                      type="button"
                      className="pagination__btn"
                      onClick={() => setPage(currentPage - 1)}
                      disabled={currentPage <= 1}
                    >
                      Previous
                    </button>
                    <div className="pagination__pages">
                      {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((pageNum) => (
                        <button
                          key={pageNum}
                          type="button"
                          className={`pagination__btn${
                            pageNum === currentPage ? ' pagination__btn--active' : ''
                          }`}
                          aria-current={pageNum === currentPage ? 'page' : undefined}
                          onClick={() => setPage(pageNum)}
                        >
                          {pageNum}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      className="pagination__btn"
                      onClick={() => setPage(currentPage + 1)}
                      disabled={currentPage >= totalPages}
                    >
                      Next
                    </button>
                  </nav>
                ) : null}
              </>
            ) : (
              <EmptyState
                title="Nothing matches all of those filters"
                actions={
                  <>
                    <Button variant="quiet" onClick={clearAll}>
                      Clear filters
                    </Button>
                    <Button variant="primary" to="/shop">
                      Back to all products
                    </Button>
                  </>
                }
              >
                Try removing a brand or raising the price limit. The full catalogue holds {products.length} products.
              </EmptyState>
            )}
          </section>
        </div>
      </div>

      {filtersOpen ? (
        <div
          ref={drawerRef}
          className="filter-drawer"
          id="filter-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Filters"
        >
          <div className="filter-drawer__head">
            <h2>Filters</h2>
            <button type="button" className="icon-btn" onClick={() => setFiltersOpen(false)} aria-label="Close filters">
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          <div className="filter-drawer__body">{filterPanel}</div>
          <div className="filter-drawer__foot">
            <Button block onClick={() => setFiltersOpen(false)}>
              Show {results.length} {results.length === 1 ? 'product' : 'products'}
            </Button>
          </div>
        </div>
      ) : null}

      <QuickView product={quickView} onClose={() => setQuickView(null)} />
    </div>
  )
}
