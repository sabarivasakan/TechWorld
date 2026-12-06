import { useId, useState, type FormEvent } from 'react'
import { Check, Mail } from 'lucide-react'
import { Button } from './Button'

export function Newsletter({ tone = 'dark' }: { tone?: 'dark' | 'light' }) {
  const id = useId()
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = email.trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) {
      setError('Enter a valid email address, for example name@example.com.')
      return
    }
    setError('')
    setDone(true)
  }

  if (done) {
    return (
      <div aria-live="polite">
        <div className="form-success">
          <Check size={18} strokeWidth={2} aria-hidden="true" />
          <span>Email address checked. Newsletter signup is not connected in this preview.</span>
        </div>
        <p className={`form-note ${tone === 'dark' ? 'form-note--dark' : ''}`}>
          Demonstration preview: no real mailing-list data is transmitted or stored externally.
        </p>
      </div>
    )
  }

  return (
    <div>
      <form className="newsletter" onSubmit={onSubmit} noValidate>
        <div className="field">
          <label htmlFor={`${id}-email`} className="visually-hidden">
            Email address
          </label>
          <div
            className="newsletter__input-wrap"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              border: '1px solid var(--line-on-dark)',
              background: 'transparent',
              padding: '0 14px',
              minHeight: 50,
            }}
          >
            <Mail size={17} strokeWidth={1.5} aria-hidden="true" style={{ flexShrink: 0, color: 'var(--muted-on-dark)' }} />
            <input
              id={`${id}-email`}
              type="email"
              name="email"
              inputMode="email"
              spellCheck={false}
              autoComplete="email"
              placeholder="you@example.com…"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value)
                if (error) setError('')
              }}
              aria-invalid={error ? 'true' : undefined}
              aria-describedby={error ? `${id}-error` : undefined}
              style={{
                flex: 1,
                height: 48,
                border: 0,
                background: 'transparent',
                color: 'var(--paper)',
                minWidth: 0,
              }}
            />
          </div>
          {error ? (
            <p className="field__error" id={`${id}-error`} role="alert" style={{ color: '#ffb4a9' }}>
              {error}
            </p>
          ) : null}
        </div>
        <Button type="submit" variant="accent">
          Subscribe
        </Button>
      </form>
      <p className={`form-note ${tone === 'dark' ? 'form-note--dark' : ''}`}>
        New arrivals, hardware guides and setup releases. Frontend preview only.
      </p>
    </div>
  )
}
