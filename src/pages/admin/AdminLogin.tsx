import { useEffect, useId, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowRight,
  Eye,
  EyeOff,
  LoaderCircle,
  Lock,
  ShieldCheck,
} from 'lucide-react'
import { BrandLogo } from '../../components/ui/BrandLogo'
import { RikoLogo } from '../../components/admin/RikoLogo'
import { useAdminAuth } from '../../store/AdminAuthProvider'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'

export function AdminLogin() {
  useDocumentTitle('Admin sign in')
  const navigate = useNavigate()
  const { profile, isLoading, login } = useAdminAuth()

  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const errorId = useId()

  useEffect(() => {
    if (!isLoading && profile) navigate('/admin', { replace: true })
  }, [isLoading, profile, navigate])

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)

    if (!username.trim() || !password) {
      setError('Enter both your admin username and password to continue.')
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
          : 'Could not verify admin credentials. Please check and try again.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="admin-root admin-login">
      <div className="admin-login__frame">
        <aside className="admin-login__intro-pane">
          <div className="admin-login__brand">
            <BrandLogo className="admin-login__mark" />
            <div>
              <span className="admin-login__word" translate="no">
                TechWorld
              </span>
              <span className="admin-login__chip">Operations Console</span>
            </div>
          </div>

          <div className="admin-login__hero-copy">
            <h1>Store operations, inventory, and Riko workspace.</h1>
            <p>
              Sign in with your administrator account to manage catalogue pricing, stock
              quantities, customer accounts, order tracking, and moderation.
            </p>
          </div>

          <dl className="admin-login__highlights">
            <div>
              <dt>Catalogue & fulfillment</dt>
              <dd>Update INR prices, stock quantities, product imagery, and order stages.</dd>
            </div>
            <div>
              <dt>
                <RikoLogo size={16} />
                Riko admin assistant
              </dt>
              <dd>Private assistant behind admin authentication with confirmation before writes.</dd>
            </div>
          </dl>

          <div className="admin-login__aside-foot">
            <span className="admin-login__shield">
              <ShieldCheck size={15} aria-hidden="true" />
              Separate admin session · Customer accounts cannot access this portal
            </span>
            <Link to="/" className="admin-login__back-link">
              Return to customer storefront
            </Link>
          </div>
        </aside>

        <main className="admin-login__form-pane">
          <div className="admin-login__form-head">
            <span className="admin-login__badge">
              <Lock size={13} aria-hidden="true" />
              Administrator Sign In
            </span>
            <h2>Sign in to console</h2>
            <p>Credentials are verified against the configured admin API.</p>
          </div>

          <form className="admin-login__form" onSubmit={onSubmit} noValidate>
            <div className="admin-field">
              <label htmlFor="admin-username">Username</label>
              <input
                id="admin-username"
                name="username"
                type="text"
                autoComplete="username"
                spellCheck={false}
                placeholder="admin"
                aria-invalid={Boolean(error)}
                aria-describedby={error ? errorId : undefined}
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                disabled={submitting}
              />
            </div>

            <div className="admin-field">
              <label htmlFor="admin-password">Password</label>
              <div className="admin-password-wrap">
                <input
                  id="admin-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter admin password…"
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? errorId : undefined}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  disabled={submitting}
                />
                <button
                  type="button"
                  className="admin-password-toggle"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                >
                  {showPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                </button>
              </div>
            </div>

            {error ? (
              <div id={errorId} className="admin-banner admin-banner--error" role="alert">
                <AlertTriangle size={16} aria-hidden="true" />
                <p className="admin-banner__text">{error}</p>
              </div>
            ) : null}

            <button
              type="submit"
              className="admin-btn admin-btn--primary admin-btn--lg admin-btn--block"
              disabled={submitting}
            >
              {submitting ? (
                <>
                  <LoaderCircle className="spin" size={16} aria-hidden="true" />
                  Checking credentials…
                </>
              ) : (
                <>
                  Enter console
                  <ArrowRight size={16} aria-hidden="true" />
                </>
              )}
            </button>
          </form>

          <p className="admin-login__demo-note">
            Restricted administrator console · Authenticated store operations session.
          </p>
        </main>
      </div>
    </div>
  )
}
