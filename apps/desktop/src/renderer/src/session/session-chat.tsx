import { useEffect, useRef, useState } from 'react'
import { Check, Clock3, Send, TerminalSquare } from 'lucide-react'
import type { ChatMessageSummary, SteeringMessage } from '../../../shared/ipc-contract'
import { MarkdownMessage } from '../chat/markdown-message'

export type ComposerMode =
  | { kind: 'live' } // in-app session: agents.send, instant
  | { kind: 'steering' } // terminal session with hooks, mid-turn: queued → delivered
  | { kind: 'forkOnSend' } // idle terminal session: sending continues it in-app (fork)
  | { kind: 'disabled'; reason: string } // terminal session without a bridge

/**
 * Origin-agnostic conversation panel: transcript bubbles + composer.
 * In-app sessions send over stdin (instant); terminal sessions with canvas
 * hooks send via the local steering file (delivered at the agent's next
 * hook execution — honest queued/delivered chips, never faked).
 */
export function SessionChat({
  messages,
  steering = [],
  streamText,
  busy,
  composer,
  onSend,
}: {
  messages: ChatMessageSummary[]
  steering?: SteeringMessage[]
  streamText?: string
  busy?: boolean
  composer: ComposerMode
  onSend?: (text: string) => void | Promise<void>
}) {
  const [input, setInput] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)

  const deliveredCount = steering.filter((s) => s.delivered).length
  const visibleSteering = steering

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight })
  }, [messages.length, streamText, deliveredCount, steering.length])

  const send = () => {
    const text = input.trim()
    if (!text || composer.kind === 'disabled') return
    setInput('')
    void onSend?.(text)
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {messages.length === 0 && (
          <p className="py-6 text-center text-xs italic text-ink-3">
            The conversation appears here.
          </p>
        )}
        {messages.map((m, i) => {
          if (m.role === 'tool') return null
          if (m.role === 'system') {
            return (
              <div
                key={i}
                className="mb-2.5 whitespace-pre-wrap rounded-md border border-clay/30 bg-clay-soft/40 px-3 py-2 text-[11px] leading-relaxed text-ink-2"
              >
                {m.text}
              </div>
            )
          }
          const isUser = m.role === 'user'
          return (
            <div key={i} className="mb-2.5">
              <div
                className={`mb-0.5 text-[9px] font-bold uppercase tracking-[0.1em] ${
                  isUser ? 'text-clay' : 'text-ink-3'
                }`}
              >
                {isUser ? 'You' : 'Claude'}
              </div>
              <div
                className={`rounded-lg border px-3 py-2 text-xs leading-relaxed ${
                  isUser
                    ? 'border-clay/20 bg-clay-soft text-ink'
                    : 'border-hairline-soft bg-surface text-ink-2'
                }`}
              >
                {isUser ? (
                  <span className="whitespace-pre-wrap">{m.text}</span>
                ) : (
                  <MarkdownMessage text={m.text} />
                )}
              </div>
            </div>
          )
        })}
        {streamText && (
          <div className="mb-2.5 rounded-lg border border-hairline-soft bg-surface px-3 py-2 text-xs leading-relaxed text-ink-2 opacity-80">
            <MarkdownMessage text={streamText} />
          </div>
        )}
        {busy && !streamText && <div className="px-1 text-[11px] text-ink-3">working…</div>}

        {/* Steering messages, honest about delivery: queued until a hook
            actually consumed them (id lands in the session's seen set). */}
        {visibleSteering.map((s) => (
          <div key={s.id} className="mb-2.5">
            <div className="mb-0.5 flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.1em] text-clay">
              You (steering)
              {s.delivered ? (
                <span className="flex items-center gap-0.5 rounded-full border border-moss/40 px-1.5 py-px font-semibold normal-case tracking-normal text-moss">
                  <Check size={8} /> delivered
                </span>
              ) : (
                <span className="flex items-center gap-0.5 rounded-full border border-hairline px-1.5 py-px font-semibold normal-case tracking-normal text-ink-3">
                  <Clock3 size={8} /> queued
                </span>
              )}
            </div>
            <div
              className={`rounded-lg border px-3 py-2 text-xs leading-relaxed text-ink ${
                s.delivered
                  ? 'border-clay/20 bg-clay-soft'
                  : 'border-dashed border-clay/40 bg-clay-soft/50'
              }`}
            >
              <span className="whitespace-pre-wrap">{s.text}</span>
            </div>
          </div>
        ))}
      </div>

      <div className="border-t border-hairline px-3 py-2.5">
        {composer.kind === 'disabled' ? (
          <div className="flex items-start gap-2 rounded-md border border-hairline-soft bg-surface px-3 py-2.5">
            <TerminalSquare size={13} className="mt-0.5 shrink-0 text-ink-3" />
            <p className="text-[11px] leading-relaxed text-ink-3">{composer.reason}</p>
          </div>
        ) : (
          <>
            <div className="rounded-lg border-[1.5px] border-clay bg-white shadow-[0_2px_12px_rgba(188,91,60,0.1)]">
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    send()
                  }
                }}
                placeholder={
                  composer.kind === 'steering'
                    ? 'Steer the session…'
                    : composer.kind === 'forkOnSend'
                      ? 'Continue the conversation…'
                      : 'Message the session…'
                }
                className="h-14 w-full resize-none bg-transparent px-3 py-2 text-xs text-ink outline-none"
              />
              <div className="flex items-center justify-between border-t border-hairline-soft px-2 py-1.5">
                {composer.kind === 'steering' ? (
                  <span className="flex items-center gap-1 text-[9.5px] text-ink-3">
                    <Check size={9} className="text-moss" />
                    delivers between tool calls while the session works
                  </span>
                ) : composer.kind === 'forkOnSend' ? (
                  <span className="text-[9.5px] text-ink-3">
                    session is idle in your terminal — sending continues it here as a fork; the
                    terminal keeps its own copy
                  </span>
                ) : (
                  <span />
                )}
                {composer.kind === 'forkOnSend' ? (
                  <button
                    title="Fork this session into the app and send"
                    disabled={!input.trim()}
                    onClick={send}
                    className="shrink-0 rounded-md bg-clay px-2.5 py-1.5 text-[10.5px] font-bold text-white disabled:opacity-40"
                  >
                    Send &amp; continue in app
                  </button>
                ) : (
                  <button
                    title="Send"
                    disabled={!input.trim()}
                    onClick={send}
                    className="rounded-md bg-clay p-1.5 text-white disabled:opacity-40"
                  >
                    <Send size={12} />
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
