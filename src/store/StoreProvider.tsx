import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type { CartLine, Product, Toast, ToastKind } from '../types'
import {
  products as staticProducts,
} from '../data/products'
import { apiRequest } from '../lib/api'
import { loadStored, saveStored } from '../lib/storage'

type State = {
  cart: CartLine[]
  wishlist: string[]
  toasts: Toast[]
}

type Action =
  | { type: 'cart/add'; productId: string; quantity: number }
  | { type: 'cart/set'; productId: string; quantity: number }
  | { type: 'cart/remove'; productId: string }
  | { type: 'cart/clear' }
  | { type: 'wishlist/toggle'; productId: string }
  | { type: 'wishlist/remove'; productId: string }
  | { type: 'toast/add'; toast: Toast }
  | { type: 'toast/dismiss'; id: number }

function readInitialState(): State {
  const savedCart = loadStored<CartLine[]>('cart', [])
  const savedWishlist = loadStored<string[]>('wishlist', [])

  const cart = Array.isArray(savedCart)
    ? savedCart
        .filter(
          (line) =>
            line &&
            typeof line.productId === 'string' &&
            line.productId.trim().length > 0 &&
            Number.isFinite(line.quantity) &&
            line.quantity > 0,
        )
        .map((line) => ({
          productId: line.productId,
          quantity: Math.min(99, Math.max(1, Math.round(line.quantity))),
        }))
    : []

  const wishlist = Array.isArray(savedWishlist)
    ? Array.from(
        new Set(
          savedWishlist.filter(
            (id): id is string => typeof id === 'string' && id.trim().length > 0,
          ),
        ),
      )
    : []

  return { cart, wishlist, toasts: [] }
}

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'cart/add': {
      const existing = state.cart.find((line) => line.productId === action.productId)
      if (existing) {
        return {
          ...state,
          cart: state.cart.map((line) =>
            line.productId === action.productId
              ? { ...line, quantity: Math.min(99, line.quantity + action.quantity) }
              : line,
          ),
        }
      }
      return {
        ...state,
        cart: [
          ...state.cart,
          { productId: action.productId, quantity: Math.min(99, Math.max(1, action.quantity)) },
        ],
      }
    }
    case 'cart/set': {
      if (action.quantity <= 0) {
        return { ...state, cart: state.cart.filter((line) => line.productId !== action.productId) }
      }
      return {
        ...state,
        cart: state.cart.map((line) =>
          line.productId === action.productId
            ? { ...line, quantity: Math.min(99, Math.round(action.quantity)) }
            : line,
        ),
      }
    }
    case 'cart/remove':
      return { ...state, cart: state.cart.filter((line) => line.productId !== action.productId) }
    case 'cart/clear':
      return { ...state, cart: [] }
    case 'wishlist/toggle':
      return {
        ...state,
        wishlist: state.wishlist.includes(action.productId)
          ? state.wishlist.filter((id) => id !== action.productId)
          : [...state.wishlist, action.productId],
      }
    case 'wishlist/remove':
      return { ...state, wishlist: state.wishlist.filter((id) => id !== action.productId) }
    case 'toast/add':
      return { ...state, toasts: [...state.toasts.slice(-2), action.toast] }
    case 'toast/dismiss':
      return { ...state, toasts: state.toasts.filter((toast) => toast.id !== action.id) }
    default:
      return state
  }
}

type ApiProductShape = Omit<Product, 'releasedAt'> & {
  released_at?: string | null
  releasedAt?: string
}

function normalizeApiProduct(raw: ApiProductShape): Product {
  return {
    ...raw,
    badge: raw.featured ? 'Featured' : undefined,
    releasedAt: raw.releasedAt ?? raw.released_at ?? '',
  }
}

type StoreValue = {
  products: Product[]
  getProduct: (slug: string) => Product | undefined
  getProductById: (id: string) => Product | undefined
  refreshCatalog: () => Promise<void>
  cart: CartLine[]
  wishlist: string[]
  toasts: Toast[]
  cartCount: number
  subtotal: number
  addToCart: (productId: string, quantity?: number) => void
  setQuantity: (productId: string, quantity: number) => void
  removeFromCart: (productId: string) => void
  clearCart: (options?: { silent?: boolean }) => void
  toggleWishlist: (productId: string) => void
  removeFromWishlist: (productId: string) => void
  moveWishlistToCart: (productId: string) => void
  isWishlisted: (productId: string) => boolean
  pushToast: (kind: ToastKind, title: string, message?: string) => void
  dismissToast: (id: number) => void
}

