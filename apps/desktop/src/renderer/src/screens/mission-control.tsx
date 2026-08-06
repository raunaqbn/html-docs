import { useCallback, useEffect, useState } from 'react'
import { ExternalLink, TerminalSquare, Bot, Pencil, Sparkles, Trash2 } from 'lucide-react'
import type { AgentPermissionMode, AiProviderConfig, FleetSessionSummary, ProjectRef, ProjectTaskSummary, SessionSummary } from '../../../shared/ipc-contract'

/** Boundary between Recent and Idle: not-working sessions older than this
 *  land in the Idle view. */
const STALE_MS = 48 * 60 * 60 * 1000

/**
 * A deterministic creature avatar per session — a stable visual identity so
 * cards are recognisable at a glance (titles alone all read alike). Hash of
 * the stable key picks a creature + hue; same session, same face, forever.
 */
const CREATURES = [
  '🦊','🐙','🦉','🐢','🦜','🐝','🦔','🐋','🦎','🐺',
  '🦁','🐸','🦄','🦩','🐉','🦕','🐌','🦋','🐬','🦭',
  '🐿️','🦥','🦦','🦡','🐧','🦅','🐠','🦀','🐴','🐯',
]
function sessionAvatar(key: string): { emoji: string; hue: number } {
  let h = 0
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0
  return { emoji: CREATURES[h % CREATURES.length], hue: h % 360 }
}

/** Primary view buckets: what the sessions are DOING right now. */
type StatusTab = 'active' | 'recent' | 'idle'
const STATUS_TABS: Array<{ id: StatusTab; label: string; hint: string }> = [
  { id: 'active', label: 'Active', hint: 'working right now' },
  { id: 'recent', label: 'Recent', hint: 'touched in the last 48h' },
  { id: 'idle', label: 'Idle', hint: 'older, not running' },
]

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
    adapter: s.adapter,
    model: s.model,
    phase: s.busy ? (s.kind === 'plan' && !s.planSubmitted ? 'planning' : 'executing') : s.running ? 'idle' : 'complete',
    rounds: s.artifacts?.filter((a) => a.role === 'plan').length ?? (s.planDocId ? 1 : 0),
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

type LocalAgent = 'claude' | 'codex' | 'pi'

/** Model suggestions remain editable: Codex accepts account-specific model
 * names, and Pi's available models come from the user's configured providers. */
const MODEL_SUGGESTIONS: Record<LocalAgent, string[]> = {
  claude: ['opus', 'sonnet', 'haiku'],
  codex: [],
  pi: [],
}

const MODEL_PLACEHOLDER: Record<LocalAgent, string> = {
  claude: 'Default Claude model',
  codex: 'Default Codex model',
  pi: 'Default Pi model',
}

const PERMISSIONS: Record<LocalAgent, Array<{ value: AgentPermissionMode; label: string }>> = {
  claude: [
    { value: 'default', label: 'Ask before edits' },
    { value: 'acceptEdits', label: 'Auto-accept edits' },
    { value: 'bypassPermissions', label: 'Skip all permissions ⚠' },
  ],
  codex: [
    { value: 'default', label: 'Read-only' },
    { value: 'acceptEdits', label: 'Workspace write' },
    { value: 'bypassPermissions', label: 'Full access ⚠' },
  ],
  pi: [
    { value: 'default', label: 'Read-only' },
    { value: 'acceptEdits', label: 'Workspace tools' },
    { value: 'bypassPermissions', label: 'All Pi tools ⚠' },
  ],
}

/** How a session launches. Plan-first gates execution behind an approvable
 *  plan doc; Direct executes immediately; Ask is read-only exploration. */
type LaunchMode = 'plan' | 'direct' | 'ask'
const LAUNCH_MODES: Array<{ value: LaunchMode; label: string; hint: string }> = [
  { value: 'plan', label: 'Plan first', hint: 'drafts an approvable plan doc, executes on approval' },
  { value: 'direct', label: 'Direct', hint: 'starts working immediately — no plan gate' },
  { value: 'ask', label: 'Ask', hint: 'read-only: explores and answers, cannot edit or run commands' },
]
/** Ask mode's tool blocklist (read-only exploration). */
const ASK_DISALLOWED = ['Write', 'Edit', 'NotebookEdit', 'Bash']

