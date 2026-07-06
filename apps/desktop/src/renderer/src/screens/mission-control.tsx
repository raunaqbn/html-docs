import { useCallback, useEffect, useState } from 'react'
import { ExternalLink, TerminalSquare, Bot, Sparkles, Trash2 } from 'lucide-react'
import type { FleetSessionSummary, SessionSummary } from '../../../shared/ipc-contract'

/** Sessions idle longer than this are tucked behind "Show older". */
const STALE_MS = 48 * 60 * 60 * 1000

export function toFleetCard(s: SessionSummary): FleetSessionSummary {
  return {
    origin: 'app',
    key: `app:${s.localId}`,
    localId: s.localId,
    sessionId: s.sessionId,
    title: s.title,
    status: s.running ? (s.busy ? 'working' : 'idle') : 'stopped',
    step: '',
    updatedAtMs: Date.now(),
    hasCanvas: false,
    canvasUrl: null,
    kind: s.kind,
  }
}

function timeAgo(ms: number): string {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000))
  if (s < 60) return 'just now'
  const m = Math.round(s / 60)
  if (m < 60) return `${m}m ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h}h ago`
  return `${Math.round(h / 24)}d ago`
}

type OriginTab = 'all' | 'app' | 'terminal'

/** Models offered for new sessions — passed to `claude --model` (accepts
 *  aliases). null = the CLI's configured default. */
const MODELS: Array<{ value: string | null; label: string }> = [
  { value: null, label: 'Default model' },
  { value: 'opus', label: 'Opus' },
  { value: 'sonnet', label: 'Sonnet' },
  { value: 'haiku', label: 'Haiku' },
]

/**
 * The fleet grid — one card per agent session (terminal + in-app), live.
 */
