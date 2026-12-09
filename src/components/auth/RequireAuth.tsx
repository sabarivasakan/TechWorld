import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { LoaderCircle } from 'lucide-react'
import { useAuth } from '../../store/AuthProvider'

/**
 * Wrap a page that needs a login:
 *
 *   <RequireAuth><Checkout /></RequireAuth>
 *
 * Guests are sent to /login and brought back to the page they wanted after
 * signing in.
 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth()
  const location = useLocation()

  if (isLoading) {
    return (
      <div className="page">
        <div className="wrap page-loader" aria-live="polite">
          <LoaderCircle className="spin" size={24} aria-hidden="true" />
          <p>Checking your account…</p>
        </div>
      </div>
    )
  }

  if (!user) {
    const next = `${location.pathname}${location.search}`
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />
  }

  return <>{children}</>
}
