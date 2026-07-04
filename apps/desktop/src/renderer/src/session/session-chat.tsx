import { useEffect, useRef, useState } from 'react'
import { Send, TerminalSquare } from 'lucide-react'
import type { ChatMessageSummary } from '../../../shared/ipc-contract'
import { MarkdownMessage } from '../chat/markdown-message'

export type ComposerMode =
  | { kind: 'live' } // in-app session: agents.send, instant
  | { kind: 'disabled'; reason: string } // terminal session without a bridge

/**
 * Origin-agnostic conversation panel: transcript bubbles + composer.
 * The composer's behavior is injected — in-app sessions send over stdin,
 * terminal sessions are read-only until the steering bridge lands.
 */
export function SessionChat({
  messages,
  streamText,
  busy,
  composer,
  onSend,
}: {
  messages: ChatMessageSummary[]
  streamText?: string
  busy?: boolean
  composer: ComposerMode
  onSend?: (text: string) => void | Promise<void>
}) {
  const [input, setInput] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight })
  }, [messages.length, streamText])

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
          if (m.role === 'tool' || m.role === 'system') return null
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
      </div>

      <div className="border-t border-hairline px-3 py-2.5">
        {composer.kind === 'disabled' ? (
          <div className="flex items-start gap-2 rounded-md border border-hairline-soft bg-surface px-3 py-2.5">
            <TerminalSquare size={13} className="mt-0.5 shrink-0 text-ink-3" />
            <p className="text-[11px] leading-relaxed text-ink-3">{composer.reason}</p>
          </div>
        ) : (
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
              placeholder="Message the session…"
              className="h-14 w-full resize-none bg-transparent px-3 py-2 text-xs text-ink outline-none"
            />
            <div className="flex items-center justify-end border-t border-hairline-soft px-2 py-1.5">
              <button
                title="Send"
                disabled={!input.trim()}
                onClick={send}
                className="rounded-md bg-clay p-1.5 text-white disabled:opacity-40"
              >
                <Send size={12} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
