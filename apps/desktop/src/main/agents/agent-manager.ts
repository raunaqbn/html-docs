/**
 * Owns agent sessions: spawn/resume/stop, transcript persistence
 * (.htmldocs/sessions/<localId>.json in the vault), the plan workflow
 * (plan doc creation, comment serialization into outgoing messages,
 * submit-for-execution), and permission-mode switching (kill + --resume
 * respawn — works on every CLI version).
 */

import { promises as fs } from 'node:fs'
import os from 'node:os'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import type {
  AgentAdapter,
  AgentEvent,
  AgentImageInput,
  AgentProcess,
  PermissionMode,
} from './types'
import { claudeAdapter } from './claude-adapter'
import { codexAdapter } from './codex-adapter'
import { piAdapter } from './pi-adapter'
import { openAiCompatibleAdapter } from './openai-compatible-adapter'
import { getProviderApiKey } from './provider-credentials'
import { getSettings } from '../store/settings-store'
import { discoverClaudeSessions, type DiscoveredSession } from './discovery'
import { cwdSlug } from './transcript-mirror'
import { canvasPrompt, deliverablePrompt } from './prompts'
import type { VaultManager } from '../vault/vault-manager'
import { unresolvedComments } from '../store/comments-store'
import { getVersionSnapshot, listVersions } from '../store/versions-store'
import type { PlanStep, ProjectRef, ProjectTaskSummary, SessionArtifact } from '../../shared/ipc-contract'

export interface ChatMessage {
  role: 'user' | 'assistant' | 'tool' | 'system'
  text: string
  toolName?: string
  ts: string
  attachments?: string[]
}

export interface SessionRecord {
  localId: string
  adapter: 'claude' | 'codex' | 'pi' | 'openai-compatible'
  sessionId: string | null
  title: string
  permissionMode: PermissionMode
  /** plan = iterate-then-submit on a plan doc; doc = Docsmith-style chat
   *  bound to a document; chat = free-form vault chat. */
  kind: 'plan' | 'doc' | 'chat'
  /** Model override passed to the CLI (--model); null = CLI default. */
  model: string | null
  /** Tool names the CLI must refuse (→ --disallowedTools); Ask-mode sessions
   *  block Write/Edit/Bash for read-only exploration. */
  disallowedTools?: string[]
  /** Vault docId this session is bound to (plan doc or Docsmith target). */
  planDocId: string | null
  /** Vault-relative HTML path for the one file an API-backed Docsmith
   * session may access. Persisted so a restarted session keeps its scope. */
  documentRelPath?: string | null
  planSubmitted: boolean
  /** Terminal session this record was forked from via --resume; keeps the
   *  original out of the discovered list (the CLI mints a new session id
   *  on resume, so sessionId alone can't dedupe). */
  forkedFromSessionId?: string | null
  /** Latest TodoWrite, normalized for the plan rail. */
  todos?: PlanStep[]
  /** Checklist built from the Task tools (TaskCreate/TaskUpdate), keyed by the
   *  harness's sequential task id. Used when a session tracks work via Tasks
   *  instead of TodoWrite. */
  taskItems?: { id: string; text: string; status: PlanStep['status'] }[]
  /** Vault-relative path of the current deliverable (plans/ or debriefs/
   *  file the agent last wrote) — resolved to a docId at summary time. */
  stageRelPath?: string | null
  /** Every distinct plans/ file this session has authored, in first-seen
   *  order — a session can produce multiple plans, each a preserved tab.
   *  Legacy: superseded by `artifacts`; kept for migration. */
  planRelPaths?: string[]
  /** The artifact ledger — append-only rows for every plan/deliverable the
   *  session produces. Tabs and labels derive from this, nothing else. */
  artifacts?: SessionArtifact[]
  sentCommentIds: string[]
  messages: ChatMessage[]
  createdAt: string
  /** True while a spawned process is attached (not persisted). */
  running?: boolean
  busy?: boolean
}

const ADAPTERS: Record<string, AgentAdapter> = {
  claude: claudeAdapter,
  codex: codexAdapter,
  pi: piAdapter,
}

/** Maps TodoWrite/Task tool status strings to the checklist's three states. */
const TASK_STATUS: Record<string, PlanStep['status']> = {
  completed: 'done',
  in_progress: 'doing',
  pending: 'todo',
  cancelled: 'todo',
}

export class AgentManager {
  private sessions = new Map<string, SessionRecord>()
  private processes = new Map<string, AgentProcess>()
  private emitter: ((localId: string, event: AgentEvent) => void) | null = null
  private loadedVault: string | null = null
  /** In-flight load, so concurrent callers await one read instead of racing
   *  a half-cleared sessions map. */
  private loading: { root: string; promise: Promise<void> } | null = null
  private remoteAdapter: AgentAdapter | null = null

  constructor(private readonly vault: VaultManager) {}

  setEmitter(fn: (localId: string, event: AgentEvent) => void): void {
    this.emitter = fn
  }

  // ── Persistence ──────────────────────────────────────────────────────

  private sessionsDir(): string {
    const root = this.vault.rootPath
    if (!root) throw new Error('No vault open')
    return path.join(root, '.htmldocs', 'sessions')
  }

