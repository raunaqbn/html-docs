import { useEffect, useRef, useState } from 'react'
import {
  Check,
  CheckCircle2,
  Clock3,
  ImagePlus,
  Loader2,
  Paperclip,
  Send,
  Sparkles,
  TerminalSquare,
  X,
} from 'lucide-react'
import type {
  AgentImageInput,
  ChatMessageSummary,
  SteeringMessage,
} from '../../../shared/ipc-contract'
import { MarkdownMessage } from '../chat/markdown-message'

/** Read an image File into the base64 content-block shape the agent expects. */
function fileToImage(file: File): Promise<AgentImageInput> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(reader.error)
    reader.onload = () => {
      const result = String(reader.result)
      const data = result.slice(result.indexOf(',') + 1)
      resolve({ name: file.name || 'image.png', mediaType: file.type || 'image/png', data })
    }
    reader.readAsDataURL(file)
  })
}

export type ComposerMode =
  | { kind: 'live' } // in-app session: agents.send, instant
  | { kind: 'steering' } // terminal session with hooks, mid-turn: queued → delivered
  | { kind: 'forkOnSend' } // idle terminal session: sending continues it in-app (fork)
  | { kind: 'disabled'; reason: string } // terminal session without a bridge

/** Generative-UI plan controls surfaced in the conversation pane — the same
 *  Approve / Refine affordances the agent embeds in the plan doc, mirrored
 *  here so the right rail is actionable without scrolling the stage. */
export type PlanActions = {
  onApprove: () => void
  onRefine: (text: string) => void
  /** Refine suggestions lifted from the plan doc's data-hd-action buttons. */
  suggestions: Array<{ label: string; text: string }>
  submitted: boolean
  /** True while the very first draft is still being written. */
  drafting: boolean
  /** Approval is safe only after a real plan document has replaced the scaffold. */
  ready: boolean
}

/** A quick-reply option the agent embedded via an hd-options comment. */
type HdOption = { label: string; action: 'approve' | 'new-plan' | 'message'; text?: string }

const HD_OPTIONS_RE = /<!--\s*hd-options\s*(\[[\s\S]*?\])\s*-->/

/** Split an assistant message into its display text and any quick-reply
 *  options the agent appended as an hd-options HTML comment. */
function parseHdOptions(text: string): { text: string; options: HdOption[] } {
  const m = text.match(HD_OPTIONS_RE)
  if (!m) return { text, options: [] }
  let options: HdOption[] = []
  try {
    const parsed = JSON.parse(m[1])
    if (Array.isArray(parsed)) {
      options = parsed
        .filter(
          (o: any) =>
            o &&
            typeof o.label === 'string' &&
            ['approve', 'new-plan', 'message'].includes(o.action),
        )
        .slice(0, 4)
        .map((o: any) => ({
          label: String(o.label).slice(0, 40),
          action: o.action,
          ...(typeof o.text === 'string' ? { text: o.text } : {}),
        }))
    }
  } catch {
    // malformed JSON — hide the comment, render no chips
  }
  return { text: text.replace(HD_OPTIONS_RE, '').trimEnd(), options }
}

/** Quick-reply chips under the latest assistant message. A chip whose action
 *  has no wired handler is hidden rather than dead. */