/**
 * The fleet grid — one card per agent session (terminal + in-app), live.
 */
export function MissionControl({
  vaultName,
  projects,
  projectScope,
  onShowAllProjects,
  onOpenSession,
  newTaskNonce = 0,
}: {
  vaultName: string
  projects: ProjectRef[]
  projectScope: string | null
  onShowAllProjects: () => void
  onOpenSession: (session: FleetSessionSummary) => void
  /** Bumped by the primary rail's New task control. */
  newTaskNonce?: number
}) {
  const [fleet, setFleet] = useState<FleetSessionSummary[] | null>(null)
  const [tab, setTab] = useState<OriginTab>('all')
  /** User-picked status view; null = smart default (Active when anything is
   *  working, else Recent). */
  const [pickedStatus, setPickedStatus] = useState<StatusTab | null>(null)
  const [starting, setStarting] = useState(false)
  const [model, setModel] = useState<string | null>(null)
  const [perm, setPerm] = useState<AgentPermissionMode>('acceptEdits')
  const [launchMode, setLaunchMode] = useState<LaunchMode>('plan')
  /** null = form closed; string = the goal being typed. */
  const [planGoal, setPlanGoal] = useState<string | null>(null)
  /** Card being renamed (fleet key) + the value being typed. */
  const [renamingKey, setRenamingKey] = useState<string | null>(null)
  const [renameVal, setRenameVal] = useState('')
  const [provider, setProvider] = useState<AiProviderConfig | null>(null)
  const [agentChoice, setAgentChoice] = useState<'claude' | 'codex' | 'pi' | 'openai-compatible'>('claude')
  const [projectTasks, setProjectTasks] = useState<ProjectTaskSummary[]>([])
  const isLocalAgent = agentChoice !== 'openai-compatible'
  const localAgent = isLocalAgent ? agentChoice : null
  const modelSuggestions = localAgent ? MODEL_SUGGESTIONS[localAgent] : []
  const permissionOptions = localAgent ? PERMISSIONS[localAgent] : []

  const commitRename = (key: string) => {
    setRenamingKey(null)
    void window.htmldocs.agents.setTitle(key, renameVal.trim()).then(refresh)
  }

  const refresh = useCallback(() => {
    void window.htmldocs.agents.fleetList().then(setFleet)
  }, [])

  // Smoke-test hook: pre-select a status view for screenshot runs.
  useEffect(() => {
    void window.htmldocs.debug.flags().then((f) => {
      if (f.mcTab === 'active' || f.mcTab === 'recent' || f.mcTab === 'idle') {
        setPickedStatus(f.mcTab)
      }
    })
  }, [])
  useEffect(() => {
    if (newTaskNonce > 0) setPlanGoal('')
  }, [newTaskNonce])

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
  useEffect(() => {
    void window.htmldocs.agents.projectTasks(projects).then(setProjectTasks)
  }, [projects])
  useEffect(() => {
    void window.htmldocs.agents.providerConfig().then((config) => {
      setProvider(config)
      setAgentChoice(config.id === 'claude' ? 'claude' : 'openai-compatible')
    })
  }, [])

  // Launch a session per the selected mode. Plan-first binds a plans/<slug>
  // doc the agent drafts (live Approve/Refine buttons), executing on
  // approval; Direct starts working immediately; Ask is read-only.
  const startSession = useCallback(
    async (goal: string) => {
      setStarting(true)
      try {
        let session
        if (launchMode === 'plan' && agentChoice === 'claude') {
          ;({ session } = await window.htmldocs.agents.startPlan(goal, model, perm))
        } else {
          session = await window.htmldocs.agents.start({
            adapter: agentChoice,
            permissionMode: launchMode === 'ask' ? 'default' : perm,
            title: goal.length > 60 ? `${goal.slice(0, 57)}…` : goal,
            model,
            ...(launchMode === 'ask' ? { disallowedTools: ASK_DISALLOWED } : {}),
          })
          await window.htmldocs.agents.send(session.localId, goal)
        }
        setPlanGoal(null)
        onOpenSession(toFleetCard(session))
      } finally {
        setStarting(false)
      }
    },
    [onOpenSession, model, perm, launchMode, agentChoice],
  )

  const working = fleet?.filter((f) => f.status === 'working').length ?? 0
  const byTab = (fleet ?? []).filter((s) => tab === 'all' || s.origin === tab)
  const now = Date.now()
  // Status buckets (mutually exclusive): Active = working right now;
  // Recent = touched in the last 48h; Idle = older and not running.
  const bucketOf = (s: FleetSessionSummary): StatusTab =>
    s.status === 'working' ? 'active' : now - s.updatedAtMs < STALE_MS ? 'recent' : 'idle'
  const counts: Record<StatusTab, number> = { active: 0, recent: 0, idle: 0 }
  for (const s of byTab) counts[bucketOf(s)]++
  const statusTab = pickedStatus ?? (counts.active > 0 ? 'active' : 'recent')
  const visible = byTab.filter((s) => bucketOf(s) === statusTab)
  const scopedProject = projects.find((project) => project.path === projectScope) ?? null
  const portfolioTasks = projectScope
    ? projectTasks.filter((task) => task.projectPath === projectScope)
    : projectTasks

  const statusButton = (t: { id: StatusTab; label: string; hint: string }) => (
    <button
      key={t.id}
      title={t.hint}
      onClick={() => setPickedStatus(t.id)}
      className={`relative rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
        statusTab === t.id
          ? 'bg-ink text-paper'
          : 'text-ink-3 hover:bg-surface hover:text-ink'
      }`}
    >
      {t.id === 'active' && counts.active > 0 && (
        <span className="mc-pulse mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-moss align-[1px]" />
      )}
      {t.label}{' '}
      <span className={statusTab === t.id ? 'text-paper/60' : 'text-ink-3/70'}>
        {counts[t.id]}
      </span>
    </button>
  )

  const tabButton = (id: OriginTab, label: string, count: number) => (
    <button
      onClick={() => setTab(id)}
      className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
        tab === id
          ? 'bg-accent text-accent-foreground'
          : 'border border-hairline bg-card text-ink-2 hover:bg-surface'
      }`}
    >
      {label} <span className={tab === id ? 'text-accent-foreground/70' : 'text-ink-3'}>{count}</span>
    </button>
  )

  return (
    <div className="h-full overflow-y-auto bg-paper">
      <div className="titlebar-drag mx-auto max-w-5xl px-8 pb-4 pt-9">
        <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-clay">
          {scopedProject ? 'Project tasks' : 'Mission Control'}
        </p>
        <h1 className="mt-1 font-display text-[28px] font-normal leading-tight text-ink">
          {scopedProject ? scopedProject.name : 'All projects'}
        </h1>
        <p className="mt-1 text-[13px] text-ink-3">
          {fleet === null
            ? 'Scanning sessions…'
            : fleet.length === 0
              ? 'No agent sessions yet — start one below or run claude in this folder.'
              : scopedProject
                ? `${portfolioTasks.length} task${portfolioTasks.length === 1 ? '' : 's'} in this project · ${working} live in the active project`
                : `${fleet.length} live session${fleet.length === 1 ? '' : 's'} · ${working} working · ${projectTasks.length} tasks across ${projects.length} project${projects.length === 1 ? '' : 's'}`}
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            disabled={starting}
            onClick={() => setPlanGoal((g) => (g === null ? '' : null))}
            className="flex items-center gap-1.5 rounded-md bg-accent px-3.5 py-1.5 text-xs font-semibold text-accent-foreground hover:opacity-90 disabled:opacity-40"
          >
            <Sparkles size={12} /> New session
          </button>
          <span className={`rounded-full px-2 py-1 text-[10px] font-bold ${agentChoice === 'openai-compatible' ? 'bg-clay-soft text-clay' : 'bg-moss-soft text-moss'}`}>
            {agentChoice === 'openai-compatible'
              ? `${provider?.id === 'meta-muse' ? 'Muse' : 'API'} · ${provider?.model ?? 'configure'}`
              : agentChoice === 'codex'
                ? 'Codex'
                : agentChoice === 'pi'
                  ? 'Pi'
                  : 'Claude Code'}
          </span>
          <div className="mx-1 h-5 w-px bg-hairline" />
          <div className="flex items-center gap-0.5 rounded-full border border-hairline bg-card p-0.5">
            {STATUS_TABS.map(statusButton)}
          </div>
          {scopedProject ? <button onClick={onShowAllProjects} className="ml-1 rounded-full border border-hairline bg-card px-3 py-1 text-[11px] font-semibold text-ink-2 hover:bg-surface">View all projects</button> : <><div className="mx-1 h-5 w-px bg-hairline" />
            {tabButton('all', 'All', (fleet ?? []).length)}
            {tabButton('app', 'From app', (fleet ?? []).filter((s) => s.origin === 'app').length)}
            {tabButton('terminal', 'From terminal', (fleet ?? []).filter((s) => s.origin === 'terminal').length)}</>}
        </div>

        {planGoal !== null && (
          <div className="mt-3 rounded-lg border border-hairline bg-card p-3 shadow-[0_2px_12px_rgba(30,27,22,0.05)]">
            <div className="mb-2 flex items-center gap-1">
              {(agentChoice === 'claude' ? LAUNCH_MODES : LAUNCH_MODES.filter((m) => m.value !== 'plan')).map((m) => (
                <button
                  key={m.value}
                  title={m.hint}
                  onClick={() => setLaunchMode(m.value)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    launchMode === m.value
                      ? 'bg-ink text-paper'
                      : 'text-ink-3 hover:bg-surface hover:text-ink'
                  }`}
                >
                  {m.label}
                </button>
              ))}
              <span className="ml-2 min-w-0 truncate text-[10.5px] text-ink-3">
                {LAUNCH_MODES.find((m) => m.value === launchMode)?.hint}
              </span>
            </div>
            <textarea
              autoFocus
              value={planGoal}
              onChange={(e) => setPlanGoal(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && planGoal.trim() && !starting)
                  void startSession(planGoal.trim())
                if (e.key === 'Escape') setPlanGoal(null)
              }}
              placeholder={
                agentChoice === 'openai-compatible'
                  ? 'What should this API agent help you think through?'
                  : launchMode === 'plan'
                  ? 'What should this plan accomplish? e.g. Test and fix the editor canvas issues'
                  : launchMode === 'direct'
                    ? 'What should the agent do? It starts immediately.'
                    : 'Ask anything about this codebase — the agent can read but never edit.'
              }
              className="h-16 w-full resize-none rounded-md border border-hairline bg-surface px-3 py-2 text-[13px] text-ink outline-none focus:border-clay"
            />
            <div className="mt-2 flex items-center gap-2">
              <select
                value={agentChoice}
                onChange={(e) => {
                  const next = e.target.value as 'claude' | 'codex' | 'pi' | 'openai-compatible'
                  setAgentChoice(next)
                  setModel(null)
                  setPerm(next === 'codex' || next === 'pi' ? 'default' : 'acceptEdits')
                  if (next !== 'claude' && launchMode === 'plan') setLaunchMode('direct')
                }}
                title="Agent for this task"
                className="rounded-md border border-hairline bg-card px-2 py-1 text-[11px] font-semibold text-ink-2 outline-none"
              >
                <option value="claude">Claude Code · local tools</option>
                <option value="codex">Codex · local tools</option>
                <option value="pi">Pi · local tools</option>
                <option value="openai-compatible">{`${provider?.id === 'meta-muse' ? 'Meta Muse' : 'API provider'} · ${provider?.model ?? 'configure'}`}</option>
              </select>
              {agentChoice === 'openai-compatible' ? (
                <span className="rounded-md border border-hairline bg-surface px-2 py-1 text-[11px] text-ink-3">
                  {provider?.model ?? 'Configure API model'} · no local tools
                </span>
              ) : (
                <>
                  <input
                    value={model ?? ''}
                    onChange={(e) => setModel(e.target.value || null)}
                    list="agent-model-suggestions"
                    placeholder={MODEL_PLACEHOLDER[localAgent!]}
                    title="Optional model override. Leave blank to use the agent's configured default."
                    className="w-40 rounded-md border border-hairline bg-card px-2 py-1 text-[11px] font-medium text-ink-2 outline-none placeholder:text-ink-3"
                  />
                  <datalist id="agent-model-suggestions">
                    {modelSuggestions.map((value) => <option key={value} value={value} />)}
                  </datalist>
                  <select
                    value={perm}
                    onChange={(e) => setPerm(e.target.value as AgentPermissionMode)}
                    title="Permission mode for this agent."
                    className={`rounded-md border bg-card px-2 py-1 text-[11px] font-medium outline-none ${
                      perm === 'bypassPermissions' ? 'border-clay/50 text-clay' : 'border-hairline text-ink-2'
                    }`}
                  >
                    {permissionOptions.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                  </select>
                </>
              )}
              <div className="flex-1" />
              <button
                onClick={() => setPlanGoal(null)}
                className="rounded-md px-2.5 py-1 text-[11px] text-ink-3 hover:bg-surface"
              >
                Cancel
              </button>
              <button
                disabled={!planGoal.trim() || starting}
                onClick={() => void startSession(planGoal.trim())}
                className="rounded-md bg-accent px-3 py-1 text-[11px] font-semibold text-accent-foreground disabled:opacity-40"
              >
                {starting
                  ? 'Starting…'
                  : agentChoice === 'openai-compatible'
                    ? 'Start API task ▸'
                    : launchMode === 'plan'
                    ? 'Draft plan ▸'
                    : launchMode === 'direct'
                      ? 'Start ▸'
                      : 'Ask ▸'}
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="mx-auto grid max-w-5xl grid-cols-1 gap-4 px-8 md:grid-cols-2 xl:grid-cols-3">
        {visible.map((s) => (
          <button
            key={s.key}
            onClick={() => onOpenSession(s)}
            className="group flex flex-col rounded-lg border border-hairline bg-card p-4 text-left transition-shadow hover:shadow-[0_2px_16px_rgba(30,27,22,0.08)]"
          >
            <div className="flex items-center gap-2">
              {(() => {
                const av = sessionAvatar(s.key)
                return (
                  <span
                    className="relative grid h-9 w-9 shrink-0 place-items-center rounded-lg text-[19px] leading-none"
                    style={{
                      background: `hsl(${av.hue} 45% 50% / 0.16)`,
                      border: `1px solid hsl(${av.hue} 45% 50% / 0.35)`,
                    }}
                  >
                    {av.emoji}
                    {s.status === 'working' && (
                      <span className="mc-pulse absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-moss ring-2 ring-card" />
                    )}
                  </span>
                )
              })()}
              {renamingKey === s.key ? (
                <input
                  autoFocus
                  value={renameVal}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => setRenameVal(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitRename(s.key)
                    if (e.key === 'Escape') setRenamingKey(null)
                  }}
                  onBlur={() => commitRename(s.key)}
                  maxLength={40}
                  className="min-w-0 flex-1 rounded border border-accent bg-card px-1.5 py-0.5 text-[13px] font-semibold text-ink outline-none"
                />
              ) : (
                <span className="group/t flex min-w-0 flex-1 items-center gap-1.5">
                  <span className="min-w-0 truncate text-[13.5px] font-semibold text-ink">
                    {s.title}
                  </span>
                  <span
                    role="button"
                    title="Rename this session"
                    className="hidden shrink-0 text-ink-3/50 hover:text-clay group-hover:inline-flex"
                    onClick={(e) => {
                      e.stopPropagation()
                      setRenameVal(s.title)
                      setRenamingKey(s.key)
                    }}
                  >
                    <Pencil size={11} />
                  </span>
                </span>
              )}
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
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[9.5px] font-semibold text-ink-3">
              <span className="rounded bg-surface px-1.5 py-0.5">
                {s.adapter === 'openai-compatible'
                  ? 'API provider'
                  : s.adapter === 'codex'
                    ? 'Codex CLI'
                    : s.adapter === 'pi'
                      ? 'Pi'
                      : 'Claude Code'}
              </span>
              <span className="rounded bg-surface px-1.5 py-0.5">{s.phase ?? (s.status === 'working' ? 'executing' : 'idle')}</span>
              {s.model && <span className="max-w-28 truncate rounded bg-surface px-1.5 py-0.5">{s.model}</span>}
              {scopedProject && <span className="max-w-28 truncate rounded bg-accent-soft px-1.5 py-0.5 text-clay">{scopedProject.name}</span>}
            </div>
            <div className="mt-3 flex items-center gap-1.5 border-t border-hairline-soft pt-2.5 text-[10.5px] text-ink-3">
              {s.origin === 'terminal' ? <TerminalSquare size={11} /> : <Bot size={11} />}
              <span>
                {s.origin === 'terminal' ? 'terminal' : s.kind}
                {(s.rounds ?? 0) > 1 ? ` · ${s.rounds} rounds` : ''}
              </span>
              {s.steps && s.steps.total > 0 && (
                <span
                  title={`${s.steps.done} of ${s.steps.total} planned steps done`}
                  className="flex items-center gap-1.5"
                >
                  <span className="inline-block h-1 w-9 overflow-hidden rounded-full bg-ink/10">
                    <span
                      className="block h-full rounded-full bg-moss"
                      style={{ width: `${Math.round((s.steps.done / s.steps.total) * 100)}%` }}
                    />
                  </span>
                  <span className={s.steps.done === s.steps.total ? 'text-moss' : ''}>
                    {s.steps.done}/{s.steps.total}
                  </span>
                </span>
              )}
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
              {s.status !== 'working' && (s.origin === 'app' ? s.localId : s.sessionId) && (
                <span
                  role="button"
                  title={
                    s.origin === 'app'
                      ? 'Delete this session record'
                      : "Remove this terminal session (deletes its Claude Code transcript — you won't be able to resume it)"
                  }
                  className="inline-flex text-ink-3/40 hover:text-clay"
                  onClick={(e) => {
                    e.stopPropagation()
                    if (s.origin === 'app') {
                      if (confirm(`Delete session "${s.title}"? This removes its local record.`)) {
                        void window.htmldocs.agents.remove(s.localId!).then(refresh)
                      }
                    } else if (
                      confirm(
                        `Remove "${s.title}" from Mission Control?\n\nThis permanently deletes its Claude Code transcript — you won't be able to resume it in the terminal.`,
                      )
                    ) {
                      void window.htmldocs.agents.deleteDiscovered(s.sessionId!).then(refresh)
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
      {portfolioTasks.length > 0 && (
        <section className="mx-auto mt-8 max-w-5xl px-8 pb-12">
          <div className="mb-2 text-[10px] font-bold uppercase tracking-[0.14em] text-ink-3">{scopedProject ? `${scopedProject.name} · task history` : 'Task portfolio · all registered projects'}</div>
          <div className="grid gap-px overflow-hidden rounded-lg border border-hairline bg-card md:grid-cols-2">
            {portfolioTasks.slice(0, 16).map((task, index) => (
              <div key={`${task.projectPath}:${task.localId}`} className={`flex items-center gap-3 px-4 py-3 ${index ? 'border-t border-hairline-soft md:border-t-0' : ''}`}>
                <span className="grid h-6 w-6 place-items-center rounded-md bg-accent-soft text-[10px] font-bold text-clay">{task.kind === 'plan' ? 'P' : task.kind === 'doc' ? 'D' : 'C'}</span>
                <span className="min-w-0 flex-1"><span className="block truncate text-[12px] font-medium text-ink">{task.title}</span><span className="mt-0.5 block truncate text-[10px] text-ink-3">{scopedProject ? 'project task' : task.projectName} · {task.model ?? 'default model'}</span></span>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="mx-auto max-w-5xl px-8 pb-16 pt-4">
        {visible.length === 0 && fleet !== null && fleet.length > 0 && (
          <p className="text-[12px] text-ink-3">
            No {statusTab} sessions{tab !== 'all' ? ` from ${tab}` : ''} — check the other views.
          </p>
        )}
      </div>
    </div>
  )
}
