import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, ShieldCheck, Sparkles } from 'lucide-react'
import { BrandLogo } from '../../components/ui/BrandLogo'
import { useAdminAuth } from '../../store/AdminAuthProvider'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'

export function AdminLogin() {
  useDocumentTitle('Admin sign in')
  const navigate = useNavigate()
  const { profile, isLoading, login } = useAdminAuth()

  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!isLoading && profile) navigate('/admin', { replace: true })
  }, [isLoading, profile, navigate])

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)

    if (!username.trim() || !password) {
      setError('Enter the admin username and password.')
      return
    }

    setSubmitting(true)

    try {
      await login(username.trim(), password)
      navigate('/admin', { replace: true })
    } catch (loginError) {
      setError(
        loginError instanceof Error
          ? loginError.message
          : 'Could not sign in. Please try again.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="admin-login">
      <div className="admin-login__grid" aria-hidden="true" />
      <div className="admin-login__glow" aria-hidden="true" />

      <main className="admin-login__panel">
        <div className="admin-login__brand">
          <BrandLogo className="admin-login__mark" />
          <span className="admin-login__word" translate="no">
            TECHWORLD
          </span>
          <span className="admin-login__chip">Console</span>
        </div>

        <p className="admin-eyebrow admin-eyebrow--accent">
          <Sparkles size={13} aria-hidden="true" />
          AI-assisted admin
        </p>

        <h1>Run the store from one place.</h1>
        <p className="admin-login__intro">
          Sign in to manage products, customers, and order tracking. Ask Riko about sales,
          stock quantities, financial goals, and customer feedback.
        </p>

        <form className="admin-login__form" onSubmit={onSubmit} noValidate>
          <div className="admin-field">
            <label htmlFor="admin-username">Username</label>
            <input
              id="admin-username"
              name="username"
              autoComplete="username"
              spellCheck={false}
              value={username}
              onChange={(event) => setUsername(event.target.value)}
            />
          </div>

          <div className="admin-field">
            <label htmlFor="admin-password">Password</label>
            <input
              id="admin-password"
              name="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </div>

          {error ? (
            <p className="admin-form-error" role="alert">
              {error}
            </p>
          ) : null}

          <button
            type="submit"
            className="admin-btn admin-btn--primary admin-btn--block"
            disabled={submitting}
          >
            {submitting ? 'Checking credentials…' : 'Enter console'}
            {submitting ? null : <ArrowRight size={16} aria-hidden="true" />}
          </button>
        </form>

        <div className="admin-login__foot">
          <span>
            <ShieldCheck size={14} aria-hidden="true" />
            Separate admin session
          </span>
          <span className="admin-login__hint">Credentials are checked by the API.</span>
        </div>
      </main>
    </div>
  )
}
