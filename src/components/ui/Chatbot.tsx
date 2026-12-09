import { FormEvent, KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Bot, LoaderCircle, MessageCircle, Send, Sparkles, X } from 'lucide-react'
import { useFocusTrap } from '../../hooks/useFocusTrap'
import { apiRequest } from '../../lib/api'
import { formatPrice } from '../../lib/format'
import { getBrowserSessionId } from '../../lib/session'
import { useAuth } from '../../store/AuthProvider'
import { useStore } from '../../store/StoreProvider'
import type {
  CustomerChatContextResponse,
  CustomerChatRecommendedProduct,
  CustomerChatResponse,
} from '../../types'

type ChatMessage = {
  id: string
  role: 'assistant' | 'user'
  text: string
  products?: CustomerChatRecommendedProduct[]
}

const DEFAULT_SUGGESTIONS = ['Laptops under ₹70,000', 'Gaming laptop', 'Explain RAM vs SSD']
const CHAT_API_URL = (
  import.meta.env.VITE_CHAT_API_URL ??
  import.meta.env.VITE_API_URL ??
  'http://127.0.0.1:8000'
).replace(/\/$/, '')

function extractProductSlug(pathname: string): string | null {
  const match = pathname.match(/^\/product\/([^/]+)$/)
  return match ? decodeURIComponent(match[1]) : null
}

