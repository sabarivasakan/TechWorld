import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Check, Info, ShoppingBag } from 'lucide-react'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { Breadcrumbs } from '../components/ui/Breadcrumbs'
import { Button } from '../components/ui/Button'

type Fields = { name: string; email: string; subject: string; message: string }
type Errors = Partial<Record<keyof Fields, string>>

const initialFields: Fields = {
  name: '',
  email: '',
  subject: '',
  message: '',
}

export function Contact() {
  useDocumentTitle('Contact')
  const [fields, setFields] = useState<Fields>(initialFields)
  const [errors, setErrors] = useState<Errors>({})
  const [sent, setSent] = useState(false)

  function update<K extends keyof Fields>(key: K, value: Fields[K]) {
    setFields((current) => ({ ...current, [key]: value }))
    setErrors((current) => ({ ...current, [key]: undefined }))
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next: Errors = {}
    if (!fields.name.trim()) next.name = 'Please enter your name.'
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(fields.email.trim())) {
      next.email = 'Enter a valid email address (for example name@example.com).'
    }
    if (fields.subject.trim().length < 3) {
      next.subject = 'Please add a short subject (at least 3 characters).'
    }
    if (fields.message.trim().length < 10) {
      next.message = 'Please enter a message with at least 10 characters.'
    }
    setErrors(next)
    if (Object.keys(next).length) {
      const firstKey = Object.keys(next)[0]
      document.getElementById(`contact-${firstKey}`)?.focus()
      return
    }
    setSent(true)
  }

  return (
    <div className="page">
      <div className="wrap">
        <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'Contact' }]} />
        <div className="page-head">
          <div>
            <p className="eyebrow">Contact Us</p>
            <h1>Get in touch with TechWorld.</h1>
          </div>
          <p className="lede">
            Use the enquiry form below to test frontend validation and submission feedback. This
            storefront is a client-side demonstration and does not dispatch real emails.
          </p>
        </div>

        <div className="contact-layout">
          <div>
            {sent ? (
              <div aria-live="polite">
                <div className="form-success" style={{ padding: '20px 22px' }}>
                  <Check size={20} aria-hidden="true" />
                  <div>
                    <p style={{ fontWeight: 600, color: 'inherit' }}>
                      Demonstration message validated.
                    </p>
                    <p style={{ color: 'inherit', fontSize: '0.9rem', marginTop: 4 }}>
                      Thank you, {fields.name.trim()}. Your enquiry regarding &ldquo;
                      {fields.subject.trim()}&rdquo; was validated locally for{' '}
                      {fields.email.trim()}.
                    </p>
                  </div>
                </div>
                <p className="form-note">
                  Frontend demonstration notice: no backend email service is connected and no data
                  leaves your browser.
                </p>
                <div style={{ marginTop: 22, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <Button
                    variant="quiet"
                    onClick={() => {
                      setFields(initialFields)
                      setSent(false)
                    }}
                  >
                    Send another enquiry
                  </Button>
                  <Button to="/shop">
                    Explore our products
                    <ArrowRight size={16} aria-hidden="true" />
                  </Button>
                </div>
              </div>
            ) : (
              <form className="contact-form" onSubmit={onSubmit} noValidate>
                <div className="contact-form__row">
                  <div className="field">
                    <label htmlFor="contact-name">Name</label>
                    <input
                      id="contact-name"
                      name="name"
                      autoComplete="name"
                      placeholder="Your full name…"
                      value={fields.name}
                      onChange={(event) => update('name', event.target.value)}
                      aria-invalid={errors.name ? 'true' : undefined}
                      aria-describedby={errors.name ? 'contact-name-error' : undefined}
                    />
                    {errors.name ? (
                      <p className="field__error" id="contact-name-error" role="alert">
                        {errors.name}
                      </p>
                    ) : null}
                  </div>
                  <div className="field">
                    <label htmlFor="contact-email">Email</label>
                    <input
                      id="contact-email"
                      name="email"
                      type="email"
                      inputMode="email"
                      spellCheck={false}
                      autoComplete="email"
                      placeholder="you@example.com…"
                      value={fields.email}
                      onChange={(event) => update('email', event.target.value)}
                      aria-invalid={errors.email ? 'true' : undefined}
                      aria-describedby={errors.email ? 'contact-email-error' : undefined}
                    />
                    {errors.email ? (
                      <p className="field__error" id="contact-email-error" role="alert">
                        {errors.email}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="field">
                  <label htmlFor="contact-subject">Subject</label>
                  <input
                    id="contact-subject"
                    name="subject"
                    type="text"
                    autoComplete="off"
                    placeholder="Product compatibility, setup advice, or feedback…"
                    value={fields.subject}
                    onChange={(event) => update('subject', event.target.value)}
                    aria-invalid={errors.subject ? 'true' : undefined}
                    aria-describedby={errors.subject ? 'contact-subject-error' : undefined}
                  />
                  {errors.subject ? (
                    <p className="field__error" id="contact-subject-error" role="alert">
                      {errors.subject}
                    </p>
                  ) : null}
                </div>

                <div className="field">
                  <label htmlFor="contact-message">Message</label>
                  <textarea
                    id="contact-message"
                    name="message"
                    value={fields.message}
                    onChange={(event) => update('message', event.target.value)}
                    aria-invalid={errors.message ? 'true' : undefined}
                    aria-describedby={errors.message ? 'contact-message-error' : 'contact-message-hint'}
                    placeholder="Tell us which laptop, monitor or setup question you have…"
                  />
                  {errors.message ? (
                    <p className="field__error" id="contact-message-error" role="alert">
                      {errors.message}
                    </p>
                  ) : (
                    <p className="field__hint" id="contact-message-hint">
                      Frontend demonstration form — validates locally in the browser without sending
                      external messages.
                    </p>
                  )}
                </div>

                <div>
                  <Button type="submit">Send message</Button>
                </div>
              </form>
            )}
          </div>

          <aside className="contact-aside">
            <div>
              <h2>Frontend Demonstration</h2>
              <p style={{ display: 'flex', gap: 8 }}>
                <Info size={16} aria-hidden="true" style={{ flexShrink: 0, marginTop: 3 }} />
                <span>
                  This TechWorld website runs strictly on frontend state. Contact submissions validate
                  your inputs locally and never transmit personal information.
                </span>
              </p>
            </div>
            <div>
              <h2>Browse Hardware</h2>
              <p>
                Compare laptops, gaming machines, displays and accessories directly in our filtered
                catalogue.
              </p>
              <p style={{ marginTop: 8 }}>
                <Link to="/shop">Open product catalogue</Link>
              </p>
            </div>
            <div>
              <h2>Saved Items &amp; Cart</h2>
              <p style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <ShoppingBag size={14} aria-hidden="true" /> Saved in this browser.
              </p>
              <p style={{ marginTop: 8 }}>
                <Link to="/wishlist">View wishlist</Link> · <Link to="/cart">View cart</Link>
              </p>
            </div>
          </aside>
        </div>
      </div>
    </div>
  )
}
