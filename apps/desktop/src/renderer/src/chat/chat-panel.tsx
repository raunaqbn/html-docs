import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Bot,
  ChevronDown,
  CircleStop,
  Hammer,
  Plus,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import type {
  AgentUiEvent,
  DiscoveredSessionSummary,
  SessionSummary,
} from '../../../shared/ipc-contract'

export function ChatPanel({
  onOpenDoc,
  onClose,
}: {
  /** Open a vault doc in the editor (plan docs). */
  onOpenDoc: (docId: string) => void
  onClose: () => void
}) {
  const [sessions, setSessions] = useState<SessionSummary[]>([])
  const [discovered, setDiscovered] = useState<DiscoveredSessionSummary[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [claudeAvailable, setClaudeAvailable] = useState<boolean | null>(null)
  const [showPicker, setShowPicker] = useState(false)
  const [input, setInput] = useState('')
  /** Streaming text of the in-flight assistant turn. */
  const [streamText, setStreamText] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)

  const active = sessions.find((s) => s.localId === activeId) ?? null

  const refresh = useCallback(async () => {
    const [list, found, adapters] = await Promise.all([
      window.htmldocs.agents.list(),
      window.htmldocs.agents.listDiscovered(),
      window.htmldocs.agents.detect(),
    ])
    setSessions(list)
    setDiscovered(found)
    setClaudeAvailable(adapters.claude?.available ?? false)
    setActiveId((cur) => cur ?? list[0]?.localId ?? null)
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  useEffect(() => {
    return window.htmldocs.agents.onEvent(({ localId, event }: { localId: string; event: AgentUiEvent }) => {
      if (event.type === 'text-delta' && localId === activeId) {
        setStreamText((t) => t + event.text)
      }
      if (
        event.type === 'assistant-message' ||
        event.type === 'tool-use' ||
        event.type === 'turn-complete' ||
        event.type === 'exit'
      ) {
        if (event.type === 'assistant-message' || event.type === 'turn-complete') setStreamText('')
        void window.htmldocs.agents.list().then(setSessions)
      }
    })
  }, [activeId])

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight })
  }, [active?.messages.length, streamText])

  const sendMessage = useCallback(async () => {
    if (!activeId || !input.trim()) return
    const text = input.trim()
    setInput('')
    await window.htmldocs.agents.send(activeId, text)
    void window.htmldocs.agents.list().then(setSessions)
  }, [activeId, input])

  return (
    <aside className="flex w-[26rem] shrink-0 flex-col border-l border-border bg-muted/40">
      {/* Header: session picker */}
      <div className="flex h-10 items-center gap-1 border-b border-border px-2">
        <button
          onClick={() => setShowPicker((v) => !v)}
          className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-2 py-1 text-left text-sm font-semibold hover:bg-muted"
        >
          <Bot size={14} className="shrink-0 text-accent" />
          <span className="truncate">{active ? active.title : 'Agent chat'}</span>
          <ChevronDown size={13} className="shrink-0 text-muted-foreground" />
        </button>
        {active && (
          <span
            className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
              active.permissionMode === 'plan'
                ? 'bg-blue-100 text-blue-700'
                : 'bg-accent-soft text-accent'
            }`}
          >
            {active.permissionMode}
          </span>
        )}
        <button title="Close" className="rounded p-1 hover:bg-muted" onClick={onClose}>
          <X size={14} />
        </button>
      </div>

      {showPicker && (
        <div className="border-b border-border bg-card p-2">
          <div className="mb-1 flex gap-1">
            <button
              disabled={!claudeAvailable}
              className="flex flex-1 items-center justify-center gap-1 rounded-md bg-accent px-2 py-1.5 text-xs font-medium text-white disabled:opacity-40"
              onClick={() => {
                const title = prompt('What should the plan accomplish?')
                if (!title) return
                void window.htmldocs.agents.startPlan(title).then(({ session, planDocId }) => {
                  setShowPicker(false)
                  setActiveId(session.localId)
                  onOpenDoc(planDocId)
                  void refresh()
                })
              }}
            >
              <Sparkles size={12} /> New plan
            </button>
            <button
              disabled={!claudeAvailable}
              className="flex flex-1 items-center justify-center gap-1 rounded-md border border-border px-2 py-1.5 text-xs font-medium hover:bg-muted disabled:opacity-40"
              onClick={() => {
                void window.htmldocs.agents
                  .start({ adapter: 'claude', permissionMode: 'default' })
                  .then((s) => {
                    setShowPicker(false)
                    setActiveId(s.localId)
                    void refresh()
                  })
              }}
            >
              <Plus size={12} /> New chat
            </button>
          </div>
          {claudeAvailable === false && (
            <p className="px-1 py-1 text-[11px] text-red-600">
              claude CLI not found — install Claude Code to use agent chat.
            </p>
          )}
          {sessions.map((s) => (
            <div key={s.localId} className="group flex items-center">
              <button
                onClick={() => {
                  setActiveId(s.localId)
                  setShowPicker(false)
                }}
                className={`min-w-0 flex-1 truncate rounded-md px-2 py-1 text-left text-xs ${
                  s.localId === activeId ? 'bg-accent-soft' : 'hover:bg-muted'
                }`}
              >
                {s.title}
                <span className="ml-1 text-[10px] text-muted-foreground">
                  {s.running ? (s.busy ? '· working' : '· idle') : '· stopped'}
                </span>
              </button>
              <button
                title="Delete session"
                className="hidden rounded p-1 hover:bg-muted group-hover:block"
                onClick={() => {
                  void window.htmldocs.agents.remove(s.localId).then(() => {
                    if (activeId === s.localId) setActiveId(null)
                    void refresh()
                  })
                }}
              >
                <Trash2 size={11} />
              </button>
            </div>
          ))}
          {discovered.length > 0 && (
            <>
              <div className="mt-2 px-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                Other sessions in this vault
              </div>
              {discovered.slice(0, 8).map((d) => (
                <button
                  key={d.sessionId}
                  className="block w-full truncate rounded-md px-2 py-1 text-left text-xs text-muted-foreground hover:bg-muted"
                  title="Resume inside the app"
                  onClick={() => {
                    void window.htmldocs.agents.resumeDiscovered(d.sessionId).then((s) => {
                      setShowPicker(false)
                      setActiveId(s.localId)
                      void refresh()
                    })
                  }}
                >
                  ⟳ {d.preview}
                </button>
              ))}
            </>
          )}
        </div>
      )}

      {/* Plan bar */}
      {active?.planDocId && (
        <div className="flex items-center gap-2 border-b border-border bg-blue-50/60 px-3 py-2">
          <button
            className="truncate text-xs text-blue-800 underline-offset-2 hover:underline"
            onClick={() => onOpenDoc(active.planDocId!)}
          >
            Open plan document
          </button>
          <div className="flex-1" />
          {!active.planSubmitted ? (
            <button
              className="rounded-md bg-blue-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-700"
              onClick={() => {
                if (confirm('Submit the plan? The agent leaves plan mode and starts executing.')) {
                  void window.htmldocs.agents.submitPlan(active.localId).then(refresh)
                }
              }}
            >
              Submit plan ▸
            </button>
          ) : (
            <span className="text-[11px] font-medium text-blue-700">executing</span>
          )}
        </div>
      )}

      {/* Transcript */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-3">
        {!active && (
          <p className="px-2 py-6 text-center text-xs text-muted-foreground">
            Start a chat or a plan session to talk to Claude Code about the
            documents in this vault.
          </p>
        )}
        {active?.messages.map((m, i) => {
          if (m.role === 'tool') {
            return (
              <div
                key={i}
                className="mb-1 flex items-center gap-1.5 px-1 text-[11px] text-muted-foreground"
              >
                <Hammer size={10} className="shrink-0" />
                <span className="font-medium">{m.toolName}</span>
                <span className="truncate">{m.text}</span>
              </div>
            )
          }
          return (
            <div
              key={i}
              className={`mb-2 max-w-[92%] whitespace-pre-wrap rounded-lg px-3 py-2 text-xs leading-relaxed ${
                m.role === 'user'
                  ? 'ml-auto bg-accent text-white'
                  : 'border border-border bg-card'
              }`}
            >
              {m.text}
            </div>
          )
        })}
        {streamText && (
          <div className="mb-2 max-w-[92%] whitespace-pre-wrap rounded-lg border border-border bg-card px-3 py-2 text-xs leading-relaxed opacity-80">
            {streamText}
          </div>
        )}
        {active?.busy && !streamText && (
          <div className="px-2 text-[11px] text-muted-foreground">thinking…</div>
        )}
      </div>

      {/* Composer */}
      {active && (
        <div className="border-t border-border p-2">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                void sendMessage()
              }
            }}
            placeholder={
              active.planDocId
                ? 'Discuss the plan… (unresolved comments are included automatically)'
                : 'Message the agent…'
            }
            className="h-16 w-full resize-none rounded-md border border-border bg-card p-2 text-xs outline-none"
          />
          <div className="mt-1 flex items-center justify-between">
            <select
              value={active.permissionMode}
              onChange={(e) =>
                void window.htmldocs.agents
                  .setPermissionMode(active.localId, e.target.value as never)
                  .then(refresh)
              }
              className="rounded border border-border bg-card px-1 py-0.5 text-[11px] text-muted-foreground"
            >
              <option value="plan">plan</option>
              <option value="default">default</option>
              <option value="acceptEdits">acceptEdits</option>
            </select>
            <div className="flex gap-1">
              {active.busy && (
                <button
                  title="Interrupt"
                  className="rounded-md border border-border p-1.5 hover:bg-muted"
                  onClick={() => void window.htmldocs.agents.interrupt(active.localId)}
                >
                  <CircleStop size={13} />
                </button>
              )}
              <button
                title="Send"
                disabled={!input.trim()}
                className="rounded-md bg-accent p-1.5 text-white disabled:opacity-40"
                onClick={() => void sendMessage()}
              >
                <Send size={13} />
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  )
}
