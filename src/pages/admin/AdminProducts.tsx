import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Check,
  ImagePlus,
  LoaderCircle,
  Package,
  Plus,
  RotateCcw,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react'
import { AdminConfirmDialog } from '../../components/admin/AdminConfirmDialog'
import {
  AdminEmptyState,
  AdminFeedback,
  AdminLoadingState,
} from '../../components/admin/AdminFeedback'
import {
  archiveAdminProduct,
  createAdminProduct,
  fetchAdminProducts,
  updateAdminProduct,
  uploadAdminImage,
} from '../../lib/adminApi'
import { assetUrl, formatPrice } from '../../lib/format'
import { useAdminAuth } from '../../store/AdminAuthProvider'
import { useStore } from '../../store/StoreProvider'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import type { AdminProduct } from '../../types'

const CATEGORIES = [
  'laptops',
  'gaming-laptops',
  'desktops',
  'monitors',
  'keyboards',
  'mice',
  'headphones',
  'storage',
  'accessories',
  'gadgets',
]

const STOCK_OPTIONS = ['in-stock', 'low-stock', 'out-of-stock']

type ProductFilter = 'all' | 'restock' | 'out-of-stock' | 'featured' | 'archived'

type NewProduct = {
  name: string
  brand: string
  category: string
  price: string
  stock_qty: string
  summary: string
  description: string
  image_url: string
}

const EMPTY_FORM: NewProduct = {
  name: '',
  brand: '',
  category: 'laptops',
  price: '',
  stock_qty: '10',
  summary: '',
  description: '',
  image_url: '',
}

