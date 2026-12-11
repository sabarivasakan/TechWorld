import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import {
  ArrowUpRight,
  Check,
  LoaderCircle,
  MessageCircle,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  ShieldCheck,
  Square,
  X,
} from 'lucide-react'
import { useFocusTrap } from '../../hooks/useFocusTrap'
import { API_BASE_URL, apiRequest, resolveApiBaseUrl } from '../../lib/api'
import { sanitizeChatText } from '../../lib/chatFormat'
import { assetUrl, formatPrice, formatProductPrice } from '../../lib/format'
import { getBrowserSessionId } from '../../lib/session'
import {
  blobToBase64,
  canRecordAudio,
  createSafeMediaRecorder,
  describeMicAccessError,
  formatRecordingDuration,
  normalizeAudioMimeType,
  requestAudioStream,
} from '../../lib/voiceRecorder'
import { useAuth } from '../../store/AuthProvider'
import { useStore } from '../../store/StoreProvider'
import type {
  ChatHistoryPayload,
  CustomerChatContextResponse,
  CustomerChatOrderConfirmResponse,
  CustomerChatRecommendedProduct,
  CustomerChatResponse,
  CustomerPendingOrder,
  CustomerPendingOrderShipping,
} from '../../types'

type ChatMessage = {
  id: string
  role: 'user' | 'assistant'
  text: string
  products?: CustomerChatRecommendedProduct[]
  pendingOrder?: CustomerPendingOrder | null
  orderResolved?: 'continued' | 'executed' | 'cancelled' | null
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

function ChatOrderConfirmCard({
  pendingOrder,
  resolved,
  busy,
  onAction,
}: {
  pendingOrder: CustomerPendingOrder
  resolved?: 'continued' | 'executed' | 'cancelled' | null
  busy: boolean
  onAction: (
    decision: 'continue' | 'confirm' | 'cancel',
    updates?: { quantity: number; shipping: CustomerPendingOrderShipping },
  ) => Promise<void>
}) {
  const [quantity, setQuantity] = useState(pendingOrder.quantity)
  const [shipping, setShipping] = useState<CustomerPendingOrderShipping>(pendingOrder.shipping)
  const [editingAddress, setEditingAddress] = useState(!pendingOrder.shipping_complete)
  const [localErr, setLocalErr] = useState<string | null>(null)

  useEffect(() => {
    setQuantity(pendingOrder.quantity)
    setShipping(pendingOrder.shipping)
    setEditingAddress(!pendingOrder.shipping_complete)
    setLocalErr(null)
  }, [pendingOrder])

  const maxStock = pendingOrder.product.stock_qty ?? 10
  const lineTotal = pendingOrder.product.price * quantity
  const isFinalStep = pendingOrder.stage === 'final_confirm'

  function updateField<K extends keyof CustomerPendingOrderShipping>(
    key: K,
    value: CustomerPendingOrderShipping[K],
  ) {
    setShipping((prev) => ({ ...prev, [key]: value }))
    setLocalErr(null)
  }

  async function handleStepAction(decision: 'continue' | 'confirm') {
    setLocalErr(null)
    if (
      shipping.customer_name.trim().length < 2 ||
      !shipping.email.includes('@') ||
      shipping.address.trim().length < 5 ||
      shipping.city.trim().length < 2 ||
      shipping.postal_code.trim().length < 3 ||
      shipping.country.trim().length < 2
    ) {
      setEditingAddress(true)
      setLocalErr('Enter complete delivery name, email, address, city, postal code, and country.')
      return
    }
    try {
      await onAction(decision, { quantity, shipping })
    } catch (err) {
      setLocalErr(err instanceof Error ? err.message : 'Could not update order confirmation.')
    }
  }

  return (
    <div className={`chatbot__order-card${isFinalStep ? ' is-final' : ''}`}>
      <div className="chatbot__order-head">
        <span className="chatbot__order-step">
          <ShieldCheck size={14} aria-hidden="true" />
          {resolved === 'executed'
            ? 'Order confirmed & placed'
            : resolved === 'continued'
              ? 'Step 1 approved'
              : resolved === 'cancelled'
                ? 'Order cancelled'
                : isFinalStep
                  ? 'Confirmation 2 of 2 · Final approval'
                  : 'Confirmation 1 of 2 · Review details'}
        </span>
      </div>

      <div className="chatbot__order-item">
        <div>
          <p className="chatbot__order-name">{pendingOrder.product.name}</p>
          <p className="chatbot__order-price">
            {formatPrice(pendingOrder.product.price)} × {quantity} ={' '}
            <strong>{formatPrice(lineTotal)}</strong>
          </p>
        </div>

        {!resolved && !isFinalStep ? (
          <div className="chatbot__order-qty" aria-label="Order quantity">
            <button
              type="button"
              disabled={busy || quantity <= 1}
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              aria-label="Decrease quantity"
            >
              −
            </button>
            <span>{quantity}</span>
            <button
              type="button"
              disabled={busy || quantity >= maxStock}
              onClick={() => setQuantity((q) => Math.min(maxStock, q + 1))}
              aria-label="Increase quantity"
            >
              +
            </button>
          </div>
        ) : null}
      </div>

      {!resolved ? (
        <>
          {pendingOrder.shipping_complete && !editingAddress ? (
            <div className="chatbot__order-addr">
              <p>
                Deliver to: <strong>{shipping.customer_name}</strong> · {shipping.address},{' '}
                {shipping.city} {shipping.postal_code}, {shipping.country}
              </p>
              {!isFinalStep ? (
                <button
                  type="button"
                  className="chatbot__order-edit-link"
                  onClick={() => setEditingAddress(true)}
                  disabled={busy}
                >
                  Change delivery address
                </button>
              ) : null}
            </div>
          ) : (
            <div className="chatbot__order-fields">
              <input
                type="text"
                placeholder="Full name"
                value={shipping.customer_name}
                onChange={(e) => updateField('customer_name', e.target.value)}
                disabled={busy || isFinalStep}
              />
              <input
                type="email"
                placeholder="Email"
                value={shipping.email}
                onChange={(e) => updateField('email', e.target.value)}
                disabled={busy || isFinalStep}
              />
              <input
                type="text"
                placeholder="Street address"
                value={shipping.address}
                onChange={(e) => updateField('address', e.target.value)}
                disabled={busy || isFinalStep}
              />
              <div className="chatbot__order-field-row">
                <input
                  type="text"
                  placeholder="City"
                  value={shipping.city}
                  onChange={(e) => updateField('city', e.target.value)}
                  disabled={busy || isFinalStep}
                />
                <input
                  type="text"
                  placeholder="Postal code"
                  value={shipping.postal_code}
                  onChange={(e) => updateField('postal_code', e.target.value)}
                  disabled={busy || isFinalStep}
                />
              </div>
              <input
                type="text"
                placeholder="Country"
                value={shipping.country}
                onChange={(e) => updateField('country', e.target.value)}
                disabled={busy || isFinalStep}
              />
            </div>
          )}

          {localErr ? <p className="chatbot__order-error">{localErr}</p> : null}

          <div className="chatbot__order-actions">
            {isFinalStep ? (
              <button
                type="button"
                className="chatbot__order-btn chatbot__order-btn--confirm"
                disabled={busy}
                onClick={() => void handleStepAction('confirm')}
              >
                <Check size={14} aria-hidden="true" />
                {busy ? 'Placing order…' : 'Confirm & place order (Step 2/2)'}
              </button>
            ) : (
              <button
                type="button"
                className="chatbot__order-btn chatbot__order-btn--primary"
                disabled={busy}
                onClick={() => void handleStepAction('continue')}
              >
                {busy ? 'Checking…' : 'Confirm details & continue (Step 1/2)'}
              </button>
            )}
            <button
              type="button"
              className="chatbot__order-btn chatbot__order-btn--cancel"
              disabled={busy}
              onClick={() => void onAction('cancel')}
            >
              Cancel
            </button>
          </div>
        </>
      ) : null}
    </div>
  )
}

export function Chatbot() {
  const location = useLocation()
  const { token } = useAuth()
  const { cart, getProduct, refreshCatalog } = useStore()

  const [open, setOpen] = useState(false)
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [confirmingOrderId, setConfirmingOrderId] = useState<string | null>(null)
  const [lastFailedPrompt, setLastFailedPrompt] = useState('')
  const [pageContext, setPageContext] = useState<CustomerChatContextResponse | null>(null)
  const [voiceStatus, setVoiceStatus] = useState<'idle' | 'requesting' | 'listening' | 'transcribing' | 'ready' | 'error'>('idle')
  const [voiceMessage, setVoiceMessage] = useState<string | null>(null)
  const [recordingSec, setRecordingSec] = useState(0)
  const [micSupported] = useState(() => canRecordAudio())
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome-default',
      role: 'assistant',
      text: "Hi, I'm Rioto from TechWorld. Tell me what you're looking for—laptop, desktop, mouse, monitor, or a specific model name.",
    },
  ])

  const panelRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const messagesEndRef = useRef<HTMLDivElement | null>(null)
  const seqRef = useRef(1)
  const mountedRef = useRef(true)
  const mediaStreamRef = useRef<MediaStream | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const recorderChunksRef = useRef<Blob[]>([])
  const recorderIntentRef = useRef<'transcribe' | 'cancel'>('transcribe')
  const timerRef = useRef<number | null>(null)

  const pageMeta = useMemo(() => detectPageMeta(location.pathname), [location.pathname])
  const chatApiBase = useMemo(
    () => resolveApiBaseUrl(import.meta.env.VITE_CHAT_API_URL, API_BASE_URL, 'VITE_CHAT_API_URL'),
    [],
  )

  const stopRecordingTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const cleanupVoice = useCallback(() => {
    stopRecordingTimer()
    recorderIntentRef.current = 'cancel'
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop()
      } catch {
        // Ignore already-stopped MediaRecorder on cleanup
      }
    }
    recorderRef.current = null
    recorderChunksRef.current = []
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop()
      }
      mediaStreamRef.current = null
    }
  }, [stopRecordingTimer])

  const closePanel = useCallback(() => {
    cleanupVoice()
    setVoiceStatus('idle')
    setVoiceMessage(null)
    setRecordingSec(0)
    setOpen(false)
  }, [cleanupVoice])

  useFocusTrap(panelRef, open, closePanel)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      cleanupVoice()
    }
  }, [cleanupVoice])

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
    if (!text || sending || confirmingOrderId) return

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
    setVoiceStatus('idle')
    setVoiceMessage(null)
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

      if (response.order_created) {
        void refreshCatalog()
        window.dispatchEvent(new CustomEvent('techworld:orders-updated'))
      }

      seqRef.current += 1
      setMessages((prev) => {
        const cleaned = prev.slice(-18).map((msg) => {
          if (!msg.pendingOrder || msg.orderResolved) return msg
          if (response.order_created) {
            return { ...msg, orderResolved: 'executed' as const }
          }
          if (response.pending_order && msg.pendingOrder.stage === 'review' && response.pending_order.stage === 'final_confirm') {
            return { ...msg, orderResolved: 'continued' as const }
          }
          if (response.pending_order && response.pending_order.id === msg.pendingOrder.id) {
            return { ...msg, orderResolved: 'continued' as const }
          }
          if (response.mode === 'order-double-confirm') {
            return { ...msg, orderResolved: 'cancelled' as const }
          }
          return msg
        })
        return [
          ...cleaned,
          {
            id: `assistant-${seqRef.current}`,
            role: 'assistant',
            text: sanitizeChatText(response.reply),
            products: response.recommended_products ?? [],
            pendingOrder: response.pending_order ?? null,
            orderResolved: null,
          },
        ]
      })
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

  async function handleOrderConfirmation(
    messageId: string,
    actionId: string,
    decision: 'continue' | 'confirm' | 'cancel',
    updates?: { quantity: number; shipping: CustomerPendingOrderShipping },
  ) {
    if (!token || confirmingOrderId) return
    setConfirmingOrderId(actionId)
    try {
      const outcome = await apiRequest<CustomerChatOrderConfirmResponse>(
        '/api/user/chat/order-confirm',
        {
          method: 'POST',
          token,
          baseUrl: chatApiBase,
          body: {
            action_id: actionId,
            decision,
            ...(updates
              ? {
                  quantity: updates.quantity,
                  customer_name: updates.shipping.customer_name,
                  email: updates.shipping.email,
                  phone: updates.shipping.phone || null,
                  address: updates.shipping.address,
                  city: updates.shipping.city,
                  postal_code: updates.shipping.postal_code,
                  country: updates.shipping.country,
                }
              : {}),
          },
        },
      )

      if (outcome.executed && outcome.order_created) {
        void refreshCatalog()
        window.dispatchEvent(new CustomEvent('techworld:orders-updated'))
      }

      seqRef.current += 1
      setMessages((prev) => [
        ...prev.map((msg) =>
          msg.id === messageId
            ? {
                ...msg,
                orderResolved:
                  decision === 'cancel'
                    ? ('cancelled' as const)
                    : outcome.executed
                      ? ('executed' as const)
                      : ('continued' as const),
              }
            : msg,
        ),
        {
          id: `assistant-${seqRef.current}`,
          role: 'assistant',
          text: sanitizeChatText(outcome.reply),
          pendingOrder: outcome.pending_order ?? null,
          orderResolved: null,
        },
      ])
    } finally {
      setConfirmingOrderId(null)
    }
  }

  function stopVoiceCapture(commit: boolean) {
    stopRecordingTimer()
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderIntentRef.current = commit ? 'transcribe' : 'cancel'
      try {
        if (commit && recorderRef.current.state === 'recording') {
          recorderRef.current.requestData()
        }
      } catch {
        // Ignore if requestData is unsupported before stop
      }
      recorderRef.current.stop()
      if (!commit) {
        setVoiceStatus('idle')
        setVoiceMessage(null)
        setRecordingSec(0)
      }
    }
  }

  async function toggleVoiceMic() {
    if (voiceStatus === 'listening') {
      stopVoiceCapture(true)
      return
    }
    if (voiceStatus === 'requesting' || voiceStatus === 'transcribing' || sending || confirmingOrderId) return

    if (!micSupported) {
      setVoiceStatus('error')
      setVoiceMessage('Voice recording is not supported in this browser. Type your message below.')
      return
    }

    setVoiceStatus('requesting')
    setVoiceMessage('Requesting microphone access…')
    setRecordingSec(0)

    try {
      const stream = await requestAudioStream()
      if (!mountedRef.current) {
        for (const track of stream.getTracks()) track.stop()
        return
      }

      mediaStreamRef.current = stream
      recorderChunksRef.current = []
      recorderIntentRef.current = 'transcribe'

      const recorder = createSafeMediaRecorder(stream)
      recorderRef.current = recorder

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recorderChunksRef.current.push(ev.data)
        }
      }

      recorder.onerror = () => {
        stopRecordingTimer()
        for (const track of stream.getTracks()) track.stop()
        mediaStreamRef.current = null
        recorderRef.current = null
        if (!mountedRef.current) return
        setVoiceStatus('error')
        setVoiceMessage('Microphone recording failed. Tap the mic to try again or type below.')
      }

      recorder.onstop = async () => {
        stopRecordingTimer()
        const hadMutedTrack = stream.getAudioTracks().every((track) => track.muted)
        for (const track of stream.getTracks()) track.stop()
        mediaStreamRef.current = null
        recorderRef.current = null
        const chunks = recorderChunksRef.current
        recorderChunksRef.current = []

        if (!mountedRef.current) return
        if (recorderIntentRef.current === 'cancel') {
          setVoiceStatus('idle')
          setVoiceMessage(null)
          setRecordingSec(0)
          return
        }

        const safeMime = normalizeAudioMimeType(recorder.mimeType || chunks[0]?.type)
        const audioBlob = new Blob(chunks, { type: safeMime })
        if (audioBlob.size < 128) {
          setVoiceStatus('error')
          setVoiceMessage(
            hadMutedTrack || audioBlob.size === 0
              ? 'Microphone appears muted or captured no audio. Unmute/allow mic and try again.'
              : 'No clear audio captured. Speak into your mic and tap Stop to convert.',
          )
          return
        }

        setVoiceStatus('transcribing')
        setVoiceMessage('Converting speech to words with Gemini…')

        try {
          const dataBase64 = await blobToBase64(audioBlob)
          const res = await apiRequest<{ text: string; model?: string }>(
            '/api/user/transcribe-audio',
            {
              method: 'POST',
              baseUrl: chatApiBase,
              body: {
                mime_type: safeMime,
                data_base64: dataBase64,
              },
            },
          )
          if (!mountedRef.current) return
          const spoken = res.text.trim()
          if (spoken) {
            setInput((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken))
            setVoiceStatus('ready')
            setVoiceMessage('Converted via Gemini voice · Review or press Send.')
            window.setTimeout(() => inputRef.current?.focus(), 40)
          } else {
            setVoiceStatus('error')
            setVoiceMessage('No clear speech detected. Tap the mic and try again.')
          }
        } catch (err) {
          if (!mountedRef.current) return
          setVoiceStatus('error')
          setVoiceMessage(
            err instanceof Error
              ? err.message
              : 'Voice transcription failed. Try again or type your message.',
          )
        }
      }

      recorder.start(250)
      setVoiceStatus('listening')
      setVoiceMessage(null)
      const startedAt = Date.now()
      stopRecordingTimer()
      timerRef.current = window.setInterval(() => {
        if (!mountedRef.current) return
        const elapsed = Math.floor((Date.now() - startedAt) / 1000)
        setRecordingSec(elapsed)
        if (elapsed >= 45 && recorderRef.current?.state === 'recording') {
          stopVoiceCapture(true)
        }
      }, 400)
    } catch (err) {
      stopRecordingTimer()
      if (!mountedRef.current) return
      setVoiceStatus('error')
      setVoiceMessage(describeMicAccessError(err))
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (voiceStatus === 'listening') {
      stopVoiceCapture(true)
      return
    }
    void sendMessage(input)
  }

  const contextLabel = pageContext?.page_label || activeProduct?.name || 'Storefront help'
  const isListening = voiceStatus === 'listening'
  const isTranscribing = voiceStatus === 'transcribing'
  const isRequestingMic = voiceStatus === 'requesting'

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

                {msg.pendingOrder ? (
                  <ChatOrderConfirmCard
                    pendingOrder={msg.pendingOrder}
                    resolved={msg.orderResolved}
                    busy={confirmingOrderId === msg.pendingOrder.id}
                    onAction={(decision, updates) =>
                      handleOrderConfirmation(msg.id, msg.pendingOrder!.id, decision, updates)
                    }
                  />
                ) : null}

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
                  <span>Checking catalog specs &amp; RAG knowledge…</span>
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
                disabled={sending || Boolean(confirmingOrderId)}
              >
                {prompt}
              </button>
            ))}
          </div>

          {isListening || voiceMessage ? (
            <div
              className={`chatbot__voice-bar chatbot__voice-bar--${voiceStatus}`}
              role="status"
              aria-live="polite"
            >
              <span className="chatbot__voice-dot" aria-hidden="true" />
              <span className="chatbot__voice-text">
                {isListening
                  ? `Listening ${formatRecordingDuration(recordingSec)} · Tap Stop to convert`
                  : voiceMessage}
              </span>
              {isListening ? (
                <div className="chatbot__voice-actions">
                  <button
                    type="button"
                    className="chatbot__voice-btn chatbot__voice-btn--stop"
                    onClick={() => stopVoiceCapture(true)}
                  >
                    <Check size={13} aria-hidden="true" />
                    Done
                  </button>
                  <button
                    type="button"
                    className="chatbot__voice-btn"
                    onClick={() => stopVoiceCapture(false)}
                    aria-label="Cancel voice recording"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="chatbot__voice-dismiss"
                  onClick={() => {
                    setVoiceStatus('idle')
                    setVoiceMessage(null)
                  }}
                  aria-label="Dismiss voice status"
                >
                  <X size={13} aria-hidden="true" />
                </button>
              )}
            </div>
          ) : null}

          <form className="chatbot__form" onSubmit={handleSubmit}>
            <label htmlFor="chatbot-input" className="visually-hidden">
              Ask Rioto
            </label>
            <input
              ref={inputRef}
              id="chatbot-input"
              type="text"
              placeholder={
                isListening
                  ? 'Listening… speak your question'
                  : isTranscribing
                    ? 'Converting speech to words…'
                    : 'Ask Rioto or tap the mic to speak…'
              }
              value={input}
              onChange={(event) => {
                setInput(event.target.value)
                if (voiceStatus === 'ready') {
                  setVoiceStatus('idle')
                  setVoiceMessage(null)
                }
              }}
              disabled={sending || isTranscribing || Boolean(confirmingOrderId)}
              autoComplete="off"
            />
            <button
              type="button"
              className={`chatbot__mic${isListening ? ' is-listening' : ''}${!micSupported ? ' is-unsupported' : ''}`}
              onClick={() => void toggleVoiceMic()}
              disabled={!micSupported || sending || isRequestingMic || isTranscribing || Boolean(confirmingOrderId)}
              aria-pressed={isListening}
              aria-label={
                !micSupported
                  ? 'Microphone unavailable in this browser'
                  : isListening
                    ? 'Stop recording and convert speech to text'
                    : isTranscribing
                      ? 'Converting speech to text'
                      : 'Speak question using Gemini voice'
              }
              title={
                !micSupported
                  ? 'Microphone recording is unavailable in this browser'
                  : isListening
                    ? 'Stop and convert speech via Gemini'
                    : 'Speak to convert speech into words via Gemini'
              }
            >
              {isTranscribing ? (
                <LoaderCircle size={16} className="chatbot__spinner" aria-hidden="true" />
              ) : !micSupported ? (
                <MicOff size={16} strokeWidth={1.9} aria-hidden="true" />
              ) : isListening ? (
                <Square size={14} strokeWidth={2.2} aria-hidden="true" />
              ) : (
                <Mic size={16} strokeWidth={1.9} aria-hidden="true" />
              )}
            </button>
            <button
              type="submit"
              className="chatbot__send"
              disabled={!input.trim() || sending || isListening || isTranscribing || Boolean(confirmingOrderId)}
              aria-label="Send message"
            >
              <Send size={16} strokeWidth={1.9} aria-hidden="true" />
            </button>
          </form>

          <p className="chatbot__footer-note">
            Rioto · Verified India INR catalog &amp; RAG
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
