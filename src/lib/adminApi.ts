/**
 * Admin console API helpers.
 *
 * CLOUD API PLACEHOLDER
 * ---------------------
 * The admin console is meant to be driven by a cloud API. Point it at your
 * provider by setting VITE_ADMIN_API_URL in the project root `.env`:
 *
 *     VITE_ADMIN_API_URL=https://api.your-cloud.example
 *
 * When the variable is empty (the default) the console talks to the local
 * FastAPI backend, which contains placeholder implementations of every
 * endpoint. Swap the backend login check in `backend/app/routers/admin.py`
 * for a real cloud identity call when you are ready.
 */

import { API_BASE_URL, apiRequest, resolveApiBaseUrl, type ApiError } from './api'
import type {
  AdminComment,
  AdminOverview,
  AdminProduct,
  AdminProfile,
  AdminSession,
  AdminUser,
  AssistantResponse,
  ChatHistoryPayload,
  Comment,
  Order,
  OrderStatus,
  RikoActionResult,
  SuggestionsResponse,
} from '../types'

export const ADMIN_API_URL = resolveApiBaseUrl(
  import.meta.env.VITE_ADMIN_API_URL,
  '',
  'VITE_ADMIN_API_URL',
)

type AdminRequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'
  body?: unknown
  token: string
  signal?: AbortSignal
}

export function adminRequest<T>(
  path: string,
  options: AdminRequestOptions,
): Promise<T> {
  return apiRequest<T>(path, {
    ...options,
    baseUrl: ADMIN_API_URL || undefined,
  })
}

export function adminLogin(
  username: string,
  password: string,
): Promise<AdminSession> {
  return apiRequest<AdminSession>('/api/admin/login', {
    method: 'POST',
    body: { username, password },
    baseUrl: ADMIN_API_URL || undefined,
  })
}

export function fetchAdminProfile(token: string): Promise<AdminProfile> {
  return adminRequest<AdminProfile>('/api/admin/me', { token })
}

export function fetchOverview(token: string): Promise<AdminOverview> {
  return adminRequest<AdminOverview>('/api/admin/overview', { token })
}

export function fetchAdminProducts(token: string): Promise<AdminProduct[]> {
  return adminRequest<AdminProduct[]>('/api/admin/products', { token })
}

export function createAdminProduct(
  token: string,
  payload: {
    name: string
    brand: string
    category: string
    price: number
    stock?: string
    stock_qty?: number
    summary: string
    description: string
    image_url?: string | null
    featured?: boolean
  },
): Promise<AdminProduct> {
  return adminRequest<AdminProduct>('/api/admin/products', {
    token,
    method: 'POST',
    body: payload,
  })
}

export function updateAdminProduct(
  token: string,
  productId: string,
  payload: Partial<{
    name: string
    brand: string
    category: string
    price: number
    stock: string
    stock_qty: number
    summary: string
    description: string
    image_url: string
    featured: boolean
    archived: boolean
  }>,
): Promise<AdminProduct> {
  return adminRequest<AdminProduct>(`/api/admin/products/${productId}`, {
    token,
    method: 'PATCH',
    body: payload,
  })
}

export async function uploadAdminImage(token: string, file: File): Promise<string> {
  const dataBase64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result)
      else reject(new Error('Could not read selected file.'))
    }
    reader.onerror = () => reject(new Error('Could not read selected file.'))
    reader.readAsDataURL(file)
  })

  const response = await adminRequest<{ image_url: string }>('/api/admin/upload-image', {
    token,
    method: 'POST',
    body: {
      filename: file.name,
      data_base64: dataBase64,
    },
  })
  return response.image_url
}

export function archiveAdminProduct(
  token: string,
  productId: string,
): Promise<{ message: string }> {
  return adminRequest(`/api/admin/products/${productId}`, {
    token,
    method: 'DELETE',
  })
}

export function fetchAdminUsers(token: string): Promise<AdminUser[]> {
  return adminRequest<AdminUser[]>('/api/admin/users', { token })
}

export function setUserBanned(
  token: string,
  userId: number,
  banned: boolean,
): Promise<{ message: string }> {
  return adminRequest(`/api/admin/users/${userId}/${banned ? 'ban' : 'unban'}`, {
    token,
    method: 'POST',
  })
}

export function deleteAdminUser(
  token: string,
  userId: number,
): Promise<{ message: string }> {
  return adminRequest(`/api/admin/users/${userId}`, { token, method: 'DELETE' })
}

export function fetchAdminOrders(token: string): Promise<Order[]> {
  return adminRequest<Order[]>('/api/admin/orders', { token })
}

export function updateAdminOrder(
  token: string,
  orderId: number,
  payload: {
    status?: OrderStatus
    estimated_arrival?: string | null
    clear_estimated_arrival?: boolean
  },
): Promise<Order> {
  return adminRequest<Order>(`/api/admin/orders/${orderId}`, {
    token,
    method: 'PATCH',
    body: payload,
  })
}