export function MissionControl({
  vaultName,
  onOpenSession,
}: {
  vaultName: string
  onOpenSession: (session: FleetSessionSummary) => void
}) {
  const [fleet, setFleet] = useState<FleetSessionSummary[] | null>(null)
  const [tab, setTab] = useState<OriginTab>('all')
  const [showStale, setShowStale] = useState(false)
  const [starting, setStarting] = useState(false)
  const [model, setModel] = useState<string | null>(null)

  const refresh = useCallback(() => {
    void window.htmldocs.agents.fleetList().then(setFleet)
  }, [])

  useEffect(() => {
    refresh()
    const unsubFleet = window.htmldocs.agents.onFleetChanged(refresh)
    const unsubAgents = window.htmldocs.agents.onEvent(refresh)
    // Working/idle derives from mtime — tick so cards age without events.
    const tick = setInterval(refresh, 30_000)
    return () => {
      unsubFleet()
      unsubAgents()
      clearInterval(tick)
    }
  }, [refresh])

  // One button, one meaning: start a session that plans first (the
  // deliverable prompt makes it write plans/ + todos). acceptEdits because
  // app sessions are non-interactive — 'default' would block every file
  // write behind a permission prompt nobody can answer.
  const startSession = useCallback(async () => {
    setStarting(true)
    try {
      const session = await window.htmldocs.agents.start({
        adapter: 'claude',
        permissionMode: 'acceptEdits',
        model,
      })
      onOpenSession(toFleetCard(session))
    } finally {
      setStarting(false)
    }
  }, [onOpenSession, model])

  const working = fleet?.filter((f) => f.status === 'working').length ?? 0
  const byTab = (fleet ?? []).filter((s) => tab === 'all' || s.origin === tab)
  const now = Date.now()
  const fresh = byTab.filter((s) => s.status === 'working' || now - s.updatedAtMs < STALE_MS)
  const stale = byTab.filter((s) => s.status !== 'working' && now - s.updatedAtMs >= STALE_MS)
  const visible = showStale ? [...fresh, ...stale] : fresh

  const tabButton = (id: OriginTab, label: string, count: number) => (
    <button
      onClick={() => setTab(id)}
      className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
        tab === id
          ? 'bg-ink text-white'
          : 'border border-hairline bg-white text-ink-2 hover:bg-surface'
      }`}
    >
      {label} <span className={tab === id ? 'text-white/60' : 'text-ink-3'}>{count}</span>
    </button>
  )

  return (
    <div className="h-full overflow-y-auto bg-paper">
      <div className="titlebar-drag mx-auto max-w-5xl px-8 pb-4 pt-9">
        <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-clay">
          Mission Control
        </p>
        <h1 className="mt-1 font-display text-[28px] font-normal leading-tight text-ink">
          {vaultName}
        </h1>
        <p className="mt-1 text-[13px] text-ink-3">
          {fleet === null
            ? 'Scanning sessions…'
            : fleet.length === 0
              ? 'No agent sessions yet — start one below or run claude in this folder.'
              : `${fleet.length} session${fleet.length === 1 ? '' : 's'} · ${working} working`}
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <div className="flex items-stretch overflow-hidden rounded-md bg-clay text-white">
            <button
              disabled={starting}
              onClick={() => void startSession()}
              className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold hover:bg-clay/90 disabled:opacity-40"
            >
              <Sparkles size={12} /> {starting ? 'Starting…' : 'New plan'}
            </button>
            <select
              value={model ?? ''}
              onChange={(e) => setModel(e.target.value || null)}
              title="Model for new sessions"
              disabled={starting}
              className="border-l border-white/25 bg-clay py-1.5 pl-2 pr-1 text-[11px] font-medium text-white/90 outline-none hover:bg-clay/90 disabled:opacity-40"
            >
              {MODELS.map((m) => (
                <option key={m.label} value={m.value ?? ''} className="text-ink">
                  {m.label}
                </option>
              ))}
            </select>
          </div>
          <div className="mx-1 h-5 w-px bg-hairline" />
          {tabButton('all', 'All', (fleet ?? []).length)}
          {tabButton('app', 'From app', (fleet ?? []).filter((s) => s.origin === 'app').length)}
          {tabButton(
            'terminal',
            'From terminal',
            (fleet ?? []).filter((s) => s.origin === 'terminal').length,
          )}
        </div>
      </div>

      <div className="mx-auto grid max-w-5xl grid-cols-1 gap-4 px-8 md:grid-cols-2 xl:grid-cols-3">
        {visible.map((s) => (
          <button
            key={s.key}
            onClick={() => onOpenSession(s)}
            className="group flex flex-col rounded-lg border border-hairline bg-white p-4 text-left transition-shadow hover:shadow-[0_2px_16px_rgba(30,27,22,0.08)]"
          >
            <div className="flex items-center gap-2">
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  s.status === 'working'
                    ? 'mc-pulse bg-moss'
                    : s.status === 'idle'
                      ? 'bg-ink-3/50'
                      : 'bg-hairline'
                }`}
              />
              <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-ink">
                {s.title}
              </span>
              <span
                className={`shrink-0 rounded-full border px-2 py-0.5 text-[8.5px] font-bold uppercase tracking-[0.1em] ${
                  s.status === 'working'
                    ? 'border-moss/40 text-moss'
                    : 'border-hairline text-ink-3'
                }`}
              >
                {s.status}
              </span>
            </div>
            <p className="mt-2.5 min-h-8 truncate font-mono text-[11px] leading-relaxed text-ink-2">
              {s.step || '—'}
            </p>
            <div className="mt-3 flex items-center gap-1.5 border-t border-hairline-soft pt-2.5 text-[10.5px] text-ink-3">
              {s.origin === 'terminal' ? <TerminalSquare size={11} /> : <Bot size={11} />}
              <span>{s.origin === 'terminal' ? 'terminal' : s.kind}</span>
              <span className="flex-1" />
              {s.canvasUrl && (
                <span
                  role="link"
                  title="Open cloud canvas"
                  className="flex items-center gap-1 text-ink-3 hover:text-clay"
                  onClick={(e) => {
                    e.stopPropagation()
                    window.open(s.canvasUrl!, '_blank')
                  }}
                >
                  canvas <ExternalLink size={10} />
                </span>
              )}
              <span>{timeAgo(s.updatedAtMs)}</span>
              {s.origin === 'app' && s.status !== 'working' && s.localId && (
                <span
                  role="button"
                  title="Delete this session record"
                  className="hidden text-ink-3 hover:text-clay group-hover:inline-flex"
                  onClick={(e) => {
                    e.stopPropagation()
                    if (confirm(`Delete session "${s.title}"? This removes its local record.`)) {
                      void window.htmldocs.agents.remove(s.localId!).then(refresh)
                    }
                  }}
                >
                  <Trash2 size={11} />
                </span>
              )}
            </div>
          </button>
        ))}
      </div>

      <div className="mx-auto max-w-5xl px-8 pb-16 pt-4">
        {stale.length > 0 && (
          <button
            onClick={() => setShowStale((v) => !v)}
            className="text-[11.5px] font-medium text-ink-3 hover:text-ink"
          >
            {showStale
              ? 'Hide older sessions'
              : `Show ${stale.length} older session${stale.length === 1 ? '' : 's'} (idle > 48 h)`}
          </button>
        )}
      </div>
    </div>
  )
}
