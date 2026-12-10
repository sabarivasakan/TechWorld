import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ArrowUpRight, LoaderCircle, MessageCircle, RotateCcw, Send, X } from 'lucide-react'
import { useFocusTrap } from '../../hooks/useFocusTrap'
import { API_BASE_URL, apiRequest, resolveApiBaseUrl } from '../../lib/api'
import { sanitizeChatText } from '../../lib/chatFormat'
import { assetUrl, formatProductPrice } from '../../lib/format'
import { getBrowserSessionId } from '../../lib/session'
import { useAuth } from '../../store/AuthProvider'
import { useStore } from '../../store/StoreProvider'
import type {
  ChatHistoryPayload,
  CustomerChatContextResponse,
  CustomerChatRecommendedProduct,
  CustomerChatResponse,
} from '../../types'

type ChatMessage = {
  id: string
  role: 'user' | 'assistant'
  text: string
  products?: CustomerChatRecommendedProduct[]
  isError?: boolean
}

const DEFAULT_SUGGESTIONS = [
  'Pick a laptop',
  'Mouse for work vs gaming',
  'OLED vs IPS',
]

function detectPageMeta(pathname: string): {
  page_type: string
  product_slug?: string
} {
  if (pathname.startsWith('/product/')) {
    return {
      page_type: 'product',
      product_slug: pathname.replace('/product/', '').split('/')[0] || undefined,
    }
  }
  if (pathname.startsWith('/shop')) return { page_type: 'shop' }
  if (pathname.startsWith('/cart')) return { page_type: 'cart' }
  if (pathname.startsWith('/checkout')) return { page_type: 'checkout' }
  if (pathname.startsWith('/account')) return { page_type: 'account' }
  if (pathname.startsWith('/categories')) return { page_type: 'categories' }
  if (pathname.startsWith('/about')) return { page_type: 'about' }
  if (pathname.startsWith('/contact')) return { page_type: 'contact' }
  return { page_type: 'home' }
}

