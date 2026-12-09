import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  ShieldCheck,
  ShoppingBag,
  UserRound,
} from 'lucide-react'
import { siteImages } from '../data/images'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { useAuth } from '../store/AuthProvider'
import { useStore } from '../store/StoreProvider'
import { Breadcrumbs } from '../components/ui/Breadcrumbs'
import { BrandLogo } from '../components/ui/BrandLogo'
import { Button } from '../components/ui/Button'

type Mode = 'login' | 'register'

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

/**
 * Only allow redirects to paths inside this site.
 * Without this check, someone could send /login?next=https://evil.example
 * and use our sign-in page to bounce users somewhere else.
 */
function safeNextPath(value: string | null): string {
  if (!value) return '/account'
  if (!value.startsWith('/') || value.startsWith('//')) return '/account'
  return value
}

export function Login() {
  useDocumentTitle('Sign in')
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { user, isLoading, login, register } = useAuth()
  const { pushToast } = useStore()

  const nextPath = safeNextPath(searchParams.get('next'))

  const [mode, setMode] = useState<Mode>('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  // Someone who is already signed in does not need to see this page again.
  useEffect(() => {
    if (!isLoading && user) {
      navigate(nextPath, { replace: true })
    }
  }, [isLoading, user, nextPath, navigate])

  function switchMode(nextMode: Mode) {
    setMode(nextMode)
    setFormError(null)
    setPassword('')
    setConfirmPassword('')
    setShowPassword(false)
  }

  function validate(): string | null {
    if (mode === 'register' && name.trim().length < 2) {
      return 'Please enter your full name (at least 2 characters).'
    }
    if (!emailPattern.test(email.trim())) {
      return 'Enter a valid email address, for example name@example.com.'
    }
    if (password.length < 8) {
      return 'Password must be at least 8 characters long.'
    }
    if (mode === 'register' && password !== confirmPassword) {
      return 'The two passwords do not match.'
    }
    return null
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)

    const validationError = validate()
    if (validationError) {
      setFormError(validationError)
      return
    }

    setSubmitting(true)

    try {
      if (mode === 'login') {
        const signedInUser = await login(email.trim(), password)
        pushToast(
          'info',
          `Welcome back, ${signedInUser.name.split(' ')[0]}.`,
          'You are signed in to TechWorld.',
        )
      } else {
        const newUser = await register(name.trim(), email.trim(), password)
        pushToast(
          'info',
          `Welcome to TechWorld, ${newUser.name.split(' ')[0]}.`,
          'Your account is ready.',
        )
      }

      navigate(nextPath, { replace: true })
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not sign in. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="page auth-page">
      <div className="wrap">
        <Breadcrumbs
          items={[
            { label: 'Home', to: '/' },
            { label: mode === 'login' ? 'Sign in' : 'Create account' },
          ]}
        />

        <div className="auth-shell">
          <aside className="auth-media">
            <img src={siteImages.hero.src} alt="" width={1600} height={1067} />
            <div className="auth-media__content">
              <BrandLogo className="auth-media__mark" />
              <p className="eyebrow">TechWorld Account</p>
              <p className="auth-media__statement">
                Your setup, your orders, one secure place.
              </p>
              <ul className="auth-perks">
                <li>
                  <ShieldCheck size={17} aria-hidden="true" />
                  <span>Secure checkout with your details ready to go.</span>
                </li>
                <li>
                  <ShoppingBag size={17} aria-hidden="true" />
                  <span>Every order saved in your account history.</span>
                </li>
                <li>
                  <Check size={17} aria-hidden="true" />
                  <span>Browse freely as a guest — sign in only when you buy.</span>
                </li>
              </ul>
            </div>
          </aside>

          <section className="auth-card" aria-labelledby="auth-title">
            <p className="eyebrow">{mode === 'login' ? 'Welcome back' : 'Join TechWorld'}</p>
            <h1 id="auth-title">
              {mode === 'login' ? 'Sign in to your account.' : 'Create your account.'}
            </h1>
            <p className="auth-card__intro">
              {mode === 'login'
                ? 'Sign in to check out faster and keep your order history together.'
                : 'Create a free account to place orders and keep track of every purchase.'}
            </p>

            <div className="auth-tabs" role="tablist" aria-label="Account access">
              <button
                type="button"
                role="tab"
                id="auth-tab-login"
                aria-selected={mode === 'login'}
                aria-controls="auth-form-panel"
                className="auth-tab"
                onClick={() => switchMode('login')}
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                id="auth-tab-register"
                aria-selected={mode === 'register'}
                aria-controls="auth-form-panel"
                className="auth-tab"
                onClick={() => switchMode('register')}
              >
                Create account
              </button>
            </div>

            <div
              id="auth-form-panel"
              role="tabpanel"
              aria-labelledby={mode === 'login' ? 'auth-tab-login' : 'auth-tab-register'}
            >
              <form className="auth-form" onSubmit={onSubmit} noValidate>
                {mode === 'register' ? (
                  <div className="field">
                    <label htmlFor="auth-name">Full name</label>
                    <input
                      id="auth-name"
                      name="name"
                      autoComplete="name"
                      placeholder="Avery Johnson…"
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                    />
                  </div>
                ) : null}

                <div className="field">
                  <label htmlFor="auth-email">Email</label>
                  <input
                    id="auth-email"
                    name="email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    spellCheck={false}
                    placeholder="you@example.com…"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                </div>

                <div className="field">
                  <label htmlFor="auth-password">Password</label>
                  <div className="field__control">
                    <input
                      id="auth-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      placeholder={mode === 'login' ? 'Your password…' : 'At least 8 characters…'}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                    />
                    <button
                      type="button"
                      className="field__reveal"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      onClick={() => setShowPassword((value) => !value)}
                    >
                      {showPassword ? (
                        <EyeOff size={17} aria-hidden="true" />
                      ) : (
                        <Eye size={17} aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                {mode === 'register' ? (
                  <div className="field">
                    <label htmlFor="auth-confirm-password">Confirm password</label>
                    <input
                      id="auth-confirm-password"
                      name="confirmPassword"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder="Type it again…"
                      value={confirmPassword}
                      onChange={(event) => setConfirmPassword(event.target.value)}
                    />
                  </div>
                ) : null}

                {formError ? (
                  <p className="auth-form__error" role="alert">
                    {formError}
                  </p>
                ) : null}

                <Button type="submit" block disabled={submitting}>
                  {submitting
                    ? mode === 'login'
                      ? 'Signing in…'
                      : 'Creating account…'
                    : mode === 'login'
                      ? 'Sign in'
                      : 'Create account'}
                  {submitting ? null : <ArrowRight size={16} aria-hidden="true" />}
                </Button>

                <p className="auth-switch">
                  {mode === 'login' ? (
                    <>
                      New to TechWorld?{' '}
                      <button type="button" onClick={() => switchMode('register')}>
                        Create an account
                      </button>
                    </>
                  ) : (
                    <>
                      Already have an account?{' '}
                      <button type="button" onClick={() => switchMode('login')}>
                        Sign in
                      </button>
                    </>
                  )}
                </p>
              </form>
            </div>

            <div className="auth-guest">
              <span>
                <UserRound size={15} aria-hidden="true" style={{ display: 'inline', marginRight: 5 }} />
                Just browsing?
              </span>
              <Link to="/shop">Continue as a guest</Link>
            </div>

            <p className="auth-note">
              This is a learning demo. Your name, email and order history are stored in the local
              SQLite database. Passwords are hashed, never saved as plain text.
            </p>
          </section>
        </div>
      </div>
    </div>
  )
}
