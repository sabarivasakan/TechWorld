import { Fragment, useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import {
  Check,
  ExternalLink,
  ImagePlus,
  LoaderCircle,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  RotateCcw,
  Send,
  ShieldCheck,
  Square,
  X,
} from 'lucide-react'
import { useFocusTrap } from '../../hooks/useFocusTrap'
import {
  confirmAssistantAction,
  streamAssistant,
  transcribeAdminAudio,
  uploadAdminImage,
} from '../../lib/adminApi'
import { assetUrl, formatPrice } from '../../lib/format'
import {
  blobToBase64,
  canRecordAudio,
  createSafeMediaRecorder,
  describeMicAccessError,
  formatRecordingDuration,
  normalizeAudioMimeType,
  requestAudioStream,
} from '../../lib/voiceRecorder'
import { useAdminAuth } from '../../store/AdminAuthProvider'
import { useStore } from '../../store/StoreProvider'
import type { ChatHistoryPayload, RikoPendingAction, Spec } from '../../types'
import { RikoLogo } from './RikoLogo'

type Message = {
  id: number
  role: 'assistant' | 'user'
  text: string
  streaming?: boolean
  statusLabel?: string
  source?: string
  pendingAction?: RikoPendingAction | null
  actionResolved?: 'confirmed' | 'cancelled' | null
}

type VoiceStatus = 'idle' | 'requesting' | 'listening' | 'transcribing' | 'stopped' | 'error'

type BrowserSpeechResultItem = {
  transcript: string
}

type BrowserSpeechResult = {
  isFinal: boolean
  0?: BrowserSpeechResultItem
}

type BrowserSpeechEvent = {
  resultIndex: number
  results: ArrayLike<BrowserSpeechResult>
}

type BrowserSpeechErrorEvent = {
  error?: string
}

type BrowserSpeechRecognition = {
  lang: string
  interimResults: boolean
  continuous: boolean
  maxAlternatives: number
  onresult: ((event: BrowserSpeechEvent) => void) | null
  onerror: ((event: BrowserSpeechErrorEvent) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

type SpeechRecognitionCtor = new () => BrowserSpeechRecognition

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const win = window as Window & {
    SpeechRecognition?: SpeechRecognitionCtor
    webkitSpeechRecognition?: SpeechRecognitionCtor
  }
  return win.SpeechRecognition || win.webkitSpeechRecognition || null
}

function mapSpeechError(code: string | undefined): string {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone permission was denied. Enable mic access in your browser settings or type below.'
    case 'audio-capture':
      return 'No working microphone was found on this device.'
    case 'no-speech':
      return 'No speech was detected. Click Speak to try again or type your message.'
    case 'network':
      return 'Browser speech recognition hit a network error. Please try again or type below.'
    case 'aborted':
      return 'Dictation cancelled.'
    default:
      return 'Voice dictation could not complete. Click Speak to retry or type your message.'
  }
}

const QUICK_PROMPTS = [
  'Draft a new laptop from an official product URL',
  'Show low-stock and out-of-stock quantities',
  'Sales report for today',
  'Calculate progress toward a ₹10,00,000 monthly goal',
  'Review latest customer feedback',
]

const GREETING =
  'Hello — I am Riko, the TechWorld admin operations assistant. Tap Speak to dictate or type below to check stock, review sales or feedback, prepare detailed source-backed product drafts, or stage catalog and order updates for confirmation.'

let nextId = 2

function renderInlineFormatted(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g)
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return <em key={idx}>{part.slice(1, -1)}</em>
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return <code key={idx}>{part.slice(1, -1)}</code>
    }
    return <Fragment key={idx}>{part}</Fragment>
  })
}

