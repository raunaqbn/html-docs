import { useEffect, useMemo, useState } from 'react'
import { BarChart3, KeyRound, RefreshCw, Sparkles } from 'lucide-react'
import {
  META_MUSE_ENDPOINT,
  META_MUSE_MODEL,
  type AiProviderConfig,
  type FleetSessionSummary,
  type UsageReport,
} from '../../../shared/ipc-contract'

/** 1234 → "1.2k", 12_345_678 → "12.3M" — token counts at a glance. */
export function fmtTokens(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)}B`
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}k`
  return String(n)
}

const DAYS_SHOWN = 14

/**
 * Settings — vault info plus token-usage analytics for this project:
 * all-time totals, a per-day bar chart, and the heaviest sessions. All of it
 * read from the Claude Code transcripts on disk; nothing phones home.
 */
export function SettingsScreen({ vaultPath }: { vaultPath: string }) {
  const [report, setReport] = useState<UsageReport | null>(null)
  const [fleet, setFleet] = useState<FleetSessionSummary[]>([])
  const [loading, setLoading] = useState(false)
  const [provider, setProvider] = useState<AiProviderConfig | null>(null)
  const [providerKey, setProviderKey] = useState('')
  const [hasProviderKey, setHasProviderKey] = useState(false)
  const [providerState, setProviderState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')

  const load = () => {
    setLoading(true)
    void Promise.all([
      window.htmldocs.agents.usageReport().then(setReport),
      window.htmldocs.agents.fleetList().then(setFleet),
    ]).finally(() => setLoading(false))
  }
  useEffect(load, [])
  useEffect(() => {
    void Promise.all([window.htmldocs.agents.providerConfig(), window.htmldocs.agents.hasProviderApiKey()])
      .then(([config, hasKey]) => { setProvider(config); setHasProviderKey(hasKey) })
  }, [])

  const saveProvider = () => {
    if (!provider) return
    setProviderState('saving')
    void Promise.all([
      window.htmldocs.agents.setProviderConfig(provider),
      providerKey.trim() ? window.htmldocs.agents.setProviderApiKey(providerKey) : Promise.resolve(),
    ]).then(([config]) => {
      setProvider(config)
      if (providerKey.trim()) { setProviderKey(''); setHasProviderKey(true) }
      setProviderState('saved')
    }).catch(() => setProviderState('error'))
  }

  const titleFor = (sessionId: string): string =>
    fleet.find((f) => f.sessionId === sessionId)?.title ?? sessionId.slice(0, 8)

  const selectProvider = (id: AiProviderConfig['id']) => {
    if (!provider) return
    if (id === 'meta-muse') {
      setProvider({ id, endpoint: META_MUSE_ENDPOINT, model: META_MUSE_MODEL })
    } else if (id === 'openai-compatible' && provider.id !== 'openai-compatible') {
      setProvider({
        id,
        endpoint: 'https://openrouter.ai/api/v1/chat/completions',
        model: 'openai/gpt-4o-mini',
      })
    } else {
      setProvider({ ...provider, id })
    }
    setProviderState('idle')
  }

  // Last N calendar days, zero-filled so quiet days still show.
  const chart = useMemo(() => {
    if (!report) return []
    const byDay = new Map(report.days.map((d) => [d.day, d]))
    const out: Array<{ day: string; input: number; output: number }> = []
    for (let i = DAYS_SHOWN - 1; i >= 0; i--) {
      const d = new Date()
      d.setDate(d.getDate() - i)
      const p = (n: number) => String(n).padStart(2, '0')
      const key = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
      const row = byDay.get(key)
      out.push({ day: key, input: row?.input ?? 0, output: row?.output ?? 0 })
    }
    return out
  }, [report])
  const maxDay = Math.max(1, ...chart.map((c) => c.input + c.output))

  const tile = (label: string, value: string, sub?: string) => (
    <div className="min-w-[7.5rem] flex-1 rounded-lg border border-hairline bg-card px-4 py-3.5">
      <div className="font-display text-[24px] leading-none text-ink">{value}</div>
      <div className="mt-1.5 text-[9.5px] font-bold uppercase tracking-[0.12em] text-ink-3">
        {label}
      </div>
      {sub && <div className="mt-0.5 text-[10px] text-ink-3">{sub}</div>}
    </div>
  )

  return (
    <div className="h-full overflow-y-auto bg-paper">
      <div className="titlebar-drag mx-auto max-w-4xl px-8 pb-4 pt-9">
        <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-clay">Settings</p>
        <h1 className="mt-1 font-display text-[28px] font-normal leading-tight text-ink">
          Workspace &amp; usage
        </h1>
        <p className="mt-1 text-[13px] text-ink-3">{vaultPath}</p>
      </div>

      <div className="mx-auto max-w-4xl px-8 pb-16">
        <section className="mb-7 rounded-xl border border-hairline bg-card p-5">
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.14em] text-clay"><Sparkles size={13} /> Agent provider</div>
              <p className="mt-1 text-[12px] text-ink-3">Muse is the default for Docsmith. API sessions stay conversational elsewhere; document chats receive read and edit tools scoped to the open document.</p>
            </div>
            <span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-semibold ${hasProviderKey ? 'bg-moss-soft text-moss' : 'bg-muted text-ink-3'}`}>{hasProviderKey ? 'key stored' : 'no key'}</span>
          </div>
          {provider && <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-[11px] font-semibold text-ink-2">Mode
              <select value={provider.id} onChange={(e) => selectProvider(e.target.value as AiProviderConfig['id'])} className="mt-1 block w-full rounded-md border border-hairline bg-surface px-2.5 py-2 text-xs font-normal text-ink outline-none focus:border-accent">
                <option value="meta-muse">Meta Muse Spark (default)</option>
                <option value="claude">Existing local agent (Claude Code)</option>
                <option value="openai-compatible">OpenAI-compatible API / OpenRouter</option>
              </select>
            </label>
            <label className="text-[11px] font-semibold text-ink-2">Model
              <input value={provider.model} onChange={(e) => setProvider({ ...provider, model: e.target.value })} placeholder={META_MUSE_MODEL} className="mt-1 block w-full rounded-md border border-hairline bg-surface px-2.5 py-2 text-xs font-normal text-ink outline-none focus:border-accent" />
            </label>
            <label className="sm:col-span-2 text-[11px] font-semibold text-ink-2">Chat Completions endpoint
              <input value={provider.endpoint} onChange={(e) => setProvider({ ...provider, endpoint: e.target.value })} placeholder={META_MUSE_ENDPOINT} className="mt-1 block w-full rounded-md border border-hairline bg-surface px-2.5 py-2 font-mono text-xs font-normal text-ink outline-none focus:border-accent" />
            </label>
            <label className="sm:col-span-2 text-[11px] font-semibold text-ink-2"><span className="flex items-center gap-1"><KeyRound size={11} /> API key {hasProviderKey ? '(leave blank to keep saved key)' : ''}</span>
              <input value={providerKey} onChange={(e) => setProviderKey(e.target.value)} type="password" placeholder="Stored encrypted on this machine" className="mt-1 block w-full rounded-md border border-hairline bg-surface px-2.5 py-2 font-mono text-xs font-normal text-ink outline-none focus:border-accent" />
            </label>
            <div className="sm:col-span-2 flex items-center justify-between gap-3"><p className={`text-[11px] ${providerState === 'error' ? 'text-clay' : 'text-ink-3'}`}>{providerState === 'error' ? 'Could not save provider settings.' : provider.id === 'meta-muse' ? 'Uses Meta Model API with Muse Spark 1.2.' : 'Replace the endpoint and model for another compatible API.'}</p><button onClick={saveProvider} disabled={providerState === 'saving'} className="rounded-md bg-accent px-3 py-2 text-[11px] font-bold text-accent-foreground disabled:opacity-40">{providerState === 'saving' ? 'Saving…' : providerState === 'saved' ? 'Saved ✓' : 'Save provider'}</button></div>
          </div>}
        </section>
        <div className="mb-3 mt-2 flex items-center gap-2">
          <BarChart3 size={13} className="text-clay" />
          <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-ink-3">
            Token usage — this project
          </span>
          <button
            title="Recompute from transcripts"
            onClick={load}
            className={`text-ink-3 hover:text-ink ${loading ? 'animate-spin' : ''}`}
          >
            <RefreshCw size={11} />
          </button>
        </div>

        {!report ? (
          <p className="text-[12px] italic text-ink-3">Reading transcripts…</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-3">
              {tile('output tokens', fmtTokens(report.totals.output), 'generated by the model')}
              {tile('input tokens', fmtTokens(report.totals.input), 'fresh (uncached) prompt')}
              {tile('cache reads', fmtTokens(report.totals.cacheRead), 'context replayed cheaply')}
              {tile('messages', fmtTokens(report.totals.messages), `${report.sessions.length} sessions`)}
            </div>

            {/* Per-day bars: output (moss) stacked on input (citron). */}
            <div className="mt-5 rounded-lg border border-hairline bg-card px-5 pb-3 pt-4">
              <div className="mb-3 flex items-center gap-4 text-[9.5px] font-bold uppercase tracking-[0.12em] text-ink-3">
                <span>Last {DAYS_SHOWN} days</span>
                <span className="flex items-center gap-1.5 normal-case tracking-normal">
                  <i className="inline-block h-2 w-2 rounded-sm bg-moss" /> output
                </span>
                <span className="flex items-center gap-1.5 normal-case tracking-normal">
                  <i className="inline-block h-2 w-2 rounded-sm bg-accent" /> input
                </span>
              </div>
              <svg viewBox={`0 0 ${DAYS_SHOWN * 40} 150`} className="block w-full">
                {chart.map((c, i) => {
                  const total = c.input + c.output
                  const h = (total / maxDay) * 118
                  const hOut = total ? (c.output / total) * h : 0
                  const x = i * 40 + 6
                  return (
                    <g key={c.day}>
                      <title>{`${c.day} — out ${fmtTokens(c.output)} · in ${fmtTokens(c.input)}`}</title>
                      <rect x={x} y={128 - h} width={28} height={h - hOut} rx={3}
                        className="fill-accent" opacity={0.85} />
                      <rect x={x} y={128 - hOut} width={28} height={hOut} rx={3}
                        className="fill-moss" />
                      {total > 0 && (
                        <text x={x + 14} y={Math.max(9, 122 - h)} textAnchor="middle"
                          className="fill-ink-3" fontSize="8.5">
                          {fmtTokens(total)}
                        </text>
                      )}
                      <text x={x + 14} y={143} textAnchor="middle"
                        className="fill-ink-3" fontSize="8">
                        {c.day.slice(5).replace('-', '/')}
                      </text>
                    </g>
                  )
                })}
              </svg>
            </div>

            {/* Heaviest sessions */}
            <div className="mt-5">
              <div className="mb-2 text-[9.5px] font-bold uppercase tracking-[0.14em] text-ink-3">
                Heaviest sessions
              </div>
              <div className="overflow-hidden rounded-lg border border-hairline bg-card">
                {report.sessions.slice(0, 8).map((s, i) => {
                  const max = report.sessions[0].output + report.sessions[0].input
                  const pct = Math.max(2, Math.round(((s.output + s.input) / max) * 100))
                  return (
                    <div
                      key={s.sessionId}
                      className={`flex items-center gap-3 px-4 py-2 ${i > 0 ? 'border-t border-hairline-soft' : ''}`}
                    >
                      <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-ink">
                        {titleFor(s.sessionId)}
                      </span>
                      <span className="hidden h-1.5 w-28 overflow-hidden rounded-full bg-ink/10 sm:block">
                        <span className="block h-full rounded-full bg-moss" style={{ width: `${pct}%` }} />
                      </span>
                      <span className="w-24 shrink-0 text-right font-mono text-[10.5px] text-ink-2">
                        {fmtTokens(s.output)} out
                      </span>
                      <span className="w-20 shrink-0 text-right font-mono text-[10.5px] text-ink-3">
                        {fmtTokens(s.input)} in
                      </span>
                    </div>
                  )
                })}
              </div>
              <p className="mt-2 text-[10.5px] text-ink-3">
                Cache reads ({fmtTokens(report.totals.cacheRead)} tokens) are context replayed from
                the prompt cache — fast and far cheaper than fresh input.
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
