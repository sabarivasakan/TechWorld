import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { MessageCircle, Sparkles, X } from 'lucide-react'
import { useFocusTrap } from '../../hooks/useFocusTrap'

export function Chatbot() {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const panelRef = useRef<HTMLDivElement | null>(null)

  useFocusTrap(panelRef, open, () => setOpen(false))

  return (
    <div className="chatbot">
      {open ? (
        <div
          ref={panelRef}
          className="chatbot__panel"
          role="dialog"
          aria-modal="true"
          aria-labelledby="chatbot-title"
          aria-describedby="chatbot-desc"
        >
          <button
            type="button"
            className="chatbot__close"
            onClick={() => setOpen(false)}
            aria-label="Close TechWorld assistant notification"
          >
            <X size={17} aria-hidden="true" />
          </button>
          <p className="eyebrow" style={{ marginBottom: 4 }}>
            <Sparkles size={12} aria-hidden="true" style={{ display: 'inline', marginRight: 4 }} />
            TechWorld Assistant
          </p>
          <h2 id="chatbot-title">TechWorld assistant</h2>
          <p id="chatbot-desc">
            Coming soon. Chat support is not connected in this storefront preview.
          </p>
          <div style={{ marginTop: 16, display: 'grid', gap: 8 }}>
            <Link className="btn btn--primary btn--sm" to="/contact" onClick={() => setOpen(false)}>
              Visit contact form
            </Link>
            <Link className="link-underline" to="/shop" onClick={() => setOpen(false)}>
              Explore our products
            </Link>
          </div>
        </div>
      ) : null}
      <button
        ref={triggerRef}
        type="button"
        className="chatbot__trigger"
        aria-expanded={open}
        aria-label={open ? 'Close TechWorld assistant' : 'Open TechWorld assistant'}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? <X size={21} aria-hidden="true" /> : <MessageCircle size={22} aria-hidden="true" />}
      </button>
    </div>
  )
}
