import type { Order, OrderStatus } from '../types'

export const ORDER_STAGES: Array<{
  key: OrderStatus
  label: string
  dateKey: 'accepted_at' | 'shipped_at' | 'out_for_delivery_at' | 'delivered_at'
}> = [
  { key: 'accepted', label: 'Accepted', dateKey: 'accepted_at' },
  { key: 'shipped', label: 'Shipped', dateKey: 'shipped_at' },
  { key: 'out-for-delivery', label: 'Out for delivery', dateKey: 'out_for_delivery_at' },
  { key: 'delivered', label: 'Delivered', dateKey: 'delivered_at' },
]

export function normalizeOrderStatus(status: string): OrderStatus {
  if (status === 'placed' || status === 'accepted') return 'accepted'
  if (status === 'shipped') return 'shipped'
  if (status === 'out-for-delivery') return 'out-for-delivery'
  if (status === 'delivered') return 'delivered'
  return 'accepted'
}

export function getOrderStatusLabel(status: string): string {
  const normalized = normalizeOrderStatus(status)
  return ORDER_STAGES.find((stage) => stage.key === normalized)?.label ?? 'Accepted'
}

export function getOrderStageIndex(status: string): number {
  const normalized = normalizeOrderStatus(status)
  const index = ORDER_STAGES.findIndex((stage) => stage.key === normalized)
  return index >= 0 ? index : 0
}

export function getStageDate(order: Order, dateKey: (typeof ORDER_STAGES)[number]['dateKey']): string | null {
  if (dateKey === 'accepted_at') return order.accepted_at ?? order.created_at
  return order[dateKey] ?? null
}
