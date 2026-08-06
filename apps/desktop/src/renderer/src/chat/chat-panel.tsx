import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Bot,
  ChevronDown,
  CircleStop,
  FileText,
  Hammer,
  Plug,
  Plus,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import type {
  AgentUiEvent,
  AiProviderConfig,
  DiscoveredSessionSummary,
  SessionSummary,
} from '../../../shared/ipc-contract'
import { MarkdownMessage } from './markdown-message'

/** Models offered for new sessions — passed to `claude --model`. */
const MODELS: Array<{ value: string | null; label: string }> = [
  { value: null, label: 'default model' },
  { value: 'opus', label: 'Opus' },
  { value: 'sonnet', label: 'Sonnet' },
  { value: 'haiku', label: 'Haiku' },
]

export interface DocsmithRequest {
  docId: string
  docTitle: string
  /** Bumped by the caller so repeat clicks re-trigger the effect. */
  nonce: number
}

export function ChatPanel({
  docsmithRequest,
  onOpenDoc,
  onClose,
}: {
  /** Set by the editor's Docsmith button: bind/activate a session for a doc. */
  docsmithRequest: DocsmithRequest | null
  onOpenDoc: (docId: string) => void
  onClose: () => void
}) {
  const [sessions, setSessions] = useState<SessionSummary[]>([])
  const [discovered, setDiscovered] = useState<DiscoveredSessionSummary[]>([])
  const [adapters, setAdapters] = useState<Record<string, { available: boolean; version?: string }>>({})
  const [provider, setProvider] = useState<AiProviderConfig | null>(null)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [view, setView] = useState<'chat' | 'agents'>('chat')
  const [showPicker, setShowPicker] = useState(false)
  const [input, setInput] = useState('')
  const [model, setModel] = useState<string | null>(null)
  /** Non-null = inline plan-title input open (window.prompt is unsupported
   *  in Electron). */
  const [planTitle, setPlanTitle] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)
  const [streamText, setStreamText] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)

  const claudeAvailable = adapters.claude?.available ?? null
  const defaultAdapter = provider?.id === 'claude' ? 'claude' : 'openai-compatible'
  const defaultAgentAvailable = adapters[defaultAdapter]?.available ?? null
  const active = sessions.find((s) => s.localId === activeId) ?? null

  const refresh = useCallback(async () => {
    const [list, found, det] = await Promise.all([
      window.htmldocs.agents.list(),
      window.htmldocs.agents.listDiscovered(),
      window.htmldocs.agents.detect(),
    ])
    setSessions(list)
    setDiscovered(found)
    setAdapters(det)
    setActiveId((cur) => cur ?? list[0]?.localId ?? null)
  }, [])

  useEffect(() => {
    void refresh()
    void window.htmldocs.agents.providerConfig().then(setProvider)
  }, [refresh])

  // Docsmith: activate (or create) the doc-bound session for the request.
  useEffect(() => {
    if (!docsmithRequest) return
    void (async () => {
      const [list, currentProvider] = await Promise.all([
        window.htmldocs.agents.list(),
        window.htmldocs.agents.providerConfig(),
      ])
      setProvider(currentProvider)
      const desiredAdapter = currentProvider.id === 'claude' ? 'claude' : 'openai-compatible'
      const existing = list.find(
        (s) => s.kind === 'doc' && s.planDocId === docsmithRequest.docId && s.adapter === desiredAdapter,
      )
      if (existing) {
        setActiveId(existing.localId)
        setSessions(list)
        setView('chat')
        return
      }
      setStarting(true)
      try {
        const s = await window.htmldocs.agents.startDocChat(
          docsmithRequest.docId,
          currentProvider.id === 'claude' ? model : null,
        )
        setActiveId(s.localId)
        setView('chat')
        await refresh()
      } finally {
        setStarting(false)
      }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docsmithRequest?.nonce])

  useEffect(() => {
    return window.htmldocs.agents.onEvent(
      ({ localId, event }: { localId: string; event: AgentUiEvent }) => {
        if (event.type === 'text-delta' && localId === activeId) {
          setStreamText((t) => t + event.text)
        }
        if (
          event.type === 'assistant-message' ||
          event.type === 'tool-use' ||
          event.type === 'turn-complete' ||
          event.type === 'exit'
        ) {
          if (event.type === 'assistant-message' || event.type === 'turn-complete')
            setStreamText('')
          void window.htmldocs.agents.list().then(setSessions)
        }
      },
    )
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

  const startPlan = useCallback(
    async (title: string) => {
      setStarting(true)
      try {
        const { session, planDocId } = await window.htmldocs.agents.startPlan(title, model)
        setPlanTitle(null)
        setShowPicker(false)
        setActiveId(session.localId)
        setView('chat')
        onOpenDoc(planDocId)
        await refresh()
      } finally {
        setStarting(false)
      }
    },
    [onOpenDoc, refresh, model],
  )

  const startChat = useCallback(async () => {
    setStarting(true)
    try {
      const s = await window.htmldocs.agents.start({
        adapter: defaultAdapter,
        permissionMode: 'default',
        model: defaultAdapter === 'claude' ? model : null,
      })
      setShowPicker(false)
      setActiveId(s.localId)
      setView('chat')
      await refresh()
    } finally {
      setStarting(false)
    }
  }, [defaultAdapter, refresh, model])

  const modelSelect = (
    <select
      value={model ?? ''}
      onChange={(e) => setModel(e.target.value || null)}
      title="Model for new sessions"
      className="rounded border border-border bg-card px-1 py-0.5 text-[11px] text-muted-foreground"
    >
      {MODELS.map((m) => (
        <option key={m.label} value={m.value ?? ''}>
          {m.label}
        </option>
      ))}
    </select>
  )

  const planTitleInput =
    planTitle !== null ? (
      <div className="mb-1 rounded-md border border-border bg-card p-2">
        <input
          autoFocus
          value={planTitle}
          onChange={(e) => setPlanTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && planTitle.trim() && !starting) void startPlan(planTitle.trim())
            if (e.key === 'Escape') setPlanTitle(null)
          }}
          placeholder="What should the plan accomplish?"
          className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs outline-none"
        />
        <div className="mt-1 flex items-center justify-between">
          {modelSelect}
          <div className="flex gap-2">
            <button
              className="rounded px-2 py-1 text-[11px] text-muted-foreground hover:bg-muted"
              onClick={() => setPlanTitle(null)}
            >
              Cancel
            </button>
            <button
              disabled={!planTitle.trim() || starting}
              className="rounded bg-accent px-2 py-1 text-[11px] font-medium text-accent-foreground disabled:opacity-50"
              onClick={() => void startPlan(planTitle.trim())}
            >
              {starting ? 'Starting…' : 'Start plan'}
            </button>
          </div>
        </div>
      </div>
    ) : null

  const startButtons = (
    <div className="flex flex-col gap-2">
      <button
        disabled={!claudeAvailable || starting}
        className="flex items-center justify-center gap-1.5 rounded-md bg-accent px-3 py-2 text-xs font-medium text-accent-foreground disabled:opacity-40"
        onClick={() => setPlanTitle('')}
      >
        <Sparkles size={13} /> New plan — iterate on a plan doc, then submit
      </button>
      <button
        disabled={!defaultAgentAvailable || starting}
        className="flex items-center justify-center gap-1.5 rounded-md border border-border px-3 py-2 text-xs font-medium hover:bg-muted disabled:opacity-40"
        onClick={() => void startChat()}
      >
        <Plus size={13} /> {starting ? 'Starting…' : `New ${provider?.id === 'meta-muse' ? 'Muse' : ''} chat`}
      </button>
      <div className="flex justify-center">{modelSelect}</div>
    </div>
  )

  return (
    <aside className="flex w-[26rem] shrink-0 flex-col border-l border-border bg-muted/40">
      {/* Header */}
      <div className="flex h-10 items-center gap-1 border-b border-border px-2">
        <button
          onClick={() => setShowPicker((v) => !v)}
          className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-2 py-1 text-left text-sm font-semibold hover:bg-muted"
        >
          <Bot size={14} className="shrink-0 text-clay" />
          <span className="truncate">{active ? active.title : 'Agent chat'}</span>
          <ChevronDown size={13} className="shrink-0 text-muted-foreground" />
        </button>
        {active && (
          <span className="rounded bg-accent-soft px-1.5 py-0.5 text-[10px] font-medium text-clay">
            {active.model ?? active.permissionMode}
          </span>
        )}
        <button
          title="Connected agents"
          className={`rounded p-1 hover:bg-muted ${view === 'agents' ? 'bg-muted' : ''}`}
          onClick={() => setView((v) => (v === 'agents' ? 'chat' : 'agents'))}
        >
          <Plug size={14} />
        </button>
        <button title="Close" className="rounded p-1 hover:bg-muted" onClick={onClose}>
          <X size={14} />
        </button>
      </div>

      {showPicker && view === 'chat' && (
        <div className="border-b border-border bg-card p-2">
          <div className="mb-1 flex gap-1">
            <button
              disabled={!claudeAvailable || starting}
              className="flex flex-1 items-center justify-center gap-1 rounded-md bg-accent px-2 py-1.5 text-xs font-medium text-accent-foreground disabled:opacity-40"
              onClick={() => setPlanTitle('')}
            >
              <Sparkles size={12} /> New plan
            </button>
            <button
              disabled={!defaultAgentAvailable || starting}
              className="flex flex-1 items-center justify-center gap-1 rounded-md border border-border px-2 py-1.5 text-xs font-medium hover:bg-muted disabled:opacity-40"
              onClick={() => void startChat()}
            >
              <Plus size={12} /> New chat
            </button>
            {modelSelect}
          </div>
          {planTitleInput}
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
        </div>
      )}

      {view === 'agents' ? (
        <AgentsView
          adapters={adapters}
          sessions={sessions}
          discovered={discovered}
          onActivate={(localId) => {
            setActiveId(localId)
            setView('chat')
          }}
          onResumeDiscovered={(sessionId) => {
            void window.htmldocs.agents.resumeDiscovered(sessionId).then((s) => {
              setActiveId(s.localId)
              setView('chat')
              void refresh()
            })
          }}
          onStop={(localId) => void window.htmldocs.agents.stop(localId).then(refresh)}
          onRemove={(localId) => {
            void window.htmldocs.agents.remove(localId).then(() => {
              if (activeId === localId) setActiveId(null)
              void refresh()
            })
          }}
        />
      ) : (
        <>
          {/* Doc binding bar */}
          {active?.planDocId && active.kind === 'plan' && (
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
                    if (
                      confirm('Submit the plan? The agent leaves plan mode and starts executing.')
                    ) {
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
          {active?.planDocId && active.kind === 'doc' && (
            <div className="flex items-center gap-1.5 border-b border-border bg-accent-soft/40 px-3 py-1.5">
              <FileText size={12} className="text-clay" />
              <button
                className="truncate text-xs text-clay underline-offset-2 hover:underline"
                onClick={() => onOpenDoc(active.planDocId!)}
              >
                {active.title.replace(/^Docsmith: /, '')}
              </button>
            </div>
          )}

          {/* Transcript */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto p-3">
            {!active && (
              <div className="px-2 py-6">
                <p className="mb-4 text-center text-xs text-muted-foreground">
                  {provider?.id === 'meta-muse'
                    ? 'Muse Spark is the default assistant. Open a document and choose Docsmith to give it document-scoped read and edit tools.'
                    : 'Start a conversation with the configured agent, or open a document to use Docsmith.'}
                </p>
                {defaultAgentAvailable === false && (
                  <p className="mb-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-center text-[11px] text-red-700">
                    {defaultAdapter === 'openai-compatible'
                      ? 'API key not found — add it in Settings, then reopen this panel.'
                      : 'claude CLI not found — install Claude Code first, then reopen this panel.'}
                  </p>
                )}
                {planTitle === null ? startButtons : planTitleInput}
              </div>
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
                  className={`mb-2 max-w-[92%] rounded-lg px-3 py-2 text-xs leading-relaxed ${
                    m.role === 'user'
                      ? 'ml-auto whitespace-pre-wrap bg-accent text-accent-foreground'
                      : 'border border-border bg-card'
                  }`}
                >
                  {m.role === 'user' ? m.text : <MarkdownMessage text={m.text} />}
                </div>
              )
            })}
            {streamText && (
              <div className="mb-2 max-w-[92%] rounded-lg border border-border bg-card px-3 py-2 text-xs leading-relaxed opacity-80">
                <MarkdownMessage text={streamText} />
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
                    ? 'Discuss the document… (unresolved comments are included automatically)'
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
                    className="rounded-md bg-accent p-1.5 text-accent-foreground disabled:opacity-40"
                    onClick={() => void sendMessage()}
                  >
                    <Send size={13} />
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </aside>
  )
}

function AgentsView({
  adapters,
  sessions,
  discovered,
  onActivate,
  onResumeDiscovered,
  onStop,
  onRemove,
}: {
  adapters: Record<string, { available: boolean; version?: string }>
  sessions: SessionSummary[]
  discovered: DiscoveredSessionSummary[]
  onActivate: (localId: string) => void
  onResumeDiscovered: (sessionId: string) => void
  onStop: (localId: string) => void
  onRemove: (localId: string) => void
}) {
  return (
    <div className="flex-1 overflow-y-auto p-3">
      <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        Agents on this Mac
      </h3>
      {(['claude', 'codex', 'pi'] as const).map((id) => {
        const a = adapters[id]
        return (
          <div
            key={id}
            className="mb-1.5 flex items-center gap-2 rounded-md border border-border bg-card px-3 py-2"
          >
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${a?.available ? 'bg-green-500' : 'bg-gray-300'}`}
            />
            <span className="text-xs font-medium capitalize">
              {id === 'claude' ? 'Claude Code' : id === 'codex' ? 'Codex' : 'Pi'}
            </span>
            <span className="min-w-0 flex-1 truncate text-right text-[11px] text-muted-foreground">
              {a?.available ? (a.version ?? 'connected') : 'not installed'}
            </span>
          </div>
        )
      })}

      <h3 className="mb-1 mt-4 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        App sessions
      </h3>
      {sessions.length === 0 && (
        <p className="px-1 text-[11px] text-muted-foreground">None yet.</p>
      )}
      {sessions.map((s) => (
        <div
          key={s.localId}
          className="group mb-1.5 flex items-center gap-2 rounded-md border border-border bg-card px-3 py-2"
        >
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${
              s.running ? (s.busy ? 'animate-pulse bg-amber-500' : 'bg-green-500') : 'bg-gray-300'
            }`}
          />
          <button
            onClick={() => onActivate(s.localId)}
            className="min-w-0 flex-1 truncate text-left text-xs hover:underline"
          >
            {s.title}
          </button>
          <span className="text-[10px] text-muted-foreground">{s.model ?? 'default'}</span>
          {s.running && (
            <button
              title="Stop"
              className="hidden rounded p-1 hover:bg-muted group-hover:block"
              onClick={() => onStop(s.localId)}
            >
              <CircleStop size={11} />
            </button>
          )}
          <button
            title="Delete"
            className="hidden rounded p-1 hover:bg-muted group-hover:block"
            onClick={() => onRemove(s.localId)}
          >
            <Trash2 size={11} />
          </button>
        </div>
      ))}

      <h3 className="mb-1 mt-4 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        Terminal sessions in this vault
      </h3>
      {discovered.length === 0 && (
        <p className="px-1 text-[11px] text-muted-foreground">
          None found — sessions you start with <code>claude</code> in this
          vault folder show up here for one-click resume.
        </p>
      )}
      {discovered.slice(0, 10).map((d) => (
        <button
          key={d.sessionId}
          className="mb-1 block w-full truncate rounded-md border border-border bg-card px-3 py-2 text-left text-xs text-muted-foreground hover:bg-muted"
          title="Resume inside the app"
          onClick={() => onResumeDiscovered(d.sessionId)}
        >
          ⟳ {d.preview}
        </button>
      ))}
    </div>
  )
}