export function fetchAdminComments(token: string): Promise<AdminComment[]> {
  return adminRequest<AdminComment[]>('/api/admin/comments', { token })
}

export function deleteAdminComment(
  token: string,
  commentId: number,
): Promise<{ message: string }> {
  return adminRequest(`/api/admin/comments/${commentId}`, {
    token,
    method: 'DELETE',
  })
}

export function fetchSuggestions(token: string): Promise<SuggestionsResponse> {
  return adminRequest<SuggestionsResponse>('/api/admin/suggestions', { token })
}

export function askAssistant(
  token: string,
  message: string,
  history: ChatHistoryPayload[] = [],
): Promise<AssistantResponse> {
  return adminRequest<AssistantResponse>('/api/admin/assistant', {
    token,
    method: 'POST',
    body: { message, history },
  })
}

export async function streamAssistant(
  token: string,
  message: string,
  history: ChatHistoryPayload[] = [],
  handlers: {
    onStatus?: (label: string) => void
    onDelta?: (chunk: string) => void
    onDone?: (response: AssistantResponse) => void
    signal?: AbortSignal
  } = {},
): Promise<AssistantResponse> {
  const baseUrl = ADMIN_API_URL || API_BASE_URL
  const response = await fetch(`${baseUrl}/api/admin/assistant/stream`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ message, history }),
    signal: handlers.signal,
  })

  if (!response.ok) {
    let detail = `Request failed (${response.status}).`
    try {
      const payload = (await response.json()) as { detail?: string }
      if (payload?.detail) detail = payload.detail
    } catch {
      // Ignore non-JSON error payloads
    }
    throw new Error(detail)
  }

  if (!response.body) {
    return askAssistant(token, message, history)
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let finalResponse: AssistantResponse | null = null

  function dispatchBlock(rawBlock: string) {
    const normalized = rawBlock.replace(/\r\n/g, '\n')
    const lines = normalized.split('\n')
    let eventName = 'message'
    const dataLines: string[] = []
    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim()
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim())
      }
    }
    if (!dataLines.length) return
    const payloadStr = dataLines.join('\n')
    const data = JSON.parse(payloadStr) as Record<string, unknown>
    if (eventName === 'status' && typeof data.label === 'string') {
      handlers.onStatus?.(data.label)
    } else if (eventName === 'delta' && typeof data.text === 'string') {
      handlers.onDelta?.(data.text)
    } else if (eventName === 'done') {
      finalResponse = data as unknown as AssistantResponse
      handlers.onDone?.(finalResponse)
    } else if (eventName === 'error') {
      throw new Error(
        typeof data.detail === 'string'
          ? data.detail
          : 'Riko could not complete the response stream.',
      )
    }
  }

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const normalizedBuf = buffer.replace(/\r\n/g, '\n')
    const parts = normalizedBuf.split('\n\n')
    buffer = parts.pop() || ''
    for (const part of parts) {
      if (part.trim()) dispatchBlock(part)
    }
  }

  buffer += decoder.decode()
  if (buffer.trim()) {
    try {
      dispatchBlock(buffer)
    } catch (trailingErr) {
      if (!finalResponse) throw trailingErr
    }
  }

  if (!finalResponse) {
    throw new Error('Riko response ended before completion.')
  }
  return finalResponse
}

export function confirmAssistantAction(
  token: string,
  actionId: string,
  decision: 'confirm' | 'cancel',
): Promise<RikoActionResult> {
  return adminRequest<RikoActionResult>('/api/admin/assistant/confirm', {
    token,
    method: 'POST',
    body: { action_id: actionId, decision },
  })
}

export function transcribeAdminAudio(
  token: string,
  mimeType: string,
  dataBase64: string,
): Promise<{ text: string; model?: string }> {
  return adminRequest<{ text: string; model?: string }>('/api/admin/transcribe-audio', {
    token,
    method: 'POST',
    body: { mime_type: mimeType, data_base64: dataBase64 },
  })
}

// ---------------------------------------------------------------------------
// Storefront comment helpers (regular customer API)
// ---------------------------------------------------------------------------

export function fetchComments(slug: string): Promise<Comment[]> {
  return apiRequest<Comment[]>(`/api/products/${slug}/comments`)
}

export function postComment(
  token: string,
  slug: string,
  body: string,
  sessionId: string,
): Promise<Comment> {
  return apiRequest<Comment>(`/api/products/${slug}/comments`, {
    method: 'POST',
    token,
    body: { body, session_id: sessionId },
  })
}

export function deleteOwnComment(
  token: string,
  commentId: number,
): Promise<{ message: string }> {
  return apiRequest(`/api/comments/${commentId}`, {
    method: 'DELETE',
    token,
  })
}

export type { ApiError }
