import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  AlertTriangle,
  Check,
  LoaderCircle,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react'
import {
  archiveAdminProduct,
  createAdminProduct,
  fetchAdminProducts,
  updateAdminProduct,
} from '../../lib/adminApi'
import { formatPrice } from '../../lib/format'
import { useAdminAuth } from '../../store/AdminAuthProvider'
import { useStore } from '../../store/StoreProvider'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import type { AdminProduct } from '../../types'

const CATEGORIES = [
  'laptops',
  'gaming-laptops',
  'monitors',
  'keyboards',
  'mice',
  'headphones',
  'storage',
  'accessories',
]

const STOCK_OPTIONS = ['in-stock', 'low-stock', 'out-of-stock']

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

  const [products, setProducts] = useState<AdminProduct[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState<NewProduct>(EMPTY_FORM)
  const [creating, setCreating] = useState(false)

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

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return products
    return products.filter((product) =>
      `${product.name} ${product.brand} ${product.category}`.toLowerCase().includes(needle),
    )
  }, [products, query])

  async function patchProduct(
    productId: string,
    payload: Partial<{
      price: number
      stock: string
      stock_qty: number
      featured: boolean
      archived: boolean
    }>,
  ) {
    if (!token) return
    setBusyId(productId)
    setError(null)

    try {
      const updated = await updateAdminProduct(token, productId, payload)
      setProducts((current) =>
        current.map((product) => (product.id === updated.id ? updated : product)),
      )
      setNotice(`Saved ${updated.name}.`)
      void refreshCatalog()
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : 'Could not save the change.',
      )
    } finally {
      setBusyId(null)
    }
  }

  async function removeProduct(product: AdminProduct) {
    if (!token) return
    if (!window.confirm(`Remove “${product.name}” from the shop?`)) return

    setBusyId(product.id)
    setError(null)

    try {
      const response = await archiveAdminProduct(token, product.id)
      setProducts((current) =>
        current.map((item) =>
          item.id === product.id
            ? { ...item, archived: true, stock: 'out-of-stock' }
            : item,
        ),
      )
      setNotice(response.message)
      void refreshCatalog()
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : 'Could not remove the product.',
      )
    } finally {
      setBusyId(null)
    }
  }

  function updateForm<K extends keyof NewProduct>(key: K, value: NewProduct[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  async function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!token) return
    setError(null)

    if (!form.name.trim() || !form.brand.trim() || !form.price) {
      setError('Name, brand and price are required.')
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
      setNotice(`Added ${created.name}.`)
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
          <p className="admin-eyebrow">Catalogue</p>
          <h1>Products</h1>
          <p className="admin-page__lede">
            Change prices and stock, feature a product, or add something new. Removed
            products are archived so old orders stay intact.
          </p>
        </div>
        <button
          type="button"
          className="admin-btn admin-btn--primary"
          onClick={() => setShowForm((value) => !value)}
        >
          <Plus size={16} aria-hidden="true" />
          {showForm ? 'Close form' : 'Add product'}
        </button>
      </div>

      {error ? (
        <p className="admin-form-error" role="alert">
          <AlertTriangle size={15} aria-hidden="true" /> {error}
        </p>
      ) : null}

      {notice ? (
        <p className="admin-notice" role="status">
          <Check size={15} aria-hidden="true" /> {notice}
        </p>
      ) : null}

      {showForm ? (
        <form className="admin-card admin-form" onSubmit={onCreate}>
          <h2>New product</h2>

          <div className="admin-form__grid">
            <div className="admin-field">
              <label htmlFor="new-name">Name</label>
              <input
                id="new-name"
                value={form.name}
                onChange={(event) => updateForm('name', event.target.value)}
                placeholder="AeroBook 15"
                required
              />
            </div>

            <div className="admin-field">
              <label htmlFor="new-brand">Brand</label>
              <input
                id="new-brand"
                value={form.brand}
                onChange={(event) => updateForm('brand', event.target.value)}
                placeholder="TechWorld"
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
                placeholder="1299"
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
              <label htmlFor="new-image">Image URL (optional)</label>
              <input
                id="new-image"
                value={form.image_url}
                onChange={(event) => updateForm('image_url', event.target.value)}
                placeholder="https://…"
              />
            </div>
          </div>

          <div className="admin-field">
            <label htmlFor="new-summary">Short summary</label>
            <input
              id="new-summary"
              value={form.summary}
              onChange={(event) => updateForm('summary', event.target.value)}
              placeholder="One sentence shown in cards."
            />
          </div>

          <div className="admin-field">
            <label htmlFor="new-description">Description</label>
            <textarea
              id="new-description"
              rows={3}
              value={form.description}
              onChange={(event) => updateForm('description', event.target.value)}
              placeholder="Longer description for the product page."
            />
          </div>

          <div className="admin-form__actions">
            <button type="submit" className="admin-btn admin-btn--primary" disabled={creating}>
              {creating ? <LoaderCircle className="spin" size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
              {creating ? 'Adding…' : 'Add product'}
            </button>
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
          </div>
        </form>
      ) : null}

      <section className="admin-card" aria-labelledby="product-table-title">
        <header className="admin-card__head">
          <div>
            <h2 id="product-table-title">All products</h2>
            <p>
              {products.filter((product) => !product.archived).length} live ·{' '}
              {products.filter((product) => product.archived).length} archived
            </p>
          </div>

          <label className="admin-search">
            <Search size={15} aria-hidden="true" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search products"
              aria-label="Search products"
            />
          </label>
        </header>

        {loading ? (
          <div className="admin-loading admin-loading--inline">
            <LoaderCircle className="spin" size={20} aria-hidden="true" />
            <p>Loading products…</p>
          </div>
        ) : visible.length === 0 ? (
          <p className="admin-empty">No products match that search.</p>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table admin-table--products">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Price</th>
                  <th>Qty</th>
                  <th>Stock</th>
                  <th>Featured</th>
                  <th>Status</th>
                  <th className="admin-table__right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((product) => (
                  <ProductRow
                    key={product.id}
                    product={product}
                    busy={busyId === product.id}
                    onPatch={patchProduct}
                    onRemove={removeProduct}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}

function ProductRow({
  product,
  busy,
  onPatch,
  onRemove,
}: {
  product: AdminProduct
  busy: boolean
  onPatch: (
    productId: string,
    payload: Partial<{
      price: number
      stock: string
      stock_qty: number
      featured: boolean
      archived: boolean
    }>,
  ) => void
  onRemove: (product: AdminProduct) => void
}) {
  const [price, setPrice] = useState(String(product.price))
  const [qty, setQty] = useState(String(product.stock_qty ?? 0))

  useEffect(() => {
    setPrice(String(product.price))
  }, [product.price])

  useEffect(() => {
    setQty(String(product.stock_qty ?? 0))
  }, [product.stock_qty])

  const priceChanged = Number(price) !== product.price
  const qtyChanged = Number(qty) !== (product.stock_qty ?? 0)

  return (
    <tr className={product.archived ? 'is-archived' : undefined}>
      <td>
        <span className="admin-table__strong">{product.name}</span>
        <span className="admin-table__sub">
          {product.brand} · {product.category}
        </span>
      </td>

      <td>
        <div className="admin-price-edit">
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
          {priceChanged ? (
            <button
              type="button"
              onClick={() => onPatch(product.id, { price: Number(price) })}
              disabled={busy}
              aria-label={`Save price for ${product.name}`}
            >
              <Check size={14} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </td>

      <td>
        <div className="admin-qty-edit">
          <input
            type="number"
            min="0"
            step="1"
            value={qty}
            onChange={(event) => setQty(event.target.value)}
            aria-label={`Stock quantity for ${product.name}`}
            disabled={busy}
          />
          {qtyChanged ? (
            <button
              type="button"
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

      <td>
        <select
          className={`admin-stock-select admin-stock-select--${product.stock}`}
          value={product.stock}
          onChange={(event) => onPatch(product.id, { stock: event.target.value })}
          aria-label={`Stock for ${product.name}`}
          disabled={busy}
        >
          {STOCK_OPTIONS.map((stock) => (
            <option key={stock} value={stock}>
              {stock}
            </option>
          ))}
        </select>
      </td>

      <td>
        <label className="admin-check">
          <input
            type="checkbox"
            checked={product.featured}
            onChange={() => onPatch(product.id, { featured: !product.featured })}
            disabled={busy}
          />
          <span>{product.featured ? 'Featured' : 'Standard'}</span>
        </label>
      </td>

      <td>
        <span
          className={`admin-status ${
            product.archived ? 'admin-status--archived' : 'admin-status--active'
          }`}
        >
          {product.archived ? 'Archived' : 'Live'}
        </span>
      </td>

      <td className="admin-table__right">
        {product.archived ? (
          <button
            type="button"
            className="admin-icon-btn"
            onClick={() => onPatch(product.id, { archived: false })}
            disabled={busy}
            title="Restore product"
            aria-label={`Restore ${product.name}`}
          >
            <RotateCcw size={15} aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            className="admin-icon-btn admin-icon-btn--danger"
            onClick={() => onRemove(product)}
            disabled={busy}
            title="Remove product"
            aria-label={`Remove ${product.name}`}
          >
            <Trash2 size={15} aria-hidden="true" />
          </button>
        )}
        <span className="admin-table__sub" style={{ marginLeft: 8 }}>
          {formatPrice(product.price)}
        </span>
      </td>
    </tr>
  )
}
