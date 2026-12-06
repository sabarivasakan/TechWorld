import { useState } from 'react'
import { Heart, ShoppingBag, Trash2 } from 'lucide-react'
import { getProductById } from '../data/products'
import { useStore } from '../store/StoreProvider'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { Breadcrumbs } from '../components/ui/Breadcrumbs'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { ProductCard } from '../components/shop/ProductCard'
import { QuickView } from '../components/shop/QuickView'
import type { Product } from '../types'

export function Wishlist() {
  useDocumentTitle('Wishlist')
  const { wishlist, moveWishlistToCart, removeFromWishlist } = useStore()
  const [quickView, setQuickView] = useState<Product | null>(null)

  const products = wishlist
    .map((id) => getProductById(id))
    .filter((product): product is NonNullable<typeof product> => Boolean(product))

  return (
    <div className="page">
      <div className="wrap">
        <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'Wishlist' }]} />
        <div className="page-head">
          <div>
            <p className="eyebrow">Saved</p>
            <h1>Your wishlist.</h1>
          </div>
          <p className="lede">
            {products.length
              ? `${products.length} ${products.length === 1 ? 'product' : 'products'} saved on this device. Move items to your cart whenever you are ready.`
              : 'Nothing saved yet. Use the heart button on any product card to save it here for later.'}
          </p>
        </div>

        {products.length ? (
          <div className="acc-grid">
            {products.map((product) => {
              const soldOut = product.stock === 'out-of-stock'
              return (
                <ProductCard
                  key={product.id}
                  product={product}
                  onQuickView={setQuickView}
                  showStock
                  actions={
                    <div className="wishlist-actions">
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={soldOut}
                        onClick={() => moveWishlistToCart(product.id)}
                        aria-label={soldOut ? `${product.name} is out of stock` : `Move ${product.name} to cart`}
                      >
                        <ShoppingBag size={14} strokeWidth={1.6} aria-hidden="true" />
                        {soldOut ? 'Out of stock' : 'Move to cart'}
                      </Button>
                      <button
                        type="button"
                        className="cart-line__remove"
                        onClick={() => removeFromWishlist(product.id)}
                        aria-label={`Remove ${product.name} from wishlist`}
                      >
                        <Trash2 size={13} aria-hidden="true" style={{ display: 'inline', marginRight: 4 }} />
                        Remove
                      </button>
                    </div>
                  }
                />
              )
            })}
          </div>
        ) : (
          <EmptyState
            title="No saved products yet"
            icon={<Heart size={30} strokeWidth={1.4} aria-hidden="true" />}
            actions={
              <>
                <Button to="/shop">Explore our products</Button>
                <Button to="/shop?category=laptops" variant="quiet">
                  Browse laptops
                </Button>
              </>
            }
          >
            Use the heart on a product card to keep it here. Your wishlist stays on this device.
          </EmptyState>
        )}
      </div>

      <QuickView product={quickView} onClose={() => setQuickView(null)} />
    </div>
  )
}
