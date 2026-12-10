import type { ComponentType } from 'react'
import { AlertTriangle, CheckCircle2, Info, LoaderCircle, X } from 'lucide-react'

export function AdminFeedback({
  error,
  notice,
  onClearError,
  onClearNotice,
}: {
  error: string | null
  notice: string | null
  onClearError?: () => void
  onClearNotice?: () => void
}) {
  if (!error && !notice) return null

  return (
    <div className="admin-feedback-stack">
      {error ? (
        <div className="admin-banner admin-banner--error" role="alert" aria-live="assertive">
          <AlertTriangle size={16} aria-hidden="true" />
          <p className="admin-banner__text">{error}</p>
          {onClearError ? (
            <button
              type="button"
              className="admin-banner__close"
              onClick={onClearError}
              aria-label="Dismiss error"
            >
              <X size={14} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      ) : null}

      {notice ? (
        <div className="admin-banner admin-banner--success" role="status" aria-live="polite">
          <CheckCircle2 size={16} aria-hidden="true" />
          <p className="admin-banner__text">{notice}</p>
          {onClearNotice ? (
            <button
              type="button"
              className="admin-banner__close"
              onClick={onClearNotice}
              aria-label="Dismiss notice"
            >
              <X size={14} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

export function AdminDemoNotice({
  label = 'Demo dataset',
  text,
}: {
  label?: string
  text: string
}) {
  return (
    <div className="admin-demo-strip">
      <span className="admin-demo-strip__pill">
        <Info size={13} aria-hidden="true" />
        {label}
      </span>
      <span>{text}</span>
    </div>
  )
}

export function AdminLoadingState({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="admin-loading-box" role="status" aria-live="polite">
      <LoaderCircle className="spin" size={20} aria-hidden="true" />
      <span>{label}</span>
    </div>
  )
}

export function AdminEmptyState({
  icon: Icon,
  title,
  detail,
  action,
}: {
  icon: ComponentType<{ size?: number; 'aria-hidden'?: boolean }>
  title: string
  detail: string
  action?: React.ReactNode
}) {
  return (
    <div className="admin-empty-panel">
      <span className="admin-empty-panel__icon" aria-hidden="true">
        <Icon size={22} />
      </span>
      <h3>{title}</h3>
      <p>{detail}</p>
      {action ? <div className="admin-empty-panel__action">{action}</div> : null}
    </div>
  )
}
