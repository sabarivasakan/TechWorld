import { useId, useRef } from 'react'
import { AlertTriangle, LoaderCircle, ShieldAlert, X } from 'lucide-react'
import { useFocusTrap } from '../../hooks/useFocusTrap'

export type ConfirmDialogTone = 'danger' | 'warn' | 'primary'

type AdminConfirmDialogProps = {
  open: boolean
  title: string
  description: string
  consequence?: string
  confirmLabel: string
  cancelLabel?: string
  tone?: ConfirmDialogTone
  busy?: boolean
  onConfirm: () => void
  onCancel: () => void
}

/**
 * Accessible confirmation dialog for destructive or high-impact admin actions.
 * Replaces native browser `window.confirm` prompts with clear consequences.
 */
export function AdminConfirmDialog({
  open,
  title,
  description,
  consequence,
  confirmLabel,
  cancelLabel = 'Cancel',
  tone = 'danger',
  busy = false,
  onConfirm,
  onCancel,
}: AdminConfirmDialogProps) {
  const panelRef = useRef<HTMLDivElement>(null)
  const cancelBtnRef = useRef<HTMLButtonElement>(null)
  const titleId = useId()
  const descId = useId()

  useFocusTrap(panelRef, open, busy ? undefined : onCancel, cancelBtnRef)

  if (!open) return null

  const Icon = tone === 'danger' ? ShieldAlert : AlertTriangle
  const btnToneClass =
    tone === 'danger'
      ? 'admin-btn--danger-solid'
      : tone === 'warn'
        ? 'admin-btn--warn-solid'
        : 'admin-btn--primary'

  return (
    <div
      className="admin-modal"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descId}
    >
      <button
        type="button"
        className="admin-modal__backdrop"
        aria-label="Close confirmation dialog"
        onClick={() => {
          if (!busy) onCancel()
        }}
      />

      <div ref={panelRef} className="admin-modal__panel" tabIndex={-1}>
        <div className="admin-modal__head">
          <span className={`admin-modal__icon admin-modal__icon--${tone}`} aria-hidden="true">
            <Icon size={20} />
          </span>
          <div className="admin-modal__titles">
            <h2 id={titleId}>{title}</h2>
            <p id={descId}>{description}</p>
          </div>
          <button
            type="button"
            className="admin-icon-btn"
            onClick={onCancel}
            disabled={busy}
            aria-label="Close confirmation dialog"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        {consequence ? (
          <div className={`admin-modal__note admin-modal__note--${tone}`}>
            {consequence}
          </div>
        ) : null}

        <div className="admin-modal__actions">
          <button
            ref={cancelBtnRef}
            type="button"
            className="admin-btn admin-btn--ghost"
            onClick={onCancel}
            disabled={busy}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`admin-btn ${btnToneClass}`}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? <LoaderCircle className="spin" size={15} aria-hidden="true" /> : null}
            {busy ? 'Processing…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