export function Chatbot() {
  const location = useLocation()
  const { token, user } = useAuth()
  const { cart } = useStore()

  const productSlug = useMemo(
    () => extractProductSlug(location.pathname),
    [location.pathname],
  )

  const [open, setOpen] = useState(false)
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [pageContext, setPageContext] = useState<CustomerChatContextResponse | null>(null)
  const [modeLabel, setModeLabel] = useState('Local catalogue & AI ready')
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Hello! I’m the TechWorld advisor. Ask me about specs, choosing a setup, customer notes, or your own orders.',
    },
  ])

  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const panelRef = useRef<HTMLDivElement | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const introducedSlugsRef = useRef<Set<string>>(new Set())

  useFocusTrap(panelRef, open, () => setOpen(false), inputRef)

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages, sending])

  useEffect(() => {
    if (!open) return

    let active = true
    const params = new URLSearchParams({ path: location.pathname })
    if (productSlug) params.set('product_slug', productSlug)

    apiRequest<CustomerChatContextResponse>(`/api/user/chat/context?${params.toString()}`, {
      baseUrl: CHAT_API_URL,
    })
      .then((data) => {
        if (!active) return
        setPageContext(data)
        if (
          data.page_type === 'product' &&
          productSlug &&
          data.intro &&
          !introducedSlugsRef.current.has(productSlug)
        ) {
          introducedSlugsRef.current.add(productSlug)
          setMessages((current) => [
            ...current,
            {
              id: crypto.randomUUID(),
              role: 'assistant',
              text: data.intro!,
            },
          ])
        }
      })
      .catch(() => {
        // Keep chat usable even if context preload fails momentarily.
      })

    return () => {
      active = false
    }
  }, [open, location.pathname, productSlug])

  async function sendMessage(value = input) {
    const text = value.trim()
    if (!text || sending) return
    setInput('')
    setError('')
    setSending(true)
    const history = messages.slice(-8).map(({ role, text: content }) => ({ role, content }))
    setMessages((current) => [...current, { id: crypto.randomUUID(), role: 'user', text }])

    try {
      const reply = await apiRequest<CustomerChatResponse>('/api/user/chat', {
        method: 'POST',
        baseUrl: CHAT_API_URL,
        token,
        body: {
          message: text,
          session_id: getBrowserSessionId(),
          history,
          context: {
            path: location.pathname,
            product_slug: productSlug,
            cart_items: cart.map((line) => ({
              product_id: line.productId,
              quantity: line.quantity,
            })),
          },
        },
      })

      setModeLabel(
        reply.mode === 'gemini'
          ? 'Gemini AI connected'
          : reply.mode === 'timeout-fallback'
            ? 'AI timed out · catalogue fallback'
            : reply.mode === 'unavailable-fallback'
              ? 'AI unavailable · catalogue fallback'
              : 'Local catalogue mode',
      )

      setMessages((current) => [
        ...current,
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          text: reply.reply,
          products: reply.recommended_products,
        },
      ])
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : 'Could not send that message. Please try again.',
      )
    } finally {
      setSending(false)
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void sendMessage()
  }

  function onInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') setOpen(false)
  }

  const activeSuggestions = pageContext?.suggestions?.length
    ? pageContext.suggestions
    : DEFAULT_SUGGESTIONS

  return (
    <div className="chatbot">
      {open ? (
        <section
          ref={panelRef}
          className="chatbot__panel"
          role="dialog"
          aria-modal="true"
          aria-labelledby="chatbot-title"
          aria-describedby="chatbot-desc"
          tabIndex={-1}
        >
          <header className="chatbot__header">
            <span className="chatbot__avatar">
              <Sparkles size={17} aria-hidden="true" />
            </span>
            <div>
              <h2 id="chatbot-title">TechWorld advisor</h2>
              <p id="chatbot-desc">
                {user ? `Signed in · ${user.name.split(' ')[0]}` : 'Storefront guide'} ·{' '}
                {pageContext?.page_label ?? 'Online'}
              </p>
            </div>
            <button
              type="button"
              className="chatbot__close"
              onClick={() => setOpen(false)}
              aria-label="Close chat"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </header>

          <div
            className="chatbot__messages"
            ref={listRef}
            aria-live="polite"
            aria-relevant="additions text"
          >
            {messages.map((message) => (
              <article
                key={message.id}
                className={`chatbot__message chatbot__message--${message.role}`}
              >
                {message.role === 'assistant' && (
                  <span className="chatbot__message-icon">
                    <Bot size={14} aria-hidden="true" />
                  </span>
                )}
                <div className="chatbot__bubble">
                  <p>{message.text}</p>
                  {message.products && message.products.length > 0 ? (
                    <div className="chatbot__products">
                      {message.products.map((item) => (
                        <Link
                          key={item.id}
                          to={`/product/${item.slug}`}
                          className="chatbot__product"
                          onClick={() => setOpen(false)}
                        >
                          <span className="chatbot__product-copy">
                            <strong>{item.name}</strong>
                            <small>
                              {item.brand} · {item.stock}
                            </small>
                          </span>
                          <span className="chatbot__product-price">
                            {formatPrice(item.price)}
                          </span>
                        </Link>
                      ))}
                    </div>
                  ) : null}
                </div>
              </article>
            ))}
            {sending ? (
              <div className="chatbot__typing">
                <LoaderCircle size={15} className="chatbot__spinner" aria-hidden="true" />{' '}
                Checking verified store data…
              </div>
            ) : null}
          </div>

          {messages.length <= 2 ? (
            <div className="chatbot__suggestions" aria-label="Suggested questions">
              {activeSuggestions.map((suggestion) => (
                <button
                  type="button"
                  key={suggestion}
                  onClick={() => void sendMessage(suggestion)}
                  disabled={sending}
                >
                  {suggestion}
                </button>
              ))}
            </div>
          ) : null}

          {error ? (
            <p className="chatbot__error" role="alert">
              {error}
            </p>
          ) : null}

          <form className="chatbot__form" onSubmit={submit}>
            <input
              ref={inputRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={onInputKeyDown}
              placeholder={
                productSlug
                  ? 'Ask about this product or specs…'
                  : 'Ask about products, specs, or your orders…'
              }
              aria-label="Message the TechWorld advisor"
              maxLength={800}
            />
            <button
              type="submit"
              aria-label="Send message"
              disabled={!input.trim() || sending}
            >
              {sending ? (
                <LoaderCircle size={17} className="chatbot__spinner" aria-hidden="true" />
              ) : (
                <Send size={17} aria-hidden="true" />
              )}
            </button>
          </form>
          <footer className="chatbot__footnote">
            {modeLabel} · Chat stays in this browser session.
          </footer>
        </section>
      ) : null}
      <button
        ref={triggerRef}
        type="button"
        className="chatbot__trigger"
        aria-expanded={open}
        aria-label={open ? 'Close TechWorld advisor' : 'Open TechWorld advisor'}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? (
          <X size={21} aria-hidden="true" />
        ) : (
          <MessageCircle size={22} aria-hidden="true" />
        )}
      </button>
    </div>
  )
}
