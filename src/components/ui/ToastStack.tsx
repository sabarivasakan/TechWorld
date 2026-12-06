import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Heart, Info, ShoppingBag, X } from 'lucide-react'
import type { Toast } from '../../types'
import { useStore } from '../../store/StoreProvider'

const icons = {
  cart: ShoppingBag,
  wishlist: Heart,
  info: Info,
}

function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: (id: number) => void }) {
  const timer = useRef<number | undefined>(undefined)
  const [hovered, setHovered] = useState(false)
  const Icon = icons[toast.kind]

  useEffect(() => {
    if (hovered) return
    timer.current = window.setTimeout(() => onDismiss(toast.id), 4200)
    return () => window.clearTimeout(timer.current)
  }, [hovered, onDismiss, toast.id])

  return (
    <div
      className="toast"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <Icon size={18} strokeWidth={1.6} aria-hidden="true" style={{ marginTop: 2, flexShrink: 0 }} />
      <div className="toast__body">
        <p className="toast__title">{toast.title}</p>
        {toast.message ? <p className="toast__msg">{toast.message}</p> : null}
        {toast.kind === 'cart' ? (
          <Link to="/cart" style={{ display: 'inline-block', marginTop: 6 }}>
            View cart
          </Link>
        ) : null}
        {toast.kind === 'wishlist' ? (
          <Link to="/wishlist" style={{ display: 'inline-block', marginTop: 6 }}>
            View wishlist
          </Link>
        ) : null}
      </div>
      <button
        type="button"
        className="toast__close"
        onClick={() => onDismiss(toast.id)}
        aria-label="Dismiss notification"
      >
        <X size={15} aria-hidden="true" />
      </button>
    </div>
  )
}

export function ToastStack() {
  const { toasts, dismissToast } = useStore()
  return (
    <div className="toast-stack" aria-live="polite" aria-atomic="false">
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} onDismiss={dismissToast} />
      ))}
    </div>
  )
}
