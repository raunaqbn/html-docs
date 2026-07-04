import { useCallback, useEffect, useState } from 'react'
import { ExternalLink, TerminalSquare, Bot, Plus, Sparkles } from 'lucide-react'
import type { FleetSessionSummary, SessionSummary } from '../../../shared/ipc-contract'

function toFleetCard(s: SessionSummary): FleetSessionSummary {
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
  const [planTitle, setPlanTitle] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)

  const refresh = useCallback(() => {
    void window.htmldocs.agents.fleetList().then(setFleet)
  }, [])

  const startPlan = useCallback(
    async (title: string) => {
      setStarting(true)
      try {
        const { session } = await window.htmldocs.agents.startPlan(title, null)
        setPlanTitle(null)
        onOpenSession(toFleetCard(session))
      } finally {
        setStarting(false)
      }
    },
    [onOpenSession],
  )

  const startChat = useCallback(async () => {
    setStarting(true)
    try {
      const session = await window.htmldocs.agents.start({
        adapter: 'claude',
        permissionMode: 'default',
      })
      onOpenSession(toFleetCard(session))
    } finally {
      setStarting(false)
    }
  }, [onOpenSession])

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

  const working = fleet?.filter((f) => f.status === 'working').length ?? 0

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

        <div className="mt-4 flex items-center gap-2">
          {planTitle === null ? (
            <>
              <button
                disabled={starting}
                onClick={() => setPlanTitle('')}
                className="flex items-center gap-1.5 rounded-md bg-clay px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-40"
              >
                <Sparkles size={12} /> New plan
              </button>
              <button
                disabled={starting}
                onClick={() => void startChat()}
                className="flex items-center gap-1.5 rounded-md border border-hairline bg-white px-3.5 py-1.5 text-xs font-semibold text-ink-2 hover:bg-surface disabled:opacity-40"
              >
                <Plus size={12} /> {starting ? 'Starting…' : 'New chat'}
              </button>
            </>
          ) : (
            <div className="flex w-full max-w-lg items-center gap-2">
              <input
                autoFocus
                value={planTitle}
                onChange={(e) => setPlanTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && planTitle.trim() && !starting)
                    void startPlan(planTitle.trim())
                  if (e.key === 'Escape') setPlanTitle(null)
                }}
                placeholder="What should the plan accomplish?"
                className="min-w-0 flex-1 rounded-md border border-hairline bg-white px-3 py-1.5 text-xs text-ink outline-none focus:border-clay"
              />
              <button
                disabled={!planTitle.trim() || starting}
                onClick={() => void startPlan(planTitle.trim())}
                className="rounded-md bg-clay px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
              >
                {starting ? 'Starting…' : 'Start'}
              </button>
              <button
                onClick={() => setPlanTitle(null)}
                className="rounded-md px-2 py-1.5 text-xs text-ink-3 hover:bg-white"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="mx-auto grid max-w-5xl grid-cols-1 gap-4 px-8 pb-16 md:grid-cols-2 xl:grid-cols-3">
        {(fleet ?? []).map((s) => (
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
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}
