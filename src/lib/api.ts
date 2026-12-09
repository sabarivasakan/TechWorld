/**
 * A tiny wrapper around fetch() for the Python backend.
 *
 * Every API call in the frontend goes through `apiRequest` so that:
 *   - the backend URL lives in one place;
 *   - the session token is added automatically;
 *   - backend error messages become normal JavaScript Error objects.
 */

const API_BASE_URL = (import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:8000').replace(
  /\/$/,
  '',
)

export class ApiError extends Error {
  status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

type ApiRequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  token?: string | null
  signal?: AbortSignal
  /** Override the API host. The admin console can point at a cloud API. */
  baseUrl?: string
}

function readErrorMessage(data: unknown): string {
  if (typeof data === 'string' && data.trim()) return data

  if (data && typeof data === 'object' && 'detail' in data) {
    const detail = (data as { detail?: unknown }).detail

    if (typeof detail === 'string') return detail

    // FastAPI validation errors look like:
    // { detail: [{ msg: "Value error, Password must be at least 8 characters", ... }] }
    if (Array.isArray(detail) && detail.length > 0) {
      const first = detail[0]
      if (first && typeof first === 'object' && 'msg' in first) {
        return String((first as { msg: unknown }).msg).replace(/^Value error,\s*/i, '')
      }
    }
  }

  return 'Something went wrong. Please try again.'
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const { method = 'GET', body, token, signal, baseUrl } = options
  const host = (baseUrl ?? API_BASE_URL).replace(/\/$/, '')

  const headers: Record<string, string> = {
    Accept: 'application/json',
  }

  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = `Bearer ${token}`

  let response: Response

  try {
    response = await fetch(`${host}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error

    throw new ApiError(
      `Cannot reach the TechWorld server at ${host}. Make sure the Python backend is running.`,
      0,
    )
  }

  const text = await response.text()
  let data: unknown = null

  if (text) {
    try {
      data = JSON.parse(text)
    } catch {
      data = text
    }
  }

  if (!response.ok) {
    throw new ApiError(readErrorMessage(data), response.status)
  }

  return data as T
}
