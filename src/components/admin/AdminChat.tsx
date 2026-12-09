import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Check, LoaderCircle, Send, X } from 'lucide-react'
import { useFocusTrap } from '../../hooks/useFocusTrap'
import { askAssistant, confirmAssistantAction } from '../../lib/adminApi'
import { useAdminAuth } from '../../store/AdminAuthProvider'
import { useStore } from '../../store/StoreProvider'
import type { ChatHistoryPayload, RikoPendingAction } from '../../types'
import { RikoLogo } from './RikoLogo'

type Message = {
  id: number
  role: 'assistant' | 'user'
  text: string
  pendingAction?: RikoPendingAction | null
  actionResolved?: 'confirmed' | 'cancelled' | null
}

const QUICK_PROMPTS = [
  'Show low-stock and out-of-stock quantities',
  'Sales report for today',
  'Calculate progress toward a ₹10,00,000 monthly goal',
  'Review latest customer feedback',
]

const GREETING =
  'Hello — I am Riko, your TechWorld admin operations assistant. ' +
  'Ask me to review the catalogue and stock quantities, check daily sales reports, ' +
  'calculate progress toward financial goals, review customer feedback, or add/update products.'

let nextId = 2

/**
 * Riko: the dedicated admin-only operations assistant.
 *
 * Protected behind AdminAuthProvider and `/api/admin/assistant`. Never shares
 * state, permissions, or UI with the public storefront chatbot.
 */
export function AdminChat({ onClose }: { onClose: () => void }) {
  const { token, profile } = useAdminAuth()
  const { refreshCatalog } = useStore()
  const [messages, setMessages] = useState<Message[]>([
    { id: 1, role: 'assistant', text: GREETING },
  ])
  const [input, setInput] = useState('')
  const [pending, setPending] = useState(false)
  const [confirmingId, setConfirmingId] = useState<string | null>(null)
  const [modeNote, setModeNote] = useState('Connected to admin store queries.')
  const [error, setError] = useState<string | null>(null)

  const panelRef = useRef<HTMLElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useFocusTrap(panelRef, true, onClose, inputRef)

  useEffect(() => {
    const list = listRef.current
    if (list) list.scrollTop = list.scrollHeight
  }, [messages, pending])

  function buildHistory(source: Message[]): ChatHistoryPayload[] {
    return source.slice(-8).map((msg) => ({
      role: msg.role,
      content: msg.text,
    }))
  }

  async function send(text: string) {
    const question = text.trim()
    if (!question || !token || pending || confirmingId) return

    setError(null)
    setInput('')
    const history = buildHistory(messages)
    setMessages((current) => [
      ...current,
      { id: nextId++, role: 'user', text: question },
    ])
    setPending(true)

    try {
      const response = await askAssistant(token, question, history)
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
        return [
          ...updated,
          {
            id: nextId++,
            role: 'assistant',
            text: response.reply,
            pendingAction: response.pending_action ?? null,
            actionResolved: null,
          },
        ]
      })
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Riko could not answer right now. Please try again.',
      )
    } finally {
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

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void send(input)
  }

  return (
    <div className="admin-chat" role="dialog" aria-modal="true" aria-label="Riko admin assistant">
      <button
        type="button"
        className="admin-chat__backdrop"
        aria-label="Close Riko"
        onClick={onClose}
      />

      <section ref={panelRef} className="admin-chat__panel" tabIndex={-1}>
        <header className="admin-chat__head">
          <span className="admin-chat__avatar admin-chat__avatar--riko">
            <RikoLogo size={28} />
          </span>
          <div className="admin-chat__title">
            <h2>Riko</h2>
            <p>
              <span className="admin-chat__live" aria-hidden="true" />
              Admin operations assistant
              {profile ? <span className="admin-chat__session">session {profile.session_id}</span> : null}
            </p>
          </div>
          <button type="button" className="admin-chat__close" onClick={onClose} aria-label="Close Riko">
            <X size={20} aria-hidden="true" />
          </button>
        </header>

        <div className="admin-chat__body" ref={listRef}>
          {messages.map((message) => (
            <div
              key={message.id}
              className={`admin-chat__msg admin-chat__msg--${message.role}`}
            >
              {message.role === 'assistant' ? (
                <span className="admin-chat__msg-icon">
                  <RikoLogo size={18} />
                </span>
              ) : null}
              <div className="admin-chat__bubble">
                {message.text.split('\n').map((line, index) => (
                  <p key={index}>{line}</p>
                ))}

                {message.pendingAction ? (
                  <div className="admin-chat__confirm">
                    <p className="admin-chat__confirm-title">Confirmation required</p>
                    <p className="admin-chat__confirm-summary">{message.pendingAction.summary}</p>
                    {message.actionResolved ? (
                      <p className="admin-chat__confirm-done">
                        {message.actionResolved === 'confirmed'
                          ? 'Confirmed and applied.'
                          : 'Cancelled — no changes made.'}
                      </p>
                    ) : (
                      <div className="admin-chat__confirm-actions">
                        <button
                          type="button"
                          className="admin-btn admin-btn--tiny admin-btn--primary"
                          disabled={confirmingId === message.pendingAction.id}
                          onClick={() =>
                            void handleDecision(message.id, message.pendingAction!.id, 'confirm')
                          }
                        >
                          <Check size={13} aria-hidden="true" />
                          {confirmingId === message.pendingAction.id ? 'Applying…' : 'Confirm & apply'}
                        </button>
                        <button
                          type="button"
                          className="admin-btn admin-btn--tiny admin-btn--ghost"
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

          {pending ? (
            <div className="admin-chat__msg admin-chat__msg--assistant">
              <span className="admin-chat__msg-icon">
                <RikoLogo size={18} />
              </span>
              <div className="admin-chat__bubble admin-chat__bubble--typing">
                <LoaderCircle className="spin" size={15} aria-hidden="true" />
                Riko is checking store records…
              </div>
            </div>
          ) : null}

          {messages.length === 1 ? (
            <div className="admin-chat__prompts">
              {QUICK_PROMPTS.map((prompt) => (
                <button key={prompt} type="button" onClick={() => void send(prompt)}>
                  {prompt}
                </button>
              ))}
            </div>
          ) : null}

          {error ? (
            <p className="admin-form-error" role="alert">
              {error}
            </p>
          ) : null}
        </div>

        <form className="admin-chat__form" onSubmit={onSubmit}>
          <input
            ref={inputRef}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder="Ask Riko about stock, daily sales, goals, feedback, or product edits…"
            aria-label="Message Riko"
            maxLength={800}
          />
          <button type="submit" disabled={pending || Boolean(confirmingId) || !input.trim()} aria-label="Send message to Riko">
            <Send size={17} aria-hidden="true" />
          </button>
        </form>

        <p className="admin-chat__note">{modeNote}</p>
      </section>
    </div>
  )
}