export function Chatbot() {
  const location = useLocation()
  const { token } = useAuth()
  const { cart, getProduct } = useStore()

  const [open, setOpen] = useState(false)
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [lastFailedPrompt, setLastFailedPrompt] = useState('')
  const [pageContext, setPageContext] = useState<CustomerChatContextResponse | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome-default',
      role: 'assistant',
      text: "Hi, I'm Rioto from TechWorld. Tell me what you're looking for—laptop, desktop, mouse, monitor, or gadget.",
    },
  ])

  const panelRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const messagesEndRef = useRef<HTMLDivElement | null>(null)
  const seqRef = useRef(1)

  const pageMeta = useMemo(() => detectPageMeta(location.pathname), [location.pathname])
  const chatApiBase = useMemo(
    () => resolveApiBaseUrl(import.meta.env.VITE_CHAT_API_URL, API_BASE_URL, 'VITE_CHAT_API_URL'),
    [],
  )

  useFocusTrap(panelRef, open, () => setOpen(false))

  useEffect(() => {
    if (!open) return
    const timer = window.setTimeout(() => inputRef.current?.focus(), 60)
    return () => window.clearTimeout(timer)
  }, [open])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, sending, open])

  // Refresh grounded page context when navigating or opening the shopkeeper drawer
  useEffect(() => {
    if (!open && pageMeta.page_type !== 'product') return
    let active = true

    const params = new URLSearchParams({
      page_type: pageMeta.page_type,
      path: location.pathname,
    })
    if (pageMeta.product_slug) {
      params.set('product_slug', pageMeta.product_slug)
    }

    apiRequest<CustomerChatContextResponse>(`/api/user/chat/context?${params.toString()}`, {
      baseUrl: chatApiBase,
    })
      .then((ctx) => {
        if (!active) return
        setPageContext(ctx)
        if (ctx.page_type === 'product' && ctx.intro && ctx.product) {
          const introId = `product-intro-${ctx.product.id}`
          setMessages((prev) => {
            if (prev.some((m) => m.id === introId)) return prev
            return [
              ...prev.slice(-14),
              {
                id: introId,
                role: 'assistant',
                text: sanitizeChatText(ctx.intro!),
              },
            ]
          })
        }
      })
      .catch(() => {
        if (active) setPageContext(null)
      })

    return () => {
      active = false
    }
  }, [open, pageMeta.page_type, pageMeta.product_slug, location.pathname, chatApiBase])

  const activeProduct = useMemo(() => {
    if (!pageMeta.product_slug) return null
    return getProduct(pageMeta.product_slug) ?? null
  }, [pageMeta.product_slug, getProduct])

  if (location.pathname.startsWith('/admin')) {
    return null
  }

  const suggestions = pageContext?.suggestions?.length
    ? pageContext.suggestions
    : DEFAULT_SUGGESTIONS

  async function sendMessage(rawText: string) {
    const text = rawText.trim()
    if (!text || sending) return

    const sessionId = getBrowserSessionId()
    const historyPayload: ChatHistoryPayload[] = messages
      .filter((m) => !m.id.startsWith('welcome-') && !m.isError)
      .slice(-8)
      .map((m) => ({
        role: m.role,
        content: m.text,
      }))

    seqRef.current += 1
    const userMsg: ChatMessage = {
      id: `user-${seqRef.current}`,
      role: 'user',
      text,
    }

    setMessages((prev) => [...prev.slice(-18), userMsg])
    setInput('')
    setLastFailedPrompt('')
    setSending(true)

    try {
      const response = await apiRequest<CustomerChatResponse>('/api/user/chat', {
        method: 'POST',
        token,
        baseUrl: chatApiBase,
        body: {
          message: text,
          session_id: sessionId,
          history: historyPayload,
          context: {
            path: location.pathname,
            page_type: pageMeta.page_type,
            product_slug: pageMeta.product_slug ?? null,
            session_id: sessionId,
            cart_items: cart.map((line) => ({
              product_id: line.productId,
              quantity: line.quantity,
            })),
          },
        },
      })

      seqRef.current += 1
      setMessages((prev) => [
        ...prev.slice(-18),
        {
          id: `assistant-${seqRef.current}`,
          role: 'assistant',
          text: sanitizeChatText(response.reply),
          products: response.recommended_products ?? [],
        },
      ])
    } catch {
      seqRef.current += 1
      setLastFailedPrompt(text)
      setMessages((prev) => [
        ...prev.slice(-18),
        {
          id: `error-${seqRef.current}`,
          role: 'assistant',
          text: 'Could not reach the shopkeeper assistant right now. You can retry your last question or browse the Shop directly.',
          isError: true,
        },
      ])
    } finally {
      setSending(false)
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void sendMessage(input)
  }

  function closePanel() {
    setOpen(false)
  }

  const contextLabel = pageContext?.page_label || activeProduct?.name || 'Storefront help'

  return (
    <div className="chatbot">
      {open ? (
        <section
          className="chatbot__panel"
          ref={panelRef}
          role="dialog"
          aria-modal="false"
          aria-label="Rioto — TechWorld Sales Assistant"
        >
          <header className="chatbot__head">
            <div className="chatbot__head-id">
              <span className="chatbot__dot" aria-hidden="true" />
              <div>
                <p className="chatbot__title">Rioto</p>
                <p className="chatbot__subtitle">{contextLabel} · TechWorld Sales</p>
              </div>
            </div>
            <button
              type="button"
              className="chatbot__close"
              onClick={closePanel}
              aria-label="Close Rioto assistant"
            >
              <X size={17} strokeWidth={1.8} aria-hidden="true" />
            </button>
          </header>

          <div className="chatbot__messages" aria-live="polite">
            {messages.map((msg) => (
              <div key={msg.id} className={`chatbot__row chatbot__row--${msg.role}`}>
                <div
                  className={`chatbot__bubble chatbot__bubble--${msg.role}${
                    msg.isError ? ' chatbot__bubble--error' : ''
                  }`}
                >
                  {msg.text
                    .split(/\n+/)
                    .map((line) => line.trim())
                    .filter(Boolean)
                    .map((line, idx) => (
                      <p
                        key={idx}
                        className={line.startsWith('•') ? 'chatbot__item-line' : undefined}
                      >
                        {line}
                      </p>
                    ))}
                  {msg.isError && lastFailedPrompt ? (
                    <button
                      type="button"
                      className="chatbot__retry"
                      onClick={() => void sendMessage(lastFailedPrompt)}
                    >
                      <RotateCcw size={13} aria-hidden="true" />
                      Retry question
                    </button>
                  ) : null}
                </div>

                {msg.products && msg.products.length > 0 ? (
                  <div className="chatbot__cards" aria-label="Matched products">
                    {msg.products.map((item) => {
                      const rawImg = item.image || getProduct(item.slug)?.images[0]?.src || '/placeholder.svg'
                      const imgSrc = assetUrl(rawImg)
                      const priceLabel = formatProductPrice(item.price, item.price_status)
                      return (
                        <Link
                          key={item.id}
                          to={`/product/${item.slug}`}
                          className="chatbot__card"
                          onClick={() => {
                            if (window.innerWidth < 768) closePanel()
                          }}
                        >
                          <img
                            src={imgSrc}
                            alt={item.name}
                            width={68}
                            height={51}
                            loading="eager"
                            onError={(event) => {
                              const target = event.currentTarget
                              if (!target.dataset.fallbackApplied) {
                                target.dataset.fallbackApplied = '1'
                                target.src = assetUrl('/placeholder.svg')
                              }
                            }}
                          />
                          <span className="chatbot__card-meta">
                            <span className="chatbot__card-name">{item.name}</span>
                            <span className="chatbot__card-price">{priceLabel}</span>
                          </span>
                          <ArrowUpRight size={15} className="chatbot__card-arrow" aria-hidden="true" />
                        </Link>
                      )
                    })}
                  </div>
                ) : null}
              </div>
            ))}

            {sending ? (
              <div className="chatbot__row chatbot__row--assistant">
                <div className="chatbot__bubble chatbot__bubble--assistant chatbot__bubble--loading">
                  <LoaderCircle size={15} className="chatbot__spinner" aria-hidden="true" />
                  <span>Checking catalog specs…</span>
                </div>
              </div>
            ) : null}

            <div ref={messagesEndRef} />
          </div>

          <div className="chatbot__suggestions" aria-label="Quick prompts">
            {suggestions.slice(0, 3).map((prompt) => (
              <button
                key={prompt}
                type="button"
                className="chatbot__chip"
                onClick={() => void sendMessage(prompt)}
                disabled={sending}
              >
                {prompt}
              </button>
            ))}
          </div>

          <form className="chatbot__form" onSubmit={handleSubmit}>
            <label htmlFor="chatbot-input" className="visually-hidden">
              Ask Rioto
            </label>
            <input
              ref={inputRef}
              id="chatbot-input"
              type="text"
              placeholder="Ask Rioto about specs, purpose, or budget…"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              disabled={sending}
              autoComplete="off"
            />
            <button
              type="submit"
              className="chatbot__send"
              disabled={!input.trim() || sending}
              aria-label="Send message"
            >
              <Send size={16} strokeWidth={1.9} aria-hidden="true" />
            </button>
          </form>

          <p className="chatbot__footer-note">
            Rioto · Verified India INR catalog
          </p>
        </section>
      ) : null}

      <button
        type="button"
        className="chatbot__fab"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label={open ? 'Close Rioto' : 'Ask Rioto'}
      >
        {open ? (
          <X size={20} strokeWidth={2} aria-hidden="true" />
        ) : (
          <>
            <MessageCircle size={19} strokeWidth={2} aria-hidden="true" />
            <span className="chatbot__fab-label">Ask Rioto</span>
          </>
        )}
      </button>
    </div>
  )
}