const StoreContext = createContext<StoreValue | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, readInitialState)
  const [products, setProducts] = useState<Product[]>(staticProducts)
  const toastSeq = useRef(0)
  const wishlistRef = useRef(state.wishlist)
  wishlistRef.current = state.wishlist

  const refreshCatalog = useCallback(async () => {
    try {
      const response = await apiRequest<{ products: ApiProductShape[] }>(
        '/api/products?limit=200',
      )
      if (Array.isArray(response.products) && response.products.length > 0) {
        setProducts(response.products.map(normalizeApiProduct))
      }
    } catch {
      // Static fallback stays active when the Python backend is not running.
    }
  }, [])

  useEffect(() => {
    void refreshCatalog()
  }, [refreshCatalog])

  const productByIdMap = useMemo(
    () => new Map(products.map((product) => [product.id, product])),
    [products],
  )
  const productBySlugMap = useMemo(
    () => new Map(products.map((product) => [product.slug, product])),
    [products],
  )

  const getProductById = useCallback(
    (id: string) => productByIdMap.get(id),
    [productByIdMap],
  )
  const getProduct = useCallback(
    (slug: string) => productBySlugMap.get(slug),
    [productBySlugMap],
  )

  useEffect(() => {
    saveStored('cart', state.cart)
  }, [state.cart])

  useEffect(() => {
    saveStored('wishlist', state.wishlist)
  }, [state.wishlist])

  const pushToast = useCallback((kind: ToastKind, title: string, message?: string) => {
    toastSeq.current += 1
    dispatch({
      type: 'toast/add',
      toast: { id: Date.now() + toastSeq.current, kind, title, message },
    })
  }, [])

  const addToCart = useCallback(
    (productId: string, quantity = 1) => {
      const product = productByIdMap.get(productId)
      if (!product || product.stock === 'out-of-stock' || product.priceStatus === 'unavailable' || product.price <= 0) return
      dispatch({ type: 'cart/add', productId, quantity })
      pushToast('cart', `${product.name} added to cart`, `${product.brand} · quantity ${quantity}`)
    },
    [productByIdMap, pushToast],
  )

  const setQuantity = useCallback((productId: string, quantity: number) => {
    dispatch({ type: 'cart/set', productId, quantity })
  }, [])

  const removeFromCart = useCallback(
    (productId: string) => {
      const product = productByIdMap.get(productId)
      dispatch({ type: 'cart/remove', productId })
      if (product) pushToast('info', `${product.name} removed`, 'It is no longer in your cart.')
    },
    [productByIdMap, pushToast],
  )

  const clearCart = useCallback(
    (options?: { silent?: boolean }) => {
      dispatch({ type: 'cart/clear' })
      if (!options?.silent) {
        pushToast('info', 'Cart cleared', 'Everything has been removed from your cart.')
      }
    },
    [pushToast],
  )

  const toggleWishlist = useCallback(
    (productId: string) => {
      const product = productByIdMap.get(productId)
      if (!product) return
      const saved = wishlistRef.current.includes(productId)
      dispatch({ type: 'wishlist/toggle', productId })
      pushToast(
        'wishlist',
        saved ? `${product.name} removed from wishlist` : `${product.name} saved`,
        saved ? undefined : 'Find it any time under Wishlist.',
      )
    },
    [productByIdMap, pushToast],
  )

  const removeFromWishlist = useCallback(
    (productId: string) => {
      const product = productByIdMap.get(productId)
      dispatch({ type: 'wishlist/remove', productId })
      if (product) pushToast('wishlist', `${product.name} removed`, 'Removed from your wishlist.')
    },
    [productByIdMap, pushToast],
  )

  const moveWishlistToCart = useCallback(
    (productId: string) => {
      const product = productByIdMap.get(productId)
      if (!product || product.stock === 'out-of-stock' || product.priceStatus === 'unavailable' || product.price <= 0) return
      dispatch({ type: 'cart/add', productId, quantity: 1 })
      dispatch({ type: 'wishlist/remove', productId })
      pushToast('cart', `${product.name} moved to cart`, 'Added to your cart and removed from wishlist.')
    },
    [productByIdMap, pushToast],
  )

  const wishlistSet = useMemo(() => new Set(state.wishlist), [state.wishlist])

  const isWishlisted = useCallback(
    (productId: string) => wishlistSet.has(productId),
    [wishlistSet],
  )

  const dismissToast = useCallback((id: number) => {
    dispatch({ type: 'toast/dismiss', id })
  }, [])

  const cartCount = useMemo(
    () => state.cart.reduce((total, line) => total + line.quantity, 0),
    [state.cart],
  )

  const subtotal = useMemo(
    () =>
      state.cart.reduce((total, line) => {
        const product = productByIdMap.get(line.productId)
        return product ? total + product.price * line.quantity : total
      }, 0),
    [productByIdMap, state.cart],
  )

  const value = useMemo<StoreValue>(
    () => ({
      products,
      getProduct,
      getProductById,
      refreshCatalog,
      cart: state.cart,
      wishlist: state.wishlist,
      toasts: state.toasts,
      cartCount,
      subtotal,
      addToCart,
      setQuantity,
      removeFromCart,
      clearCart,
      toggleWishlist,
      removeFromWishlist,
      moveWishlistToCart,
      isWishlisted,
      pushToast,
      dismissToast,
    }),
    [
      products,
      getProduct,
      getProductById,
      refreshCatalog,
      state.cart,
      state.wishlist,
      state.toasts,
      cartCount,
      subtotal,
      addToCart,
      setQuantity,
      removeFromCart,
      clearCart,
      toggleWishlist,
      removeFromWishlist,
      moveWishlistToCart,
      isWishlisted,
      pushToast,
      dismissToast,
    ],
  )

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function useStore(): StoreValue {
  const context = useContext(StoreContext)
  if (!context) throw new Error('useStore must be used inside StoreProvider')
  return context
}