  private async persist(record: SessionRecord): Promise<void> {
    const dir = this.sessionsDir()
    await fs.mkdir(dir, { recursive: true })
    const { running: _r, busy: _b, ...stored } = record
    await fs.writeFile(path.join(dir, `${record.localId}.json`), JSON.stringify(stored), 'utf8')
  }

  async loadPersisted(): Promise<void> {
    const root = this.vault.rootPath
    if (!root || this.loadedVault === root) return
    // Coalesce concurrent loads: the first caller reads from disk, the rest
    // await the same promise. Crucially, `loadedVault` is only set AFTER the
    // fresh records are in place — a racing caller must never observe a
    // cleared-but-not-yet-populated map (that dropped every app session).
    if (this.loading?.root === root) return this.loading.promise
    const promise = (async () => {
      const loaded = new Map<string, SessionRecord>()
      try {
        const dir = this.sessionsDir()
        for (const file of await fs.readdir(dir)) {
          if (!file.endsWith('.json')) continue
          try {
            const record: SessionRecord = JSON.parse(
              await fs.readFile(path.join(dir, file), 'utf8'),
            )
            record.running = false
            loaded.set(record.localId, record)
          } catch {
            // corrupt session file — skip
          }
        }
      } catch {
        // no sessions dir yet
      }
      // Swap in synchronously (no await between clear and repopulate) so the
      // map is never transiently empty for another caller.
      this.sessions.clear()
      for (const [id, rec] of loaded) this.sessions.set(id, rec)
      this.loadedVault = root
    })()
    this.loading = { root, promise }
    try {
      await promise
    } finally {
      if (this.loading?.promise === promise) this.loading = null
    }
  }

  // ── Queries ─────────────────────────────────────────────────────────