function HdOptionChips({
  options,
  onApprove,
  onNewPlan,
  onMessage,
}: {
  options: HdOption[]
  onApprove?: () => void
  onNewPlan?: () => void
  onMessage?: (text: string) => void
}) {
  const actionable = options.filter((o) =>
    o.action === 'approve' ? !!onApprove : o.action === 'new-plan' ? !!onNewPlan : !!onMessage,
  )
  if (actionable.length === 0) return null
  return (
    <div className="mt-1.5 flex flex-wrap gap-1.5">
      {actionable.map((o, i) => (
        <button
          key={i}
          title={o.action === 'message' ? (o.text ?? o.label) : o.action}
          onClick={() => {
            if (o.action === 'approve') onApprove!()
            else if (o.action === 'new-plan') onNewPlan!()
            else onMessage!(o.text ?? o.label)
          }}
          className={
            i === 0
              ? 'rounded-full bg-clay px-3 py-1.5 text-[11px] font-bold text-white shadow-[0_1px_6px_rgba(188,91,60,0.3)] hover:opacity-90'
              : 'rounded-full border border-hairline bg-card px-3 py-1.5 text-[11px] font-semibold text-ink-2 hover:border-clay hover:text-clay'
          }
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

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
  planActions,
  onNewPlan,
}: {
  messages: ChatMessageSummary[]
  steering?: SteeringMessage[]
  streamText?: string
  busy?: boolean
  composer: ComposerMode
  onSend?: (text: string, images?: AgentImageInput[]) => void | Promise<void>
  /** When present (unsubmitted plan session), renders the Approve / Refine bar. */
  planActions?: PlanActions | null
  /** Open the next plan round (wired to hd-options "new-plan" chips). */
  onNewPlan?: () => void
}) {
  const [input, setInput] = useState('')
  const [attachments, setAttachments] = useState<AgentImageInput[]>([])
  const fileRef = useRef<HTMLInputElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  // Images are only meaningful for the live in-app composer (stdin content
  // blocks); steering/fork paths are text-only.
  const canAttach = composer.kind === 'live'

  const addFiles = async (files: FileList | File[]) => {
    const imgs = await Promise.all(
      [...files].filter((f) => f.type.startsWith('image/')).map(fileToImage),
    )
    if (imgs.length) setAttachments((a) => [...a, ...imgs])
  }

  const deliveredCount = steering.filter((s) => s.delivered).length
  const visibleSteering = steering
  const lastAssistantIdx = messages.map((m) => m.role).lastIndexOf('assistant')

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight })
  }, [messages.length, streamText, deliveredCount, steering.length])

  const send = () => {
    const text = input.trim()
    if (composer.kind === 'disabled') return
    if (!text && attachments.length === 0) return
    const imgs = attachments
    setInput('')
    setAttachments([])
    void onSend?.(text, imgs.length ? imgs : undefined)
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
                  <>
                    {m.attachments && m.attachments.length > 0 && (
                      <div className="mb-1.5 flex flex-wrap gap-1">
                        {m.attachments.map((name, j) => (
                          <span
                            key={j}
                            className="flex items-center gap-1 rounded border border-clay/25 bg-card/60 px-1.5 py-0.5 text-[10px] font-medium text-clay"
                          >
                            <Paperclip size={9} /> {name}
                          </span>
                        ))}
                      </div>
                    )}
                    {m.text && <span className="whitespace-pre-wrap">{m.text}</span>}
                  </>
                ) : (
                  <MarkdownMessage text={parseHdOptions(m.text).text} />
                )}
              </div>
              {/* Agent-generated quick replies — only on the latest assistant
                  message while idle, so stale decision chips never linger. */}
              {!isUser && i === lastAssistantIdx && !busy && (
                <HdOptionChips
                  options={parseHdOptions(m.text).options}
                  onApprove={planActions && planActions.ready && !planActions.submitted ? planActions.onApprove : undefined}
                  onNewPlan={onNewPlan}
                  onMessage={onSend ? (t) => void onSend(t) : undefined}
                />
              )}
            </div>
          )
        })}
        {streamText && (
          <div className="mb-2.5 rounded-lg border border-hairline-soft bg-surface px-3 py-2 text-xs leading-relaxed text-ink-2 opacity-80">
            <MarkdownMessage text={streamText} />
          </div>
        )}
        {busy &&
          !streamText &&
          (planActions?.drafting ? (
            <div className="hd-drafting mb-1 flex items-center gap-2 rounded-md border border-clay/20 px-2.5 py-2 text-[11.5px] font-semibold text-clay">
              <Loader2 size={14} className="animate-spin" />
              <span>
                Drafting the plan<span className="hd-ellipsis" />
              </span>
            </div>
          ) : !planActions?.ready ? (
            <div className="rounded-md border border-clay/20 bg-clay-soft/30 px-3 py-2 text-[11px] leading-relaxed text-ink-2">
              <b className="text-clay">Drafting the plan.</b> Approval unlocks once the plan document is populated and ready to review.
            </div>
          ) : (
            <div className="flex items-center gap-1.5 px-1 text-[11px] text-ink-3">
              <Loader2 size={12} className="animate-spin text-clay" />
              working…
            </div>
          ))}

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

      {/* Generative-UI plan controls — mirrors the plan doc's own buttons. */}
      {planActions && (
        <div className="border-t border-hairline bg-clay-soft/30 px-3 py-2.5">
          {planActions.submitted ? (
            <div className="flex items-center gap-1.5 rounded-md border border-moss/40 bg-moss/10 px-3 py-2 text-[11px] font-semibold text-moss">
              <CheckCircle2 size={13} /> Plan approved — the agent is executing it
            </div>
          ) : (
            <>
              <div className="mb-1.5 flex items-center gap-1 text-[9px] font-bold uppercase tracking-[0.12em] text-ink-3">
                <Sparkles size={9} className="text-clay" /> Plan actions
              </div>
              <button
                onClick={planActions.onApprove}
                title="Approve the plan — the agent leaves plan mode and executes it"
                className="mb-2 flex w-full items-center justify-center gap-1.5 rounded-md bg-accent px-3 py-2 text-[12px] font-bold text-accent-foreground shadow-[0_2px_10px_rgba(255,216,77,0.35)] hover:opacity-90"
              >
                Approve &amp; run this plan ▸
              </button>
              {planActions.suggestions.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {planActions.suggestions.map((s) => (
                    <button
                      key={s.text}
                      onClick={() => planActions.onRefine(s.text)}
                      title={s.text}
                      className="rounded-full border border-hairline bg-card px-2.5 py-1 text-[10.5px] font-medium text-ink-2 hover:border-clay hover:text-clay"
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      <div className="border-t border-hairline px-3 py-2.5">
        {composer.kind === 'disabled' ? (
          <div className="flex items-start gap-2 rounded-md border border-hairline-soft bg-surface px-3 py-2.5">
            <TerminalSquare size={13} className="mt-0.5 shrink-0 text-ink-3" />
            <p className="text-[11px] leading-relaxed text-ink-3">{composer.reason}</p>
          </div>
        ) : (
          <>
            <div
              className="rounded-lg border-[1.5px] border-clay bg-card shadow-[0_2px_12px_rgba(255,216,77,0.14)]"
              onDragOver={canAttach ? (e) => e.preventDefault() : undefined}
              onDrop={
                canAttach
                  ? (e) => {
                      if (e.dataTransfer.files.length) {
                        e.preventDefault()
                        void addFiles(e.dataTransfer.files)
                      }
                    }
                  : undefined
              }
            >
              {attachments.length > 0 && (
                <div className="flex flex-wrap gap-2 border-b border-hairline-soft px-2.5 pb-2 pt-2.5">
                  {attachments.map((img, i) => (
                    <div key={i} className="group relative">
                      <img
                        src={`data:${img.mediaType};base64,${img.data}`}
                        alt={img.name}
                        className="h-12 w-12 rounded-md border border-hairline object-cover"
                      />
                      <button
                        title="Remove"
                        onClick={() => setAttachments((a) => a.filter((_, j) => j !== i))}
                        className="absolute -right-1.5 -top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-chrome text-chrome-foreground shadow"
                      >
                        <X size={9} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onPaste={
                  canAttach
                    ? (e) => {
                        const files = [...e.clipboardData.items]
                          .filter((it) => it.kind === 'file' && it.type.startsWith('image/'))
                          .map((it) => it.getAsFile())
                          .filter((f): f is File => !!f)
                        if (files.length) {
                          e.preventDefault()
                          void addFiles(files)
                        }
                      }
                    : undefined
                }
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
                      : 'Message the session — paste or attach a screenshot…'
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
                ) : canAttach ? (
                  <>
                    <input
                      ref={fileRef}
                      type="file"
                      accept="image/*"
                      multiple
                      hidden
                      onChange={(e) => {
                        if (e.target.files?.length) void addFiles(e.target.files)
                        e.target.value = ''
                      }}
                    />
                    <button
                      title="Attach a screenshot or image"
                      onClick={() => fileRef.current?.click()}
                      className="flex items-center gap-1 rounded px-1.5 py-1 text-[10px] font-medium text-ink-3 hover:bg-surface hover:text-clay"
                    >
                      <ImagePlus size={12} /> image
                    </button>
                  </>
                ) : (
                  <span />
                )}
                {composer.kind === 'forkOnSend' ? (
                  <button
                    title="Fork this session into the app and send"
                    disabled={!input.trim()}
                    onClick={send}
                    className="shrink-0 rounded-md bg-accent px-2.5 py-1.5 text-[10.5px] font-bold text-accent-foreground disabled:opacity-40"
                  >
                    Send &amp; continue in app
                  </button>
                ) : (
                  <button
                    title="Send"
                    disabled={!input.trim() && attachments.length === 0}
                    onClick={send}
                    className="rounded-md bg-accent p-1.5 text-accent-foreground disabled:opacity-40"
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
