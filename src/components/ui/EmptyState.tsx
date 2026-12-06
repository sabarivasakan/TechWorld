import type { ReactNode } from 'react'
import { PackageOpen } from 'lucide-react'

export function EmptyState({
  title,
  children,
  icon,
  actions,
}: {
  title: string
  children?: ReactNode
  icon?: ReactNode
  actions?: ReactNode
}) {
  return (
    <div className="empty">
      {icon ?? <PackageOpen size={30} strokeWidth={1.4} aria-hidden="true" />}
      <h2>{title}</h2>
      {children ? <p>{children}</p> : null}
      {actions ? <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>{actions}</div> : null}
    </div>
  )
}
