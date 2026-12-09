/**
 * A short random id for the current browser tab session.
 *
 * Comments store this id so the admin console can tell two visits apart even
 * when they use the same account. It lives in `sessionStorage`, so closing
 * the tab starts a new id.
 */

const KEY = 'techworld:browser-session'

function createId(): string {
  const random =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2) + Date.now().toString(36)

  return `sess-${random.replace(/-/g, '').slice(0, 16)}`
}

export function getBrowserSessionId(): string {
  if (typeof window === 'undefined') return createId()

  try {
    const existing = window.sessionStorage.getItem(KEY)
    if (existing) return existing

    const id = createId()
    window.sessionStorage.setItem(KEY, id)
    return id
  } catch {
    // Private mode can block sessionStorage; a temporary id still works.
    return createId()
  }
}
