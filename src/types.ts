export type CategoryId =
  | 'laptops'
  | 'gaming-laptops'
  | 'monitors'
  | 'keyboards'
  | 'mice'
  | 'headphones'
  | 'storage'
  | 'accessories'

export type StockState = 'in-stock' | 'low-stock' | 'out-of-stock'

export type Spec = { label: string; value: string }

export type ProductImage = { src: string; alt: string }

export type Product = {
  id: string
  slug: string
  name: string
  brand: string
  category: CategoryId
  price: number
  stock: StockState
  badge?: 'Featured'
  summary: string
  description: string
  specs: Spec[]
  images: ProductImage[]
  featured?: boolean
  releasedAt: string
}

export type Category = {
  id: CategoryId
  name: string
  shortName: string
  description: string
  image: ProductImage
  mood: 'wide' | 'tall' | 'regular'
}

export type CartLine = { productId: string; quantity: number }
export type WishlistEntry = { productId: string; addedAt: number }
export type ToastKind = 'cart' | 'wishlist' | 'info'
export type Toast = { id: number; kind: ToastKind; title: string; message?: string }
