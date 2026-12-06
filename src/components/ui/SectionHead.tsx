import type { ReactNode } from 'react'

export function SectionHead({
  eyebrow,
  title,
  aside,
  action,
  id,
}: {
  eyebrow?: string
  title: ReactNode
  aside?: ReactNode
  action?: ReactNode
  id?: string
}) {
  return (
    <div className="section-head">
      <div>
        {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
        <h2 id={id}>{title}</h2>
        {action ? <div style={{ marginTop: 18 }}>{action}</div> : null}
      </div>
      {aside ? <div className="section-head__aside">{aside}</div> : null}
    </div>
  )
}
