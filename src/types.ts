export type CategoryId =
  | 'laptops'
  | 'gaming-laptops'
  | 'desktops'
  | 'monitors'
  | 'keyboards'
  | 'mice'
  | 'headphones'
  | 'storage'
  | 'accessories'
  | 'gadgets'

export type StockState = 'in-stock' | 'low-stock' | 'out-of-stock'

export type OrderStatus = 'accepted' | 'shipped' | 'out-for-delivery' | 'delivered'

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
  stock_qty?: number
  badge?: 'Featured'
  summary: string
  description: string
  specs: Spec[]
  images: ProductImage[]
  featured?: boolean
  releasedAt: string
  priceStatus?: PriceStatus
  verifiedDate?: string
  sourceUrl?: string
  docsUrl?: string
  imageSource?: string
  insight?: ProductInsight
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

// ---------------------------------------------------------------------------
// Backend account and order types (see backend/app/schemas.py)
// ---------------------------------------------------------------------------

export type AuthUser = {
  id: number
  name: string
  email: string
  is_admin: boolean
  is_banned: boolean
  created_at: string
}

export type AuthSession = {
  token: string
  user: AuthUser
}

export type OrderItem = {
  product_id: string
  product_name: string
  unit_price: number
  quantity: number
  line_total: number
}

export type Order = {
  id: number
  status: string
  subtotal: number
  shipping: number
  total: number
  customer_name: string
  email: string
  phone: string | null
  address: string
  city: string
  postal_code: string
  country: string
  created_at: string
  accepted_at?: string | null
  shipped_at?: string | null
  out_for_delivery_at?: string | null
  delivered_at?: string | null
  estimated_arrival?: string | null
  updated_at?: string | null
  is_demo_tracking?: boolean
  items: OrderItem[]
}

// ---------------------------------------------------------------------------
// Comments
// ---------------------------------------------------------------------------

export type Comment = {
  id: number
  product_id: string
  user_id: number
  user_name: string
  session_id: string
  body: string
  created_at: string
}

// ---------------------------------------------------------------------------
// Admin console
// ---------------------------------------------------------------------------

export type AdminSession = {
  token: string
  session_id: string
  username: string
  expires_at: string
}

export type AdminProfile = {
  session_id: string
  username: string
  expires_at: string
}

export type SalesDay = {
  day: string
  label: string
  orders: number
  revenue: number
}

export type TopProduct = {
  product_id: string
  product_name: string
  units: number
  revenue: number
}

export type AdminOverview = {
  revenue: number
  orders: number
  customers: number
  products: number
  low_stock: number
  comments: number
  week_revenue: number
  week_change_percent: number | null
  sales_by_day: SalesDay[]
  top_products: TopProduct[]
  recent_orders: Order[]
}

export type AdminProduct = Product & {
  stock_qty: number
  archived: boolean
}

export type AdminUser = {
  id: number
  name: string
  email: string
  is_admin: boolean
  is_banned: boolean
  created_at: string
  order_count: number
  spent: number
}

export type AdminComment = {
  id: number
  product_id: string
  product_name: string
  product_slug: string
  user_id: number
  user_name: string
  session_id: string
  body: string
  created_at: string
}

export type SuggestionTone = 'warning' | 'info' | 'success'

export type Suggestion = {
  id: string
  tone: SuggestionTone
  title: string
  detail: string
}

export type SuggestionsResponse = {
  suggestions: Suggestion[]
  generated_at: string
  source: string
  is_placeholder?: boolean
  note: string
}

export type RikoPendingAction = {
  id: string
  action_type: string
  summary: string
  payload: Record<string, unknown>
  expires_at: string
}

export type RikoActionResult = {
  executed: boolean
  succeeded: boolean
  cancelled?: boolean
  action_type?: string
  summary?: string
  reply: string
}

export type AssistantResponse = {
  reply: string
  source: string
  mode?: string
  note: string
  pending_action?: RikoPendingAction | null
  action_result?: RikoActionResult | null
}

export type ChatHistoryPayload = {
  role: 'user' | 'assistant'
  content: string
}

export type PriceStatus = 'verified' | 'indicative' | 'unavailable'

export type ProductInsight = {
  whoItSuits: string
  whatStandsOut: string
  tradeoff: string
  sourceNote: string
}

export type CustomerChatRecommendedProduct = {
  id: string
  slug: string
  name: string
  brand: string
  price: number
  price_status?: PriceStatus
  stock: StockState
  image?: string
}

export type CustomerPendingOrderShipping = {
  customer_name: string
  email: string
  phone?: string
  address: string
  city: string
  postal_code: string
  country: string
}

export type CustomerPendingOrder = {
  id: string
  stage: 'review' | 'final_confirm' | 'executed' | 'cancelled' | 'expired'
  product: CustomerChatRecommendedProduct & { stock_qty?: number }
  quantity: number
  total: number
  shipping: CustomerPendingOrderShipping
  shipping_complete: boolean
  summary: string
  expires_at: string
}

export type CustomerChatResponse = {
  reply: string
  session_id: string
  mode: string
  recommended_products?: CustomerChatRecommendedProduct[]
  pending_order?: CustomerPendingOrder | null
  order_created?: Order | null
}

export type CustomerChatOrderConfirmResponse = {
  executed: boolean
  succeeded: boolean
  stage: string
  reply: string
  pending_order?: CustomerPendingOrder | null
  order_created?: Order | null
}

export type CustomerChatContextResponse = {
  page_type: string
  page_label: string
  product: CustomerChatRecommendedProduct | null
  intro: string | null
  suggestions: string[]
}