export function AdminProducts() {
  useDocumentTitle('Admin products')
  const { token } = useAdminAuth()
  const { refreshCatalog } = useStore()
  const [searchParams, setSearchParams] = useSearchParams()

  const activeFilter = (searchParams.get('filter') as ProductFilter) || 'all'
  const activeCategory = searchParams.get('category') || 'all'
  const query = searchParams.get('q') || ''

  const [products, setProducts] = useState<AdminProduct[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState<NewProduct>(EMPTY_FORM)
  const [creating, setCreating] = useState(false)
  const [uploadingNewImage, setUploadingNewImage] = useState(false)
  const [archiveCandidate, setArchiveCandidate] = useState<AdminProduct | null>(null)

  function updateQueryParam(key: string, value: string) {
    const next = new URLSearchParams(searchParams)
    if (!value || value === 'all') next.delete(key)
    else next.set(key, value)
    setSearchParams(next, { replace: true })
  }

  useEffect(() => {
    if (!token) return
    let active = true
    setLoading(true)

    fetchAdminProducts(token)
      .then((rows) => {
        if (active) setProducts(rows)
      })
      .catch((requestError) => {
        if (active) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : 'Could not load products.',
          )
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [token])

  const counts = useMemo(() => {
    let live = 0
    let restock = 0
    let out = 0
    let featured = 0
    let archived = 0
    for (const p of products) {
      if (p.archived) {
        archived += 1
        continue
      }
      live += 1
      if (p.stock === 'out-of-stock') out += 1
      if (p.stock !== 'in-stock') restock += 1
      if (p.featured) featured += 1
    }
    return { all: products.length, live, restock, out, featured, archived }
  }, [products])

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return products.filter((product) => {
      if (activeFilter === 'archived' && !product.archived) return false
      if (activeFilter === 'restock' && (product.archived || product.stock === 'in-stock')) return false
      if (activeFilter === 'out-of-stock' && (product.archived || product.stock !== 'out-of-stock')) return false
      if (activeFilter === 'featured' && (product.archived || !product.featured)) return false
      if (activeCategory !== 'all' && product.category !== activeCategory) return false
      if (!needle) return true
      return `${product.name} ${product.brand} ${product.category}`.toLowerCase().includes(needle)
    })
  }, [products, query, activeFilter, activeCategory])

  async function patchProduct(
    productId: string,
    payload: Partial<{
      price: number
      stock: string
      stock_qty: number
      image_url: string
      featured: boolean
      archived: boolean
    }>,
  ) {
    if (!token) return
    setBusyId(productId)
    setError(null)
    setNotice(null)

    try {
      const updated = await updateAdminProduct(token, productId, payload)
      setProducts((current) =>
        current.map((product) => (product.id === updated.id ? updated : product)),
      )
      setNotice(`Saved changes for ${updated.name}.`)
      void refreshCatalog()
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : 'Could not save the change.',
      )
    } finally {
      setBusyId(null)
    }
  }

  async function confirmArchive() {
    if (!token || !archiveCandidate) return
    const target = archiveCandidate
    setBusyId(target.id)
    setError(null)
    setNotice(null)

    try {
      const response = await archiveAdminProduct(token, target.id)
      setProducts((current) =>
        current.map((item) =>
          item.id === target.id
            ? { ...item, archived: true, stock: 'out-of-stock' }
            : item,
        ),
      )
      setNotice(response.message)
      setArchiveCandidate(null)
      void refreshCatalog()
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : 'Could not archive the product.',
      )
    } finally {
      setBusyId(null)
    }
  }

  function updateForm<K extends keyof NewProduct>(key: K, value: NewProduct[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  async function onUploadNewImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || !token) return
    setError(null)
    setUploadingNewImage(true)
    try {
      const savedUrl = await uploadAdminImage(token, file)
      updateForm('image_url', savedUrl)
    } catch (uploadErr) {
      setError(
        uploadErr instanceof Error ? uploadErr.message : 'Could not upload image.',
      )
    } finally {
      setUploadingNewImage(false)
    }
  }

  async function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!token) return
    setError(null)
    setNotice(null)

    if (!form.name.trim() || !form.brand.trim() || !form.price) {
      setError('Product name, brand, and INR price are required.')
      return
    }

    setCreating(true)

    try {
      const created = await createAdminProduct(token, {
        name: form.name.trim(),
        brand: form.brand.trim(),
        category: form.category,
        price: Number(form.price),
        stock_qty: form.stock_qty === '' ? 10 : Math.max(0, Math.round(Number(form.stock_qty))),
        summary: form.summary.trim(),
        description: form.description.trim(),
        image_url: form.image_url.trim() || null,
      })

      setProducts((current) => [created, ...current])
      setForm(EMPTY_FORM)
      setShowForm(false)
      setNotice(`Added ${created.name} to the catalogue.`)
      void refreshCatalog()
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : 'Could not add the product.',
      )
    } finally {
      setCreating(false)
    }
  }

  return (
    <div className="admin-page">
      <div className="admin-page__head">
        <div>
          <h1>Products</h1>
          <p className="admin-page__lede">
            Update INR pricing, stock counts, merchandising status, and product imagery across{' '}
            <strong className="admin-mono">{counts.live}</strong> active and{' '}
            <strong className="admin-mono">{counts.archived}</strong> archived items.
          </p>
        </div>

        <button
          type="button"
          className={`admin-btn ${showForm ? 'admin-btn--ghost' : 'admin-btn--primary'}`}
          onClick={() => setShowForm((value) => !value)}
          aria-expanded={showForm}
        >
          {showForm ? <X size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
          <span>{showForm ? 'Close form' : 'Add product'}</span>
        </button>
      </div>

      <AdminFeedback
        error={error}
        notice={notice}
        onClearError={() => setError(null)}
        onClearNotice={() => setNotice(null)}
      />

      {showForm ? (
        <form className="admin-surface admin-create-form" onSubmit={onCreate}>
          <div className="admin-surface__head">
            <div>
              <h2>Add new product</h2>
              <p>Saves directly to the catalogue and refreshes storefront search.</p>
            </div>
          </div>

          <div className="admin-form-grid">
            <div className="admin-field">
              <label htmlFor="new-name">Product name</label>
              <input
                id="new-name"
                value={form.name}
                onChange={(event) => updateForm('name', event.target.value)}
                placeholder="ASUS Vivobook S 14…"
                required
              />
            </div>

            <div className="admin-field">
              <label htmlFor="new-brand">Brand</label>
              <input
                id="new-brand"
                value={form.brand}
                onChange={(event) => updateForm('brand', event.target.value)}
                placeholder="ASUS"
                required
              />
            </div>

            <div className="admin-field">
              <label htmlFor="new-category">Category</label>
              <select
                id="new-category"
                value={form.category}
                onChange={(event) => updateForm('category', event.target.value)}
              >
                {CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
            </div>

            <div className="admin-field">
              <label htmlFor="new-price">Price (INR)</label>
              <input
                id="new-price"
                type="number"
                min="0"
                step="0.01"
                value={form.price}
                onChange={(event) => updateForm('price', event.target.value)}
                placeholder="74990"
                required
              />
            </div>

            <div className="admin-field">
              <label htmlFor="new-stock-qty">Stock quantity</label>
              <input
                id="new-stock-qty"
                type="number"
                min="0"
                step="1"
                value={form.stock_qty}
                onChange={(event) => updateForm('stock_qty', event.target.value)}
                placeholder="10"
              />
            </div>

            <div className="admin-field">
              <label htmlFor="new-image">Image URL or upload</label>
              <div className="admin-img-upload-field">
                {form.image_url ? (
                  <img
                    src={assetUrl(form.image_url)}
                    alt="New product preview"
                    className="admin-img-upload-field__preview"
                    width={40}
                    height={30}
                  />
                ) : null}
                <input
                  id="new-image"
                  value={form.image_url}
                  onChange={(event) => updateForm('image_url', event.target.value)}
                  placeholder="https://… or /products/…"
                />
                <label className="admin-btn admin-btn--ghost admin-btn--sm admin-upload-label">
                  {uploadingNewImage ? (
                    <LoaderCircle className="spin" size={14} aria-hidden="true" />
                  ) : (
                    <ImagePlus size={14} aria-hidden="true" />
                  )}
                  <span>Upload</span>
                  <input type="file" accept="image/*" onChange={onUploadNewImage} hidden />
                </label>
              </div>
            </div>
          </div>

          <div className="admin-form-grid admin-form-grid--wide">
            <div className="admin-field">
              <label htmlFor="new-summary">Short summary</label>
              <input
                id="new-summary"
                value={form.summary}
                onChange={(event) => updateForm('summary', event.target.value)}
                placeholder="Concise summary displayed in product cards…"
              />
            </div>

            <div className="admin-field">
              <label htmlFor="new-description">Description</label>
              <textarea
                id="new-description"
                rows={3}
                value={form.description}
                onChange={(event) => updateForm('description', event.target.value)}
                placeholder="Detailed overview displayed on the product page…"
              />
            </div>
          </div>

          <div className="admin-form-actions">
            <button
              type="button"
              className="admin-btn admin-btn--ghost"
              onClick={() => {
                setShowForm(false)
                setForm(EMPTY_FORM)
              }}
            >
              Cancel
            </button>
            <button type="submit" className="admin-btn admin-btn--primary" disabled={creating}>
              {creating ? (
                <LoaderCircle className="spin" size={16} aria-hidden="true" />
              ) : (
                <Plus size={16} aria-hidden="true" />
              )}
              <span>{creating ? 'Adding product…' : 'Create product'}</span>
            </button>
          </div>
        </form>
      ) : null}

      <section className="admin-surface" aria-labelledby="product-table-title">
        <div className="admin-toolbar">
          <div className="admin-filter-tabs" role="tablist" aria-label="Filter catalogue by state">
            {(
              [
                ['all', `All (${counts.all})`],
                ['restock', `Restock (${counts.restock})`],
                ['out-of-stock', `Out of stock (${counts.out})`],
                ['featured', `Featured (${counts.featured})`],
                ['archived', `Archived (${counts.archived})`],
              ] as Array<[ProductFilter, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={activeFilter === key}
                className={`admin-filter-tab${activeFilter === key ? ' is-active' : ''}`}
                onClick={() => updateQueryParam('filter', key)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="admin-toolbar__controls">
            <select
              value={activeCategory}
              onChange={(event) => updateQueryParam('category', event.target.value)}
              aria-label="Filter by product category"
              className="admin-select"
            >
              <option value="all">All categories</option>
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <label className="admin-search">
              <Search size={15} aria-hidden="true" />
              <input
                value={query}
                onChange={(event) => updateQueryParam('q', event.target.value)}
                placeholder="Search name, brand, or category…"
                aria-label="Search products"
              />
            </label>
          </div>
        </div>

        <h2 id="product-table-title" className="admin-sr-only">
          Catalogue inventory list
        </h2>

        {loading ? (
          <AdminLoadingState label="Loading catalogue products…" />
        ) : visible.length === 0 ? (
          <AdminEmptyState
            icon={Package}
            title="No matching products"
            detail="Adjust your search term, category selection, or status filter."
            action={
              <button
                type="button"
                className="admin-btn admin-btn--ghost admin-btn--sm"
                onClick={() => setSearchParams({}, { replace: true })}
              >
                Reset filters
              </button>
            }
          />
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table admin-table--products">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Price (INR)</th>
                  <th>Qty</th>
                  <th>Availability</th>
                  <th>Spotlight</th>
                  <th>Status</th>
                  <th className="admin-table__right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((product) => (
                  <ProductRow
                    key={product.id}
                    product={product}
                    token={token}
                    busy={busyId === product.id}
                    onPatch={patchProduct}
                    onRequestArchive={setArchiveCandidate}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <AdminConfirmDialog
        open={Boolean(archiveCandidate)}
        title={`Archive “${archiveCandidate?.name ?? ''}”?`}
        description="Archived items are hidden from customer search and category listings immediately."
        consequence="Historical customer orders keep their existing line items untouched, and you can restore the product later."
        confirmLabel="Archive product"
        tone="danger"
        busy={Boolean(archiveCandidate && busyId === archiveCandidate.id)}
        onConfirm={() => void confirmArchive()}
        onCancel={() => setArchiveCandidate(null)}
      />
    </div>
  )
}

function ProductRow({
  product,
  token,
  busy,
  onPatch,
  onRequestArchive,
}: {
  product: AdminProduct
  token: string | null
  busy: boolean
  onPatch: (
    productId: string,
    payload: Partial<{
      price: number
      stock: string
      stock_qty: number
      image_url: string
      featured: boolean
      archived: boolean
    }>,
  ) => void
  onRequestArchive: (product: AdminProduct) => void
}) {
  const [price, setPrice] = useState(String(product.price))
  const [qty, setQty] = useState(String(product.stock_qty ?? 0))
  const [editingImage, setEditingImage] = useState(false)
  const [imageDraft, setImageDraft] = useState(product.images[0]?.src ?? '')
  const [uploadingRowImg, setUploadingRowImg] = useState(false)

  useEffect(() => {
    setPrice(String(product.price))
  }, [product.price])

  useEffect(() => {
    setQty(String(product.stock_qty ?? 0))
  }, [product.stock_qty])

  useEffect(() => {
    setImageDraft(product.images[0]?.src ?? '')
  }, [product.images])

  async function onUploadRowImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || !token) return
    setUploadingRowImg(true)
    try {
      const savedUrl = await uploadAdminImage(token, file)
      setImageDraft(savedUrl)
      onPatch(product.id, { image_url: savedUrl })
      setEditingImage(false)
    } finally {
      setUploadingRowImg(false)
    }
  }

  const priceChanged = Number(price) !== product.price
  const qtyChanged = Number(qty) !== (product.stock_qty ?? 0)
  const thumbSrc = assetUrl(product.images[0]?.src || '/placeholder.svg')

  return (
    <tr className={`admin-prod-row${product.archived ? ' is-archived' : ''}`}>
      <td data-label="Product">
        <div className="admin-prod-cell">
          <img
            src={thumbSrc}
            alt=""
            className="admin-prod-thumb"
            width={48}
            height={36}
            loading="lazy"
          />
          <div className="admin-prod-cell__meta">
            <span className="admin-table__primary">{product.name}</span>
            <span className="admin-table__secondary">
              {product.brand} · {product.category}
              <button
                type="button"
                className="admin-inline-link"
                onClick={() => setEditingImage((prev) => !prev)}
                disabled={busy}
              >
                {editingImage ? 'Close image' : 'Edit image'}
              </button>
            </span>
          </div>
        </div>

        {editingImage ? (
          <div className="admin-img-inline">
            <input
              type="text"
              value={imageDraft}
              onChange={(event) => setImageDraft(event.target.value)}
              placeholder="https://… or /products/…"
              aria-label={`Image URL for ${product.name}`}
              disabled={busy || uploadingRowImg}
            />
            <button
              type="button"
              className="admin-btn admin-btn--sm admin-btn--primary"
              disabled={busy || uploadingRowImg || !imageDraft.trim()}
              onClick={() => {
                onPatch(product.id, { image_url: imageDraft.trim() })
                setEditingImage(false)
              }}
            >
              Save
            </button>
            <label className="admin-btn admin-btn--sm admin-btn--ghost admin-upload-label">
              {uploadingRowImg ? 'Uploading…' : 'Upload'}
              <input type="file" accept="image/*" onChange={onUploadRowImage} hidden />
            </label>
          </div>
        ) : null}
      </td>

      <td data-label="Price">
        <div className="admin-inline-metric">
          <div className="admin-inline-input">
            <span aria-hidden="true">₹</span>
            <input
              type="number"
              min="0"
              step="0.01"
              value={price}
              onChange={(event) => setPrice(event.target.value)}
              aria-label={`Price for ${product.name}`}
              disabled={busy}
            />
          </div>
          {priceChanged ? (
            <button
              type="button"
              className="admin-save-tick"
              onClick={() => onPatch(product.id, { price: Number(price) })}
              disabled={busy}
              title={`Save ${formatPrice(Number(price))}`}
              aria-label={`Save price for ${product.name}`}
            >
              <Check size={14} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </td>

      <td data-label="Qty">
        <div className="admin-inline-metric">
          <div className="admin-inline-input admin-inline-input--qty">
            <input
              type="number"
              min="0"
              step="1"
              value={qty}
              onChange={(event) => setQty(event.target.value)}
              aria-label={`Stock quantity for ${product.name}`}
              disabled={busy}
            />
          </div>
          {qtyChanged ? (
            <button
              type="button"
              className="admin-save-tick"
              onClick={() =>
                onPatch(product.id, {
                  stock_qty: Math.max(0, Math.round(Number(qty))),
                })
              }
              disabled={busy}
              aria-label={`Save stock quantity for ${product.name}`}
            >
              <Check size={14} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </td>

      <td data-label="Availability">
        <select
          className={`admin-stock-select admin-stock-select--${product.stock}`}
          value={product.stock}
          onChange={(event) => onPatch(product.id, { stock: event.target.value })}
          aria-label={`Stock status for ${product.name}`}
          disabled={busy}
        >
          {STOCK_OPTIONS.map((stock) => (
            <option key={stock} value={stock}>
              {stock}
            </option>
          ))}
        </select>
      </td>

      <td data-label="Spotlight">
        <button
          type="button"
          className={`admin-feature-toggle${product.featured ? ' is-featured' : ''}`}
          aria-pressed={product.featured}
          onClick={() => onPatch(product.id, { featured: !product.featured })}
          disabled={busy}
        >
          <Star size={13} aria-hidden="true" />
          <span>{product.featured ? 'Featured' : 'Standard'}</span>
        </button>
      </td>

      <td data-label="Status">
        <span
          className={`admin-pill ${
            product.archived ? 'admin-pill--archived' : 'admin-pill--active'
          }`}
        >
          {product.archived ? 'Archived' : 'Live'}
        </span>
      </td>

      <td className="admin-table__right" data-label="Actions">
        <div className="admin-row-actions">
          <span className="admin-table__secondary admin-mono">{formatPrice(product.price)}</span>
          {product.archived ? (
            <button
              type="button"
              className="admin-btn admin-btn--sm admin-btn--ghost"
              onClick={() => onPatch(product.id, { archived: false })}
              disabled={busy}
              aria-label={`Restore ${product.name}`}
            >
              <RotateCcw size={14} aria-hidden="true" />
              <span>Restore</span>
            </button>
          ) : (
            <button
              type="button"
              className="admin-icon-btn admin-icon-btn--danger"
              onClick={() => onRequestArchive(product)}
              disabled={busy}
              title={`Archive ${product.name}`}
              aria-label={`Archive ${product.name}`}
            >
              <Trash2 size={15} aria-hidden="true" />
            </button>
          )}
        </div>
      </td>
    </tr>
  )
}