  async listSessions(): Promise<SessionRecord[]> {
    await this.loadPersisted()
    return [...this.sessions.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }

  getSession(localId: string): SessionRecord | null {
    return this.sessions.get(localId) ?? null
  }

  async listDiscovered(): Promise<DiscoveredSession[]> {
    const root = this.vault.rootPath
    if (!root) return []
    const known = new Set(
      [...this.sessions.values()]
        .flatMap((s) => [s.sessionId, s.forkedFromSessionId])
        .filter(Boolean) as string[],
    )
    return (await discoverClaudeSessions(root)).filter((d) => !known.has(d.sessionId))
  }

  /** Read the lightweight session ledger from every registered project. This
   * powers a cross-project Mission Control without opening each vault or
   * attaching file watchers to inactive projects. */
  async listProjectTasks(projects: ProjectRef[]): Promise<ProjectTaskSummary[]> {
    const out: ProjectTaskSummary[] = []
    for (const project of projects) {
      try {
        const dir = path.join(project.path, '.htmldocs', 'sessions')
        const files = await fs.readdir(dir)
        for (const file of files) {
          if (!file.endsWith('.json')) continue
          try {
            const raw = JSON.parse(await fs.readFile(path.join(dir, file), 'utf8')) as SessionRecord
            out.push({ projectPath: project.path, projectName: project.name, localId: raw.localId, title: raw.title, kind: raw.kind, createdAt: raw.createdAt, model: raw.model ?? null })
          } catch { /* skip corrupt stale session files */ }
        }
      } catch { /* project has no harness sessions yet */ }
    }
    return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }

  async detectAdapters(): Promise<Record<string, { available: boolean; version?: string }>> {
    const settings = await getSettings()
    const key = await getProviderApiKey()
    return {
      claude: await claudeAdapter.detect(),
      codex: await codexAdapter.detect(),
      pi: await piAdapter.detect(),
      'openai-compatible': key
        ? await openAiCompatibleAdapter({ ...settings.aiProvider, apiKey: key }).detect()
        : { available: false },
    }
  }

  private async prepareAdapter(id: SessionRecord['adapter']): Promise<void> {
    if (id !== 'openai-compatible') return
    const settings = await getSettings()
    if (settings.aiProvider.id === 'claude') {
      throw new Error('Choose an API provider in Settings before starting an API session')
    }
    const apiKey = await getProviderApiKey()
    if (!apiKey) throw new Error('Add an API key in Settings before starting an API session')
    this.remoteAdapter = openAiCompatibleAdapter({ ...settings.aiProvider, apiKey })
  }

  // ── Lifecycle ────────────────────────────────────────────────────────

  async start(opts: {
    adapter: 'claude' | 'codex' | 'pi' | 'openai-compatible'
    permissionMode: PermissionMode
    title?: string
    kind?: 'plan' | 'doc' | 'chat'
    model?: string | null
    planDocId?: string | null
    documentRelPath?: string | null
    resumeSessionId?: string
    systemPromptAppend?: string
    disallowedTools?: string[]
  }): Promise<SessionRecord> {
    await this.loadPersisted()
    await this.prepareAdapter(opts.adapter)
    const root = this.vault.rootPath
    if (!root) throw new Error('No vault open')
    const resolvedModel = opts.model ?? (
      opts.adapter === 'openai-compatible' ? (await getSettings()).aiProvider.model : null
    )

    const record: SessionRecord = {
      localId: randomUUID().slice(0, 8),
      adapter: opts.adapter,
      sessionId: opts.resumeSessionId ?? null,
      title: opts.title ?? (opts.planDocId ? 'Plan session' : 'Chat'),
      permissionMode: opts.permissionMode,
      kind: opts.kind ?? (opts.planDocId ? 'plan' : 'chat'),
      model: resolvedModel,
      ...(opts.disallowedTools?.length ? { disallowedTools: opts.disallowedTools } : {}),
      planDocId: opts.planDocId ?? null,
      documentRelPath: opts.documentRelPath ?? null,
      planSubmitted: false,
      forkedFromSessionId: opts.resumeSessionId ?? null,
      sentCommentIds: [],
      messages: [],
      createdAt: new Date().toISOString(),
      running: true,
      busy: false,
    }
    this.sessions.set(record.localId, record)
    this.attachProcess(record, {
      resumeSessionId: opts.resumeSessionId,
      // Every in-app session learns the deliverable conventions (plans/,
      // debriefs/, draw-don't-describe SVG language) on top of any
      // session-kind prompt. Non-plan sessions additionally keep a live
      // canvas/ doc — the plan doc plays that role for plan sessions.
      systemPromptAppend: [
        opts.systemPromptAppend,
        deliverablePrompt(),
        opts.planDocId ? null : canvasPrompt(),
      ]
        .filter(Boolean)
        .join('\n\n'),
    })
    await this.persist(record)
    return record
  }

  private attachProcess(
    record: SessionRecord,
    opts: { resumeSessionId?: string; systemPromptAppend?: string },
  ): void {
    const root = this.vault.rootPath!
    const adapter = record.adapter === 'openai-compatible' ? this.remoteAdapter : ADAPTERS[record.adapter]
    if (!adapter) throw new Error('API provider is not configured')
    const proc = adapter.start({
      cwd: root,
      permissionMode: record.permissionMode,
      resumeSessionId: opts.resumeSessionId ?? record.sessionId ?? undefined,
      model: record.model ?? undefined,
      systemPromptAppend: opts.systemPromptAppend,
      disallowedTools: record.disallowedTools,
      documentPath: record.documentRelPath
        ? path.join(root, record.documentRelPath)
        : undefined,
    })
    this.processes.set(record.localId, proc)
    record.running = true

    // Failures must be visible in the chat, not just swallowed: -p exits
    // and error results (usage limits, bad --resume ids, auth) otherwise
    // read as "the agent ignored me".
    let stderrTail = ''
    let sawAssistantText = false

    proc.onEvent((event) => {
      // A killed/replaced process still flushes events — its 'exit' ALWAYS
      // arrives async. Only the CURRENT process may touch the record: a
      // respawn (permission/model switch, plan approval) otherwise gets its
      // running/busy flags clobbered and its live process UNMAPPED by the
      // old one's exit — sessions showed IDLE while actively executing.
      if (this.processes.get(record.localId) !== proc) return
      if (event.type === 'session-started') {
        record.sessionId = event.sessionId
        void this.persist(record)
      } else if (event.type === 'assistant-message') {
        sawAssistantText = true
        record.messages.push({ role: 'assistant', text: event.text, ts: new Date().toISOString() })
        void this.persist(record)
      } else if (event.type === 'tool-use') {
        record.messages.push({
          role: 'tool',
          toolName: event.toolName,
          text: event.inputPreview,
          ts: new Date().toISOString(),
        })
        this.captureToolIntel(record, event.toolName, event.input)
        void this.persist(record)
      } else if (event.type === 'turn-complete') {
        record.busy = false
        if (event.isError && event.resultText) {
          record.messages.push({
            role: 'system',
            text: event.resultText,
            ts: new Date().toISOString(),
          })
        }
        void this.persist(record)
      } else if (event.type === 'stderr') {
        stderrTail = `${stderrTail}\n${event.text}`.slice(-600)
      } else if (event.type === 'exit') {
        record.running = false
        record.busy = false
        this.processes.delete(record.localId)
        // An exit before any reply is a failure the user must see. The CLI
        // sometimes exits 0 with the error only on stderr (e.g. resume of a
        // locked session), so a clean code alone doesn't mean success.
        if (!sawAssistantText && ((event.code ?? 0) !== 0 || stderrTail.trim())) {
          record.messages.push({
            role: 'system',
            text:
              `The agent process exited without replying.` +
              (stderrTail.trim() ? `\n${stderrTail.trim()}` : ` (code ${event.code})`),
            ts: new Date().toISOString(),
          })
          void this.persist(record)
        }
      }
      this.emitter?.(record.localId, event)
    })
  }

  /**
   * The session's artifact ledger — append-only rows for every plan and
   * deliverable. Migrates the legacy pointer fields (planDocId /
   * planRelPaths / stageRelPath) into rows on first access. Public because
   * ipc.toSummary reads it.
   */
  ledgerOf(record: SessionRecord): SessionArtifact[] {
    if (record.artifacts) return record.artifacts
    const rows: SessionArtifact[] = []
    const seen = new Set<string>()
    const push = (role: SessionArtifact['role'], relPath: string | undefined, status: SessionArtifact['status']) => {
      if (!relPath || seen.has(relPath)) return
      seen.add(relPath)
      const planRounds = rows.filter((r) => r.role === 'plan').length
      rows.push({
        id: randomUUID().slice(0, 8),
        role,
        round: role === 'plan' ? planRounds + 1 : Math.max(1, planRounds),
        relPath,
        status,
        createdAt: record.createdAt,
      })
    }
    // The bound plan doc leads the ledger; its docId resolves to a relPath
    // via the vault index. If the index hasn't caught up yet, DON'T cache —
    // retry on the next access rather than freezing a ledger with no plan.
    let unresolvedBoundPlan = false
    if (record.planDocId) {
      const rel = this.vault.listDocs().find((d) => d.docId === record.planDocId)?.relPath
      if (rel) push('plan', rel, record.planSubmitted ? 'approved' : 'review')
      else unresolvedBoundPlan = true
    }
    for (const rel of record.planRelPaths ?? []) push('plan', rel, 'review')
    if (record.stageRelPath?.startsWith('debriefs/')) push('deliverable', record.stageRelPath, 'done')
    if (!unresolvedBoundPlan) record.artifacts = rows
    return rows
  }

  /** Append a row for a newly-seen artifact file the agent wrote. */
  private recordArtifact(record: SessionRecord, relPath: string): void {
    const ledger = this.ledgerOf(record)
    if (ledger.some((a) => a.relPath === relPath)) return
    const isPlan = relPath.startsWith('plans/')
    const planRounds = ledger.filter((a) => a.role === 'plan').length
    ledger.push({
      id: randomUUID().slice(0, 8),
      role: isPlan ? 'plan' : 'deliverable',
      round: isPlan ? planRounds + 1 : Math.max(1, planRounds),
      relPath,
      status: isPlan ? 'drafting' : 'done',
      createdAt: new Date().toISOString(),
    })
  }

  /**
   * WRITE GUARD: approved plans are frozen. If the agent writes into a
   * frozen plan's file anyway, restore the approval snapshot and tell both
   * sides — a system message in the chat, and a corrective user message the
   * agent sees on its next turn. Belt-and-braces on top of the prompt.
   */
  private guardFrozenPlan(record: SessionRecord, artifact: SessionArtifact): void {
    void (async () => {
      try {
        const root = this.vault.rootPath
        if (!root) return
        const docId = this.vault.listDocs().find((d) => d.relPath === artifact.relPath)?.docId
        if (!docId) return
        const canonical = this.vault.resolveCanonicalId(docId)
        // Fall back to the newest stored version when the row predates the
        // approve-time snapshot (or that capture no-oped).
        const versionId =
          artifact.versionId ?? (await listVersions(root, canonical))[0]?.id
        if (!versionId) return
        const snapshot = await getVersionSnapshot(root, canonical, versionId)
        if (!snapshot) return
        // restoreSnapshot needs the doc's model open — ensure it is.
        await this.vault.readDoc(docId)
        await this.vault.restoreSnapshot(docId, {
          shellHtml: snapshot.html_content,
          regions: Object.fromEntries(snapshot.regions.map((r) => [r.region_key, r.content])),
        })
        record.messages.push({
          role: 'system',
          text: `Plan ${artifact.round} is approved and frozen — the agent's edit to ${artifact.relPath} was reverted to the approval snapshot.`,
          ts: new Date().toISOString(),
        })
        await this.persist(record)
        // Correct the agent on its next turn (stdin messages queue mid-turn).
        this.processes
          .get(record.localId)
          ?.send(
            `SYSTEM: ${artifact.relPath} is an APPROVED, FROZEN plan from round ${artifact.round}; your edit was reverted. Never modify approved plans — new work goes in the current round's plan file or the code itself.`,
          )
      } catch {
        // restore is best-effort; the prompt remains the primary defense
      }
    })()
  }

  /**
   * Open the next plan round: a NEW plans/ file, a new ledger row, and a
   * round-aware draft instruction. Earlier approved plans stay frozen; an
   * un-approved current plan is superseded. Works for any session kind —
   * a chat/forked session becomes a plan session from here on.
   */
  async newPlanRound(localId: string, goal?: string): Promise<SessionRecord> {
    const record = this.sessions.get(localId)
    if (!record) throw new Error(`Unknown session: ${localId}`)
    const root = this.vault.rootPath
    if (!root) throw new Error('No vault open')

    const ledger = this.ledgerOf(record)
    for (const a of ledger) {
      if (a.role === 'plan' && (a.status === 'drafting' || a.status === 'review')) {
        a.status = 'superseded'
      }
    }
    const round = ledger.filter((a) => a.role === 'plan').length + 1
    const theGoal = goal?.trim() || record.title

    const { planTemplateBody, PLAN_HEAD_STYLE } = await import('../vault/vault-manager')
    const meta = await this.vault.createDoc({
      title: `${conciseTitle(theGoal)} (round ${round})`,
      folder: 'plans',
      bodyHtml: planTemplateBody(theGoal),
      headHtml: PLAN_HEAD_STYLE,
    })
    ledger.push({
      id: randomUUID().slice(0, 8),
      role: 'plan',
      round,
      relPath: meta.relPath,
      status: 'drafting',
      createdAt: new Date().toISOString(),
    })
    // Rebind the round machinery: the new doc is the current plan; approval
    // gates this round again.
    record.planDocId = meta.docId
    record.planSubmitted = false
    record.kind = 'plan'
    await this.persist(record)

    const planAbs = path.join(root, meta.relPath)
    const frozen = ledger
      .filter((a) => a.role === 'plan' && a.status === 'approved')
      .map((a) => a.relPath)
    await this.send(
      localId,
      [
        `NEW PLAN — round ${round}. Goal: ${theGoal}`,
        `The plan file for THIS round is ${planAbs}. Your FIRST tool call must Write the complete styled draft there (same quiet-system design and inline SVG diagram as before — no buttons in the doc; offer approve/refine options via hd-options in your chat reply).`,
        frozen.length
          ? `Approved plans from earlier rounds are FROZEN — never modify: ${frozen.join(', ')}.`
          : '',
        `Until this round's plan is approved, that plan file is the ONLY file you may create or edit; no state-changing commands.`,
      ]
        .filter(Boolean)
        .join('\n'),
    )
    return record
  }

  /** Feed the plan rail and stage tracking from whitelisted tool inputs. */
  private captureToolIntel(record: SessionRecord, toolName: string, input: unknown): void {
    const obj = (input ?? {}) as Record<string, any>
    if (toolName === 'TodoWrite' && Array.isArray(obj.todos)) {
      record.todos = obj.todos.map((t: any) => ({
        status: TASK_STATUS[t?.status] ?? 'todo',
        text: String(t?.content ?? t?.subject ?? ''),
      }))
    }
    // Some sessions track work with the Task tools instead of TodoWrite. Build
    // the same checklist from TaskCreate (adds an item, id = sequential harness
    // number) + TaskUpdate (mutates one item's status).
    if (toolName === 'TaskCreate' && typeof obj.subject === 'string') {
      record.taskItems ??= []
      record.taskItems.push({
        id: String(record.taskItems.length + 1),
        text: obj.subject,
        status: 'todo',
      })
    }
    if (toolName === 'TaskUpdate' && obj.taskId != null) {
      const item = (record.taskItems ??= []).find((t) => t.id === String(obj.taskId))
      if (item && TASK_STATUS[obj.status]) item.status = TASK_STATUS[obj.status]
    }
    if ((toolName === 'Write' || toolName === 'Edit') && typeof obj.file_path === 'string') {
      const root = this.vault.rootPath
      if (!root) return
      const rel = path.relative(root, obj.file_path).split(path.sep).join('/')
      if (
        (rel.startsWith('plans/') || rel.startsWith('debriefs/') || rel.startsWith('canvas/')) &&
        rel.endsWith('.html')
      ) {
        // Frozen-plan write guard: revert instead of tracking.
        const frozen = this.ledgerOf(record).find(
          (a) => a.relPath === rel && a.role === 'plan' && a.status === 'approved',
        )
        if (frozen) {
          this.guardFrozenPlan(record, frozen)
          return
        }
        record.stageRelPath = rel
        if (rel.startsWith('plans/')) {
          record.planRelPaths ??= []
          if (!record.planRelPaths.includes(rel)) record.planRelPaths.push(rel)
        }
        this.recordArtifact(record, rel)
      }
    }
  }

  /** Ensure a (possibly restart-survived) session has a live process. */
  /** Rebuild the full system prompt for a (re)spawn from the session record —
   *  resumes must carry the same contract as the original spawn, or a
   *  continued plan session forgets the plan file, the design system, and the
   *  deliverable conventions entirely. */
  private async rebuildSystemPrompt(record: SessionRecord): Promise<string> {
    const parts: string[] = []
    if (record.kind === 'plan' && record.planDocId) {
      try {
        const doc = await this.vault.readDoc(record.planDocId)
        const planAbs = path.join(this.vault.rootPath!, doc.relPath)
        parts.push(this.planSystemPrompt(planAbs, record.title))
        if (record.planSubmitted) {
          parts.push(
            'NOTE: the plan above has been APPROVED and you are executing it. ' +
              'The only-edit-the-plan-file constraint no longer applies — but the ' +
              'plan file itself is FROZEN; never edit it. Track progress with the ' +
              'Task tools.',
          )
        }
      } catch {
        // plan doc gone — fall through to the base prompt only
      }
    } else if (record.kind === 'doc' && record.planDocId) {
      try {
        const doc = await this.vault.readDoc(record.planDocId)
        record.documentRelPath = doc.relPath
        parts.push(this.docsmithSystemPrompt(doc.title, path.join(this.vault.rootPath!, doc.relPath)))
      } catch {
        // document gone — the eventual read tool will return a visible error
      }
    }
    parts.push(deliverablePrompt())
    if (!record.planDocId) parts.push(canvasPrompt())
    return parts.join('\n\n')
  }

  /** Ensure a (possibly restart-survived) session has a live process. A
   *  session with no resume id gets a FRESH spawn (chat history in the record
   *  survives; the CLI conversation restarts) — never a dead-end throw. */
  private async ensureRunning(record: SessionRecord): Promise<void> {
    if (this.processes.has(record.localId)) return
    await this.prepareAdapter(record.adapter)
    const systemPromptAppend = await this.rebuildSystemPrompt(record)
    this.attachProcess(record, {
      ...(record.sessionId ? { resumeSessionId: record.sessionId } : {}),
      systemPromptAppend,
    })
  }

  async send(localId: string, text: string, images?: AgentImageInput[]): Promise<void> {
    const record = this.sessions.get(localId)
    if (!record) throw new Error(`Unknown session: ${localId}`)

    // Persist only the attachment filenames (for display) — never the base64
    // bytes, which would bloat the session json rewritten on every message.
    record.messages.push({
      role: 'user',
      text,
      ts: new Date().toISOString(),
      ...(images?.length ? { attachments: images.map((i) => i.name) } : {}),
    })

    try {
      await this.ensureRunning(record)

      let outgoing = text
      // Plan sessions: prepend any unresolved comments not yet relayed.
      if (record.planDocId) {
        const block = await this.pendingCommentsBlock(record)
        if (block) outgoing = `${block}\n\n${text}`
      }

      record.busy = true
      await this.persist(record)
      this.processes.get(localId)!.send(outgoing, images)
    } catch (err) {
      // Nothing may fail silently: the failure lands in the chat where the
      // user can see it, and the session stays continuable.
      record.busy = false
      record.messages.push({
        role: 'system',
        text: `Couldn't deliver that message: ${err instanceof Error ? err.message : String(err)}. Try sending again — the session will respawn.`,
        ts: new Date().toISOString(),
      })
      this.processes.delete(localId)
      record.running = false
      await this.persist(record)
      this.emitter?.(localId, {
        type: 'turn-complete',
        isError: true,
        resultText: '',
        sessionId: record.sessionId ?? '',
      })
    }
  }

  private async pendingCommentsBlock(record: SessionRecord): Promise<string | null> {
    const root = this.vault.rootPath
    if (!root || !record.planDocId) return null
    const docId = this.vault.resolveCanonicalId(record.planDocId)
    const rows = (await unresolvedComments(root, docId)).filter(
      (r) => !record.sentCommentIds.includes(r.id),
    )
    if (rows.length === 0) return null
    record.sentCommentIds.push(...rows.map((r) => r.id))
    const lines = rows.map((r) => {
      const anchor = r.selected_text ? ` on "${r.selected_text}"` : ''
      const who = r.author_type === 'agent' ? (r.agent_name ?? 'agent') : (r.user_name ?? 'user')
      return `- [${who}]${anchor}: ${r.content}`
    })
    return `Feedback comments on the plan document (address them and edit the plan file accordingly):\n${lines.join('\n')}`
  }

  interrupt(localId: string): void {
    this.processes.get(localId)?.interrupt()
  }

  async stop(localId: string): Promise<void> {
    this.processes.get(localId)?.kill()
    this.processes.delete(localId)
    const record = this.sessions.get(localId)
    if (record) {
      record.running = false
      record.busy = false
      await this.persist(record)
    }
  }

  async remove(localId: string): Promise<void> {
    await this.stop(localId)
    this.sessions.delete(localId)
    try {
      await fs.rm(path.join(this.sessionsDir(), `${localId}.json`), { force: true })
    } catch {
      // already gone
    }
  }

  /**
   * Delete a discovered terminal session: remove its Claude Code transcript
   * (so it stops appearing in Mission Control and can't be --resumed) plus any
   * Session Canvas mirror/state files for it. These accumulate fast — every
   * `claude -p` run in the vault (app-spawned plans, canvas ambient sessions,
   * throwaway one-shots) leaves a jsonl behind — and until now the terminal
   * cards had no delete affordance at all.
   */
  async deleteDiscovered(sessionId: string): Promise<void> {
    const root = this.vault.rootPath
    if (!root) return
    const transcript = path.join(
      os.homedir(),
      '.claude',
      'projects',
      cwdSlug(root),
      `${sessionId}.jsonl`,
    )
    await fs.rm(transcript, { force: true }).catch(() => {})
    const stateDir = path.join(root, '.claude', 'canvas', 'state')
    for (const suffix of ['.json', '.stage.html', '.debrief.html', '.chat.html']) {
      await fs.rm(path.join(stateDir, `${sessionId}${suffix}`), { force: true }).catch(() => {})
    }
  }

  /** Mode switch = kill + respawn with --resume (works on every CLI). */
  async setPermissionMode(localId: string, mode: PermissionMode): Promise<void> {
    const record = this.sessions.get(localId)
    if (!record) throw new Error(`Unknown session: ${localId}`)
    if (record.permissionMode === mode) return
    record.permissionMode = mode
    await this.respawnWithConfig(record)
  }

  /** Switch the model mid-session (fork-respawn, history preserved). */
  async setModel(localId: string, model: string | null): Promise<void> {
    const record = this.sessions.get(localId)
    if (!record) throw new Error(`Unknown session: ${localId}`)
    if (record.model === model) return
    record.model = model
    await this.respawnWithConfig(record)
  }

  /** Kill + resume with the record's current config. The rebuilt system
   *  prompt rides along — a config switch must never strip the session's
   *  plan/deliverable contract. */
  private async respawnWithConfig(record: SessionRecord): Promise<void> {
    const proc = this.processes.get(record.localId)
    if (proc) {
      proc.kill()
      this.processes.delete(record.localId)
      if (record.sessionId) {
        await this.prepareAdapter(record.adapter)
        this.attachProcess(record, {
          resumeSessionId: record.sessionId,
          systemPromptAppend: await this.rebuildSystemPrompt(record),
        })
      }
    }
    await this.persist(record)
  }

  // ── Plan workflow ────────────────────────────────────────────────────

  planSystemPrompt(planAbsPath: string, goal: string): string {
    return [
      `You are drafting an implementation plan with the user inside their HTML-Docs desktop app.`,
      `The user's goal: "${goal}".`,
      ``,
      `WHERE: the plan is a single self-contained HTML file at ${planAbsPath}. Build the ENTIRE plan by editing that file (Write the whole file, or Edit it). It renders live in the app's stage panel as you save — make it beautiful.`,
      ``,
      `FIRST STEP (do this before any codebase exploration): your VERY FIRST tool call must Write the whole plan file — replace the drafting scaffold with a complete, styled first pass that already has the eyebrow+title, goal, a phased approach, at least one inline SVG diagram, and a verification section, using what you already know. ONLY THEN Read/Grep the codebase and Edit the file to sharpen it with concrete findings. Never leave the placeholder scaffold in place while you explore.`,
      ``,
      `DESIGN SYSTEM (the "quiet system"): a self-contained HTML doc, inline <style> only, no external assets, no <script>. White background, ink text #1E1B16 / #4A4540 / #8A857C, ONE clay accent #BC5B3C (plus green #3B8456 for done/success), serif display headings (Georgia), hairline rules #D8D3C7, radius <= 8px, generous whitespace, measure <= 720px.`,
      ``,
      `DRAW, DON'T DESCRIBE: render structure (flows, architecture, before/after, phases) as inline SVG diagrams — rounded-rect boxes, an arrowhead marker (<marker id="ah"><path d="M0 0L10 5L0 10z"/></marker>), every box and non-obvious arrow labeled. Neutral box fill #FAF8F3 stroke #8A857C; the 1-2 elements under discussion fill #F4E8E3 stroke #BC5B3C; done/success fill #E2EFE8 stroke #3B8456; <= 8 boxes per diagram; width:100% with a max-width. Prose goes under diagrams, not inside them.`,
      ``,
      `STRUCTURE the plan as: an eyebrow + title, a one-line goal, a Context section, a phased approach (numbered, each phase a short paragraph + the files it touches), an inline SVG diagram of the flow or architecture, and a Verification section.`,
      `TITLE: the <h1> and <title> must be a SHORT outcome-naming headline (at most ~7 words, e.g. "Fix editor toolbar & text-loss bugs") — NOT a restatement of the goal sentence. Put the user's full goal in the one-line goal under the title, never in the heading. The app shows the <h1> in the window titlebar, so keep it tight.`,
      ``,
      `NO BUTTONS IN THE DOC: the plan file is a pure document — never embed action buttons or any interactive elements in it. Approve/refine controls live in the app's chat panel. Instead, after each draft or revision, end your CHAT reply with quick-reply options the app renders as buttons, e.g.:`,
      `  <!--hd-options [{"label":"Approve & run","action":"approve"},{"label":"Refine: use X in phase 2","action":"message","text":"Make phase 2 use X instead"}]-->`,
      `Offer 2-3 concrete refine alternatives (scope cuts, different approaches) phrased as instructions to yourself, most useful first.`,
      ``,
      `CONSTRAINT: until the user approves (they will tell you, or click Approve), the plan file is the ONLY file you may create or edit, and you must not run state-changing commands. You may freely Read/Grep/Glob the codebase to inform the plan. After approval the plan file FREEZES as the record of what was agreed — never edit it again; execute the work and track progress with the Task tools (TaskCreate/TaskUpdate), which the app renders live. If the user later asks for another plan, the app opens a NEW plan file for that round — approved plans from earlier rounds are read-only context.`,
    ].join('\n')
  }

  async startPlanSession(
    title: string,
    model?: string | null,
    permissionMode: PermissionMode = 'acceptEdits',
  ): Promise<{ record: SessionRecord; planDocId: string }> {
    const root = this.vault.rootPath
    if (!root) throw new Error('No vault open')

    const { planTemplateBody, PLAN_HEAD_STYLE } = await import('../vault/vault-manager')
    // The goal is the user's full request; the title on the topbar and the
    // plan's <h1> is a short, readable distillation of it (the raw goal was
    // being dumped as the heading — a run-on, unreadable title).
    const shortTitle = conciseTitle(title)
    const meta = await this.vault.createDoc({
      title: shortTitle,
      folder: 'plans',
      bodyHtml: planTemplateBody(title),
      headHtml: PLAN_HEAD_STYLE,
    })
    const planAbs = path.join(root, meta.relPath)

    // NOT --permission-mode plan: that blocks file edits entirely, but the
    // whole point is the agent maintaining the plan file live. acceptEdits
    // + the only-the-plan-file system constraint gives the planning
    // semantics with the live-document UX.
    const record = await this.start({
      adapter: 'claude',
      permissionMode,
      title: shortTitle,
      kind: 'plan',
      model: model ?? null,
      planDocId: meta.docId,
      systemPromptAppend: this.planSystemPrompt(planAbs, title),
    })
    // Seed the ledger with round 1 directly — we know the relPath here, so
    // there's no docId-resolution race to lose.
    record.artifacts = [
      {
        id: randomUUID().slice(0, 8),
        role: 'plan',
        round: 1,
        relPath: meta.relPath,
        status: 'drafting',
        createdAt: new Date().toISOString(),
      },
    ]
    await this.persist(record)
    // Kick the draft immediately so the session starts working without the
    // user having to send a first message.
    await this.send(record.localId, `Draft the plan for: ${title}`)
    return { record, planDocId: meta.docId }
  }

  /**
   * Docsmith-style chat bound to a document: the agent answers questions
   * about it and edits it on request. Reuses the comment-serialization
   * pipeline (planDocId binding) without the plan submit flow.
   */
  async startDocChat(docId: string, model?: string | null): Promise<SessionRecord> {
    const root = this.vault.rootPath
    if (!root) throw new Error('No vault open')
    const doc = await this.vault.readDoc(docId)
    const docAbs = path.join(root, doc.relPath)

    const settings = await getSettings()
    const adapter = settings.aiProvider.id === 'claude' ? 'claude' : 'openai-compatible'

    return this.start({
      adapter,
      permissionMode: 'acceptEdits',
      title: `Docsmith: ${doc.title}`,
      kind: 'doc',
      model: model ?? null,
      planDocId: docId,
      documentRelPath: doc.relPath,
      systemPromptAppend: this.docsmithSystemPrompt(doc.title, docAbs),
    })
  }

  private docsmithSystemPrompt(title: string, docAbs: string): string {
    return [
      `You are Docsmith, the document assistant for "${title}" — a self-contained HTML document at ${docAbs} inside the user's HTML-Docs vault.`,
      `Answer questions about the document, suggest improvements, and when the user asks for changes, edit the document with the available document tools.`,
      `Always read the latest document before making claims or edits.`,
      `Edit text INSIDE elements that carry data-editable-region attributes and preserve those attributes exactly; add new sections as sibling block elements.`,
      `The user sees your edits live in their editor. Do not modify other files.`,
    ].join(' ')
  }

  /**
   * Submit the plan for execution: named version, flip out of plan mode,
   * send the approved plan (as markdown) with the execute instruction.
   */
  async submitPlan(localId: string): Promise<void> {
    const record = this.sessions.get(localId)
    if (!record?.planDocId) throw new Error('Not a plan session')
    const root = this.vault.rootPath
    if (!root) throw new Error('No vault open')

    // readDoc FIRST: captureVersion silently no-ops unless the doc's model is
    // open (nothing may have read it yet — e.g. approving straight from
    // Mission Control), and the freeze depends on this snapshot existing.
    const doc = await this.vault.readDoc(record.planDocId)
    const version = await this.vault.captureVersion(record.planDocId, { name: 'Approved plan' })
    // Make sure the latest in-memory edits are on disk before the agent
    // reads the file.
    await this.vault.flushWrite(record.planDocId)
    const planAbs = path.join(root, doc.relPath)

    await this.setPermissionMode(localId, 'acceptEdits')
    record.planSubmitted = true
    // Freeze the round in the ledger: the approved plan is immutable from
    // here — a "new plan" opens the next round as a new file.
    const ledger = this.ledgerOf(record)
    const current = [...ledger]
      .reverse()
      .find((a) => a.role === 'plan' && a.status !== 'approved' && a.status !== 'superseded')
    if (current) {
      current.status = 'approved'
      current.approvedAt = new Date().toISOString()
      if (version?.id) current.versionId = version.id
    }
    await this.persist(record)
    await this.send(
      localId,
      [
        `The plan has been reviewed and is APPROVED. Execute it now.`,
        `Read the approved plan from ${planAbs} (it may have changed since`,
        `your last edit — the user annotates and edits it directly) and`,
        `carry out the work it describes. The plan file is now FROZEN as the`,
        `record of what was agreed — do not edit it. Track progress with the`,
        `Task tools (TaskCreate/TaskUpdate) instead; the app renders them live.`,
      ].join('\n'),
    )
  }

  async stopAll(): Promise<void> {
    for (const localId of [...this.processes.keys()]) await this.stop(localId)
  }
}

/** Distill a freeform goal into a short, readable title for the topbar and
 *  the plan's <h1>. The full goal still lives in the plan's Goal section and
 *  the system prompt — this is purely presentational so the header stops
 *  being a run-on restatement of the whole request. */
export function conciseTitle(goal: string): string {
  let s = goal.replace(/\s+/g, ' ').trim()
  // Peel conversational lead-ins ("I want you to go through…") repeatedly.
  const lead =
    /^(?:please|can you|could you|i(?:'d| would)? (?:really )?(?:want|like|need)(?: you)?(?: to)?|i want you to|help me|let'?s|we (?:need|want) to|go (?:through|over)|look (?:at|into)|review|fix)\s+/i
  let prev = ''
  while (s && s !== prev) {
    prev = s
    s = s.replace(lead, '')
  }
  // Keep the first clause only (before a comma/semicolon/colon/dash aside).
  const cut = s.search(/[,;:]|\s[—-]\s/)
  if (cut > 20) s = s.slice(0, cut)
  s = s.trim().replace(/[,\s]+$/, '')
  // Word-boundary length cap so the header never wraps into a paragraph.
  const MAX = 52
  if (s.length > MAX) {
    s = s.slice(0, MAX)
    const sp = s.lastIndexOf(' ')
    if (sp > 20) s = s.slice(0, sp)
    s = s.replace(/[,\s]+$/, '') + '…'
  }
  s = s.charAt(0).toUpperCase() + s.slice(1)
  return s || 'New plan'
}