function RikoMessageContent({ text }: { text: string }) {
  const blocks = text.split(/\n{2,}/)
  return (
    <div className="admin-chat__prose">
      {blocks.map((block, bIdx) => {
        const lines = block.split('\n').filter((line) => line.trim().length > 0)
        const elements: React.ReactNode[] = []
        let idx = 0

        while (idx < lines.length) {
          const trimmed = lines[idx].trim()
          const headingMatch = trimmed.match(/^#{1,4}\s+(.+)$/)
          if (headingMatch) {
            elements.push(
              <h4 key={`${bIdx}-h-${idx}`} className="admin-chat__subhead">
                {renderInlineFormatted(headingMatch[1])}
              </h4>,
            )
            idx += 1
            continue
          }

          if (/^[-•*]\s+/.test(trimmed)) {
            const listItems: string[] = []
            while (idx < lines.length && /^[-•*]\s+/.test(lines[idx].trim())) {
              listItems.push(lines[idx].trim().replace(/^[-•*]\s+/, ''))
              idx += 1
            }
            elements.push(
              <ul key={`${bIdx}-ul-${idx}`} className="admin-chat__bullets">
                {listItems.map((item, lIdx) => (
                  <li key={lIdx}>{renderInlineFormatted(item)}</li>
                ))}
              </ul>,
            )
            continue
          }

          if (/^\d+\.\s+/.test(trimmed)) {
            const listItems: string[] = []
            while (idx < lines.length && /^\d+\.\s+/.test(lines[idx].trim())) {
              listItems.push(lines[idx].trim().replace(/^\d+\.\s+/, ''))
              idx += 1
            }
            elements.push(
              <ol key={`${bIdx}-ol-${idx}`} className="admin-chat__ordered">
                {listItems.map((item, lIdx) => (
                  <li key={lIdx}>{renderInlineFormatted(item)}</li>
                ))}
              </ol>,
            )
            continue
          }

          elements.push(
            <p key={`${bIdx}-p-${idx}`}>{renderInlineFormatted(trimmed)}</p>,
          )
          idx += 1
        }

        return (
          <div key={bIdx} className="admin-chat__para-group">
            {elements}
          </div>
        )
      })}
    </div>
  )
}

function PendingDraftDetails({ pendingAction }: { pendingAction: RikoPendingAction }) {
  const rawPayload = pendingAction.payload || {}
  const data =
    pendingAction.action_type === 'update_product' &&
    rawPayload.updates &&
    typeof rawPayload.updates === 'object'
      ? (rawPayload.updates as Record<string, unknown>)
      : rawPayload

  const specs = Array.isArray(data.specs)
    ? (data.specs as Spec[]).filter((s) => s && typeof s.label === 'string' && typeof s.value === 'string')
    : []
  const missingFields = Array.isArray(data.missing_fields)
    ? (data.missing_fields as unknown[]).filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
    : []
  const skuMpn = typeof data.sku_mpn === 'string' && data.sku_mpn ? data.sku_mpn : null
  const sourceUrl = typeof data.source_url === 'string' && data.source_url ? data.source_url : null
  const verifiedDate = typeof data.verified_date === 'string' && data.verified_date ? data.verified_date : null
  const priceNum = typeof data.price === 'number' ? data.price : null
  const stockQty = typeof data.stock_qty === 'number' ? data.stock_qty : null

  if (!specs.length && !missingFields.length && !skuMpn && !sourceUrl && priceNum === null) {
    return null
  }

  return (
    <div className="admin-chat__draft-details">
      <div className="admin-chat__draft-metrics">
        {priceNum !== null ? <span>Price: {formatPrice(priceNum)}</span> : null}
        {stockQty !== null ? <span>Stock: {stockQty}</span> : null}
        {skuMpn ? <span className="admin-mono">SKU: {skuMpn}</span> : null}
        {verifiedDate ? <span>Checked: {verifiedDate}</span> : null}
      </div>

      {sourceUrl ? (
        <p className="admin-chat__draft-source">
          <span>Source: </span>
          <a href={sourceUrl} target="_blank" rel="noopener noreferrer">
            {sourceUrl}
            <ExternalLink size={12} aria-hidden="true" />
          </a>
        </p>
      ) : null}

      {specs.length > 0 ? (
        <dl className="admin-chat__draft-specs">
          {specs.slice(0, 12).map((spec, idx) => (
            <div key={`${spec.label}-${idx}`}>
              <dt>{spec.label}</dt>
              <dd>{spec.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      {missingFields.length > 0 ? (
        <p className="admin-chat__draft-missing">
          <strong>Unverified / missing:</strong> {missingFields.join(', ')}
        </p>
      ) : null}
    </div>
  )
}

function describeModeBadge(source: string): { label: string; isFallback: boolean } {
  const s = source.toLowerCase()
  if (s.includes('fallback') || s.includes('local') || s.includes('rule')) {
    return { label: 'Fallback mode · Local database', isFallback: true }
  }
  if (s.includes('gemini')) {
    return { label: 'Live AI · Grounded in admin queries', isFallback: false }
  }
  return { label: 'Connected to admin API', isFallback: false }
}

/**
 * Riko: substantial, dedicated admin operations workspace with voice-first composer.
 * Protected behind AdminAuthProvider and `/api/admin/assistant`. Never shares
 * routes, state, or permissions with the public customer assistant.
 */
export function AdminChat({ onClose }: { onClose: () => void }) {
  const { token, profile } = useAdminAuth()
  const { refreshCatalog } = useStore()
  const [messages, setMessages] = useState<Message[]>([
    { id: 1, role: 'assistant', text: GREETING, source: 'admin-ready' },
  ])
  const [input, setInput] = useState('')
  const [attachedImage, setAttachedImage] = useState<string | null>(null)
  const [uploadingImage, setUploadingImage] = useState(false)
  const [pending, setPending] = useState(false)
  const [confirmingId, setConfirmingId] = useState<string | null>(null)
  const [fullscreen, setFullscreen] = useState(false)
  const [sourceTag, setSourceTag] = useState('admin-ready')
  const [modeNote, setModeNote] = useState(
    'Grounded on store inventory, source URLs & order queries. Changes require confirmation.',
  )
  const [error, setError] = useState<string | null>(null)

  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus>('idle')
  const [voiceMessage, setVoiceMessage] = useState<string | null>(null)
  const [recordingSec, setRecordingSec] = useState(0)
  const [voiceEngine, setVoiceEngine] = useState<'speech' | 'recorder' | 'none'>('none')

  const panelRef = useRef<HTMLElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null)
  const speechIntentRef = useRef<'commit' | 'cancel'>('commit')
  const speechPrefixRef = useRef('')
  const speechUnavailableRef = useRef(false)

  const mediaStreamRef = useRef<MediaStream | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const recorderChunksRef = useRef<Blob[]>([])
  const recorderIntentRef = useRef<'transcribe' | 'cancel'>('transcribe')
  const recorderTimerRef = useRef<number | null>(null)
  const streamAbortRef = useRef<AbortController | null>(null)
  const mountedRef = useRef(true)

  const stopRecordingTimer = useCallback(() => {
    if (recorderTimerRef.current !== null) {
      window.clearInterval(recorderTimerRef.current)
      recorderTimerRef.current = null
    }
  }, [])

  const cleanupVoiceResources = useCallback(() => {
    stopRecordingTimer()
    streamAbortRef.current?.abort()
    streamAbortRef.current = null
    speechIntentRef.current = 'cancel'
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort()
      } catch {
        // Ignore already-stopped recognition instances
      }
      recognitionRef.current = null
    }

    recorderIntentRef.current = 'cancel'
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop()
      } catch {
        // Ignore stop race on teardown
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

  const handleClose = useCallback(() => {
    cleanupVoiceResources()
    onClose()
  }, [cleanupVoiceResources, onClose])

  useFocusTrap(panelRef, true, handleClose, inputRef)

  useEffect(() => {
    mountedRef.current = true
    if (canRecordAudio()) {
      setVoiceEngine('recorder')
    } else if (getSpeechRecognitionCtor()) {
      setVoiceEngine('speech')
    } else {
      setVoiceEngine('none')
    }

    return () => {
      mountedRef.current = false
      cleanupVoiceResources()
    }
  }, [cleanupVoiceResources])

  useEffect(() => {
    const list = listRef.current
    if (list) list.scrollTop = list.scrollHeight
  }, [messages, pending])

  function stopListening(commit: boolean) {
    stopRecordingTimer()
    if (recognitionRef.current) {
      speechIntentRef.current = commit ? 'commit' : 'cancel'
      try {
        if (commit) recognitionRef.current.stop()
        else recognitionRef.current.abort()
      } catch {
        // Ignore if already ended
      }
      if (!commit) {
        setInput(speechPrefixRef.current)
        setVoiceStatus('stopped')
        setVoiceMessage('Dictation cancelled.')
      }
      return
    }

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
        setVoiceStatus('stopped')
        setVoiceMessage('Voice recording cancelled.')
        setRecordingSec(0)
      }
    }
  }

  async function startAudioFallback(fallbackReason?: string) {
    if (!token) return
    if (!canRecordAudio()) {
      setVoiceStatus('error')
      setVoiceMessage(
        typeof window !== 'undefined' && !window.isSecureContext
          ? 'Microphone recording requires HTTPS or localhost. Open the HTTPS site or type below.'
          : 'Voice input is not supported in this browser. Type your message below.',
      )
      return
    }

    setError(null)
    setVoiceStatus('requesting')
    setRecordingSec(0)
    setVoiceMessage(
      fallbackReason || 'Opening microphone for Gemini transcription…',
    )

    try {
      const stream = await requestAudioStream()
      if (!mountedRef.current) {
        for (const t of stream.getTracks()) t.stop()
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
        for (const t of stream.getTracks()) t.stop()
        mediaStreamRef.current = null
        recorderRef.current = null
        if (!mountedRef.current) return
        setVoiceStatus('error')
        setVoiceMessage('Microphone recording failed. Try again or type below.')
      }

      recorder.onstop = async () => {
        stopRecordingTimer()
        const hadMutedTrack = stream.getAudioTracks().every((t) => t.muted)
        for (const t of stream.getTracks()) t.stop()
        mediaStreamRef.current = null
        recorderRef.current = null
        const chunks = recorderChunksRef.current
        recorderChunksRef.current = []

        if (!mountedRef.current) return
        if (recorderIntentRef.current === 'cancel') {
          setVoiceStatus('stopped')
          setVoiceMessage('Voice recording cancelled.')
          setRecordingSec(0)
          return
        }

        const safeMime = normalizeAudioMimeType(recorder.mimeType || chunks[0]?.type)
        const blob = new Blob(chunks, { type: safeMime })
        if (blob.size < 128) {
          setVoiceStatus('error')
          setVoiceMessage(
            hadMutedTrack || blob.size === 0
              ? 'Microphone appears muted or captured 0 bytes. Allow/unmute your mic and try again.'
              : 'Recording was too short or quiet. Tap Speak, speak clearly, then tap Stop.',
          )
          return
        }

        setVoiceStatus('transcribing')
        setVoiceMessage('Converting speech with Gemini voice model…')

        try {
          const b64 = await blobToBase64(blob)
          const res = await transcribeAdminAudio(token, safeMime, b64)
          if (!mountedRef.current) return
          const spoken = res.text.trim()
          if (spoken) {
            setInput((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken))
            setVoiceStatus('stopped')
            setVoiceMessage('Transcript added to composer. Review and press Send to submit.')
            inputRef.current?.focus()
          } else {
            setVoiceStatus('stopped')
            setVoiceMessage('No clear speech detected. Tap Speak and speak closer to the mic.')
          }
        } catch (err) {
          if (!mountedRef.current) return
          setVoiceStatus('error')
          setVoiceMessage(
            err instanceof Error
              ? err.message
              : 'Could not transcribe voice recording. Type your message below.',
          )
        }
      }

      recorder.start(250)
      setVoiceStatus('listening')
      setVoiceMessage(null)
      const startedAt = Date.now()
      stopRecordingTimer()
      recorderTimerRef.current = window.setInterval(() => {
        if (!mountedRef.current) return
        const elapsed = Math.floor((Date.now() - startedAt) / 1000)
        setRecordingSec(elapsed)
        if (elapsed >= 45 && recorderRef.current?.state === 'recording') {
          stopListening(true)
        }
      }, 400)
    } catch (err) {
      stopRecordingTimer()
      if (!mountedRef.current) return
      setVoiceStatus('error')
      setVoiceMessage(describeMicAccessError(err))
    }
  }

  function startSpeechRecognition() {
    if (voiceStatus === 'listening') {
      stopListening(true)
      return
    }
    if (voiceStatus === 'requesting' || voiceStatus === 'transcribing' || pending || confirmingId) return

    const Ctor = getSpeechRecognitionCtor()
    if (canRecordAudio() || !Ctor || speechUnavailableRef.current) {
      void startAudioFallback()
      return
    }

    setError(null)
    const baseText = input.trim()
    speechPrefixRef.current = baseText
    speechIntentRef.current = 'commit'

    let finalChunks = ''
    let recognizedAny = false
    let fellBackToRecorder = false

    const recognition = new Ctor()
    recognition.lang = navigator.language || 'en-IN'
    recognition.interimResults = true
    recognition.continuous = true
    recognition.maxAlternatives = 1

    recognition.onresult = (event) => {
      let interim = ''
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i]
        const transcript = result?.[0]?.transcript || ''
        if (!transcript.trim()) continue
        recognizedAny = true
        if (result.isFinal) {
          finalChunks = `${finalChunks} ${transcript.trim()}`.trim()
        } else {
          interim = `${interim} ${transcript.trim()}`.trim()
        }
      }

      const combined = [baseText, finalChunks, interim].filter(Boolean).join(' ')
      setInput(combined)
    }

    recognition.onerror = (ev) => {
      recognitionRef.current = null
      if (!mountedRef.current) return
      if (speechIntentRef.current === 'cancel') {
        setInput(baseText)
        setVoiceStatus('stopped')
        setVoiceMessage('Dictation cancelled.')
        return
      }
      if (
        (ev.error === 'network' ||
          ev.error === 'service-not-allowed' ||
          ev.error === 'language-not-supported') &&
        canRecordAudio() &&
        !recognizedAny
      ) {
        fellBackToRecorder = true
        speechUnavailableRef.current = true
        setVoiceEngine('recorder')
        void startAudioFallback(
          'Browser cloud speech is unavailable here — switching to Gemini voice recording…',
        )
        return
      }
      setVoiceStatus(ev.error === 'no-speech' ? 'stopped' : 'error')
      setVoiceMessage(mapSpeechError(ev.error))
    }

    recognition.onend = () => {
      recognitionRef.current = null
      if (!mountedRef.current || fellBackToRecorder) return
      if (speechIntentRef.current === 'cancel') {
        setInput(baseText)
        setVoiceStatus('stopped')
        setVoiceMessage('Dictation cancelled.')
        return
      }
      setVoiceStatus((prev) => {
        if (prev === 'error') return 'error'
        return 'stopped'
      })
      setVoiceMessage((prev) => {
        if (prev && (prev.includes('denied') || prev.includes('No working microphone') || prev.includes('error'))) {
          return prev
        }
        return recognizedAny
          ? 'Speech placed in composer. Tap Send to message Riko.'
          : 'Stopped listening — no speech detected. Tap Speak or type below.'
      })
      inputRef.current?.focus()
    }

    try {
      recognitionRef.current = recognition
      recognition.start()
      setVoiceStatus('listening')
      setVoiceMessage(
        'Listening via browser speech recognition… Speak clearly, then tap Stop or Send (browser processing applies).',
      )
    } catch {
      recognitionRef.current = null
      if (canRecordAudio()) {
        speechUnavailableRef.current = true
        setVoiceEngine('recorder')
        void startAudioFallback(
          'Browser speech could not start — switching to Gemini voice recording…',
        )
        return
      }
      setVoiceStatus('error')
      setVoiceMessage('Could not start browser speech recognition. You can still type below.')
    }
  }

  function buildHistory(source: Message[]): ChatHistoryPayload[] {
    return source.slice(-8).map((msg) => ({
      role: msg.role,
      content: msg.text,
    }))
  }

  function resetThread() {
    if (confirmingId) return
    streamAbortRef.current?.abort()
    streamAbortRef.current = null
    setPending(false)
    if (voiceStatus === 'listening') {
      stopListening(false)
    }
    setMessages([{ id: nextId++, role: 'assistant', text: GREETING, source: 'admin-ready' }])
    setError(null)
    setAttachedImage(null)
    setVoiceStatus('idle')
    setVoiceMessage(null)
    setModeNote('Grounded on store inventory, source URLs & order queries. Changes require confirmation.')
    inputRef.current?.focus()
  }

  async function send(text: string) {
    if (voiceStatus === 'listening') {
      stopListening(true)
    }
    const raw = text.trim()
    if ((!raw && !attachedImage) || !token || pending || confirmingId || voiceStatus === 'transcribing') return

    const imageForTurn = attachedImage
    const question = imageForTurn
      ? `[Attached image: ${imageForTurn}] ${raw || 'Attach this uploaded image to a product'}`
      : raw

    setError(null)
    setInput('')
    setVoiceStatus('idle')
    setVoiceMessage(null)
    setAttachedImage(null)
    const history = buildHistory(messages)
    const assistantMsgId = nextId++

    setMessages((current) => [
      ...current,
      { id: nextId++, role: 'user', text: question },
      {
        id: assistantMsgId,
        role: 'assistant',
        text: '',
        streaming: true,
        statusLabel: 'Connecting to Riko…',
      },
    ])
    setPending(true)

    const controller = new AbortController()
    streamAbortRef.current = controller

    try {
      const response = await streamAssistant(token, question, history, {
        signal: controller.signal,
        onStatus: (label) => {
          setMessages((current) =>
            current.map((msg) =>
              msg.id === assistantMsgId ? { ...msg, statusLabel: label } : msg,
            ),
          )
        },
        onDelta: (chunk) => {
          setMessages((current) =>
            current.map((msg) =>
              msg.id === assistantMsgId
                ? { ...msg, text: `${msg.text}${chunk}`, statusLabel: undefined }
                : msg,
            ),
          )
        },
      })

      setSourceTag(response.mode || response.source || 'admin-api')
      setModeNote(response.note)
      if (response.action_result?.succeeded) {
        void refreshCatalog()
      }
      setMessages((current) => {
        const updated = response.action_result
          ? current.map((msg) =>
              msg.pendingAction && !msg.actionResolved
                ? {
                    ...msg,
                    actionResolved: (response.action_result?.cancelled
                      ? 'cancelled'
                      : 'confirmed') as 'confirmed' | 'cancelled',
                  }
                : msg,
            )
          : current
        return updated.map((msg) =>
          msg.id === assistantMsgId
            ? {
                ...msg,
                text: response.reply || msg.text,
                streaming: false,
                statusLabel: undefined,
                source: response.mode || response.source,
                pendingAction: response.pending_action ?? null,
                actionResolved: null,
              }
            : msg,
        )
      })
    } catch (requestError) {
      if (controller.signal.aborted) return
      setMessages((current) =>
        current.filter((msg) => !(msg.id === assistantMsgId && !msg.text.trim())),
      )
      setMessages((current) =>
        current.map((msg) =>
          msg.id === assistantMsgId ? { ...msg, streaming: false, statusLabel: undefined } : msg,
        ),
      )
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Riko could not answer right now. Please try again.',
      )
    } finally {
      if (streamAbortRef.current === controller) {
        streamAbortRef.current = null
      }
      setPending(false)
    }
  }

  async function handleDecision(
    messageId: number,
    actionId: string,
    decision: 'confirm' | 'cancel',
  ) {
    if (!token || pending || confirmingId) return
    setError(null)
    setConfirmingId(actionId)

    try {
      const outcome = await confirmAssistantAction(token, actionId, decision)
      if (outcome.succeeded) {
        void refreshCatalog()
      }
      setMessages((current) => [
        ...current.map((msg) =>
          msg.id === messageId
            ? {
                ...msg,
                actionResolved: decision === 'confirm' ? ('confirmed' as const) : ('cancelled' as const),
              }
            : msg,
        ),
        {
          id: nextId++,
          role: 'assistant',
          text: outcome.reply,
          source: sourceTag,
        },
      ])
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Could not process that confirmation.',
      )
    } finally {
      setConfirmingId(null)
    }
  }

  async function handleFileSelect(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || !token) return
    setError(null)
    setUploadingImage(true)
    try {
      const savedUrl = await uploadAdminImage(token, file)
      setAttachedImage(savedUrl)
      inputRef.current?.focus()
    } catch (uploadErr) {
      setError(
        uploadErr instanceof Error ? uploadErr.message : 'Could not upload that image file.',
      )
    } finally {
      setUploadingImage(false)
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (voiceStatus === 'listening') {
      stopListening(true)
      return
    }
    void send(input)
  }

  const modeBadge = describeModeBadge(sourceTag)
  const isRequestingMic = voiceStatus === 'requesting'
  const isListening = voiceStatus === 'listening'
  const isTranscribing = voiceStatus === 'transcribing'

  return (
    <div
      className={`admin-chat${fullscreen ? ' is-fullscreen' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="Riko admin operations workspace"
    >
      <button
        type="button"
        className="admin-chat__backdrop"
        aria-label="Close Riko workspace"
        onClick={handleClose}
      />

      <section ref={panelRef} className="admin-chat__panel" tabIndex={-1}>
        <header className="admin-chat__head">
          <div className="admin-chat__identity">
            <span className="admin-chat__avatar admin-chat__avatar--riko">
              <RikoLogo size={28} />
            </span>
            <div className="admin-chat__title">
              <div className="admin-chat__title-row">
                <h2>Riko</h2>
                <span className="admin-chat__role-badge">Admin Operations</span>
              </div>
              <p className="admin-chat__submeta">
                <span className={`admin-chat__mode-pill${modeBadge.isFallback ? ' is-fallback' : ''}`}>
                  <span className="admin-chat__live" aria-hidden="true" />
                  {modeBadge.label}
                </span>
                {profile ? (
                  <span className="admin-chat__session admin-mono">session {profile.session_id}</span>
                ) : null}
              </p>
            </div>
          </div>

          <div className="admin-chat__head-actions">
            <button
              type="button"
              className="admin-chat__head-btn"
              onClick={resetThread}
              disabled={pending || Boolean(confirmingId)}
              title="Reset conversation"
              aria-label="Reset conversation"
            >
              <RotateCcw size={16} aria-hidden="true" />
              <span className="admin-chat__head-btn-label">New chat</span>
            </button>
            <button
              type="button"
              className="admin-chat__head-btn"
              onClick={() => setFullscreen((prev) => !prev)}
              aria-label={fullscreen ? 'Compact workspace size' : 'Expand workspace to full screen'}
              aria-pressed={fullscreen}
              title={fullscreen ? 'Compact view' : 'Expand full screen'}
            >
              {fullscreen ? <Minimize2 size={16} aria-hidden="true" /> : <Maximize2 size={16} aria-hidden="true" />}
            </button>
            <button
              type="button"
              className="admin-chat__head-btn admin-chat__head-btn--close"
              onClick={handleClose}
              aria-label="Close Riko"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className="admin-chat__guard-bar">
          <ShieldCheck size={14} aria-hidden="true" />
          <span>{modeNote}</span>
        </div>

        <div className="admin-chat__body" ref={listRef}>
          {messages.map((message) => (
            <div
              key={message.id}
              className={`admin-chat__msg admin-chat__msg--${message.role}`}
            >
              {message.role === 'assistant' ? (
                <span className="admin-chat__msg-icon" aria-hidden="true">
                  <RikoLogo size={20} />
                </span>
              ) : null}
              <div className="admin-chat__bubble">
                {message.role === 'assistant' ? (
                  message.streaming && !message.text ? (
                    <div className="admin-chat__bubble--typing" role="status" aria-live="polite">
                      <LoaderCircle className="spin" size={15} aria-hidden="true" />
                      <span>{message.statusLabel || 'Querying store records…'}</span>
                    </div>
                  ) : (
                    <>
                      <RikoMessageContent text={message.text} />
                      {message.streaming ? (
                        <span className="admin-chat__stream-tail" aria-hidden="true">
                          <span className="admin-chat__cursor" />
                        </span>
                      ) : null}
                    </>
                  )
                ) : (
                  <p className="admin-chat__user-line">{message.text}</p>
                )}

                {message.pendingAction ? (
                  <div className="admin-chat__confirm">
                    <div className="admin-chat__confirm-head">
                      <span className="admin-chat__confirm-title">Confirmation required</span>
                      <span className="admin-chat__confirm-tag">{message.pendingAction.action_type}</span>
                    </div>
                    <p className="admin-chat__confirm-summary">{message.pendingAction.summary}</p>
                    <PendingDraftDetails pendingAction={message.pendingAction} />
                    {message.actionResolved ? (
                      <p className={`admin-chat__confirm-done admin-chat__confirm-done--${message.actionResolved}`}>
                        {message.actionResolved === 'confirmed'
                          ? 'Confirmed and saved to store database.'
                          : 'Cancelled — no changes made.'}
                      </p>
                    ) : (
                      <div className="admin-chat__confirm-actions">
                        <button
                          type="button"
                          className="admin-btn admin-btn--sm admin-btn--primary"
                          disabled={confirmingId === message.pendingAction.id}
                          onClick={() =>
                            void handleDecision(message.id, message.pendingAction!.id, 'confirm')
                          }
                        >
                          <Check size={14} aria-hidden="true" />
                          {confirmingId === message.pendingAction.id ? 'Applying…' : 'Confirm & apply'}
                        </button>
                        <button
                          type="button"
                          className="admin-btn admin-btn--sm admin-btn--ghost"
                          disabled={confirmingId === message.pendingAction.id}
                          onClick={() =>
                            void handleDecision(message.id, message.pendingAction!.id, 'cancel')
                          }
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            </div>
          ))}

          {messages.length === 1 && !pending ? (
            <div className="admin-chat__starter">
              <p className="admin-chat__starter-label">Quick operations</p>
              <div className="admin-chat__prompts">
                {QUICK_PROMPTS.map((prompt) => (
                  <button key={prompt} type="button" onClick={() => void send(prompt)}>
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {error ? (
            <p className="admin-banner admin-banner--error" role="alert">
              {error}
            </p>
          ) : null}
        </div>

        <footer className="admin-chat__composer">
          {isListening || voiceMessage ? (
            <div
              className={`admin-chat__voice-bar admin-chat__voice-bar--${voiceStatus}`}
              role="status"
              aria-live="polite"
            >
              <span className="admin-chat__voice-dot" aria-hidden="true" />
              <span className="admin-chat__voice-text">
                {isListening
                  ? `Recording ${formatRecordingDuration(recordingSec)} · Speak clearly, then tap Stop`
                  : voiceMessage}
              </span>
              {isListening ? (
                <div className="admin-chat__voice-controls">
                  <button
                    type="button"
                    className="admin-chat__voice-action"
                    onClick={() => stopListening(true)}
                  >
                    <Square size={12} aria-hidden="true" />
                    Stop
                  </button>
                  <button
                    type="button"
                    className="admin-chat__voice-action admin-chat__voice-action--cancel"
                    onClick={() => stopListening(false)}
                  >
                    Cancel
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          {attachedImage ? (
            <div className="admin-chat__attach-bar">
              <img src={assetUrl(attachedImage)} alt="Uploaded attachment preview" />
              <span>
                Attached image: <code>{attachedImage}</code>
              </span>
              <button
                type="button"
                className="admin-chat__attach-clear"
                onClick={() => setAttachedImage(null)}
                aria-label="Remove attached image"
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
          ) : null}

          <form className="admin-chat__form" onSubmit={onSubmit}>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileSelect}
              hidden
            />
            <button
              type="button"
              className={`admin-chat__mic-btn${isListening ? ' is-listening' : ''}${voiceEngine === 'none' ? ' is-unsupported' : ''}`}
              onClick={startSpeechRecognition}
              disabled={
                isRequestingMic || isTranscribing || pending || Boolean(confirmingId) || voiceEngine === 'none'
              }
              aria-pressed={isListening}
              aria-label={
                voiceEngine === 'none'
                  ? 'Voice dictation unsupported in this browser'
                  : isListening
                    ? 'Stop voice recording'
                    : 'Speak command to Riko'
              }
              title={
                voiceEngine === 'none'
                  ? 'Voice dictation is not supported in this browser — type your message instead'
                  : isListening
                    ? 'Stop recording and convert speech with Gemini'
                    : 'Speak a message into your microphone (typing optional)'
              }
            >
              {isRequestingMic || isTranscribing ? (
                <LoaderCircle className="spin" size={18} aria-hidden="true" />
              ) : voiceEngine === 'none' ? (
                <MicOff size={18} aria-hidden="true" />
              ) : isListening ? (
                <Square size={15} aria-hidden="true" />
              ) : (
                <Mic size={18} aria-hidden="true" />
              )}
              <span>
                {isRequestingMic
                  ? 'Starting…'
                  : isTranscribing
                    ? 'Transcribing…'
                    : isListening
                      ? `Stop ${formatRecordingDuration(recordingSec)}`
                      : 'Speak'}
              </span>
            </button>

            <button
              type="button"
              className="admin-chat__attach-btn"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadingImage || pending || Boolean(confirmingId) || isListening || isRequestingMic}
              title="Upload image manually for Riko"
              aria-label="Attach image manually to Riko"
            >
              {uploadingImage ? (
                <LoaderCircle className="spin" size={18} aria-hidden="true" />
              ) : (
                <ImagePlus size={18} aria-hidden="true" />
              )}
              <span className="admin-chat__btn-label">Attach</span>
            </button>

            <input
              ref={inputRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder={
                isListening
                  ? 'Recording… speak clearly'
                  : isTranscribing
                    ? 'Converting speech to text…'
                    : attachedImage
                      ? 'Tell Riko which product should use this image…'
                      : 'Tap Speak or type stock, sales, or product draft URL…'
              }
              aria-label="Message Riko (voice transcript or typed text)"
              maxLength={800}
            />
            <button
              type="submit"
              className="admin-chat__send-btn"
              disabled={
                pending ||
                Boolean(confirmingId) ||
                uploadingImage ||
                isRequestingMic ||
                isTranscribing ||
                (!input.trim() && !attachedImage)
              }
              aria-label="Send message to Riko"
            >
              <Send size={17} aria-hidden="true" />
            </button>
          </form>
        </footer>
      </section>
    </div>
  )
}
