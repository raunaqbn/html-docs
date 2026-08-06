/**
 * Typed IPC contract between the Electron main process and the renderer.
 * The preload script exposes `window.htmldocs` implementing HtmlDocsApi;
 * `src/main/ipc.ts` registers the matching handlers. Channel names are
 * derived as `<namespace>:<method>` — keep this file dependency-free
 * (it is imported by main, preload, and renderer).
 */

export interface VaultDocMeta {
  docId: string
  /** Path relative to the vault root, POSIX separators. */
  relPath: string
  title: string
  /** File mtime, ms since epoch. */
  mtimeMs: number
}

export interface LoadedDoc {
  docId: string
  relPath: string
  title: string
  /** Shell HTML with {{region-xxx}} placeholders. */
  shellHtml: string
  regions: Record<string, string>
  mtimeMs: number
  /** True for blank/Notion-style docs (affects default prose styling). */
  isBlank: boolean
}

export interface VaultInfo {
  path: string
  docCount: number
}

export interface AppSettings {
  lastVaultPath: string | null
  projects: ProjectRef[]
  /** Non-secret configuration for the OpenAI-compatible chat lane. The key
   * itself is stored separately using Electron safeStorage. */
  aiProvider: AiProviderConfig
}

export interface ProjectRef {
  path: string
  name: string
  lastOpenedAt: string
}

export interface ProjectTaskSummary {
  projectPath: string
  projectName: string
  localId: string
  title: string
  kind: 'plan' | 'doc' | 'chat'
  createdAt: string
  model: string | null
}

export interface PullRequestInfo { number: number; title: string; url: string; state: string; isDraft: boolean; head: string; base: string; author: string; updatedAt: string }
export interface PluginInfo { id: string; version: string; scope: string; enabled: boolean; installPath: string }
export interface ScheduledTask { id: string; title: string; goal: string; time: string; /** JS weekday numbers (0 = Sunday); empty = every day. */ days: number[]; enabled: boolean; lastRunOn?: string }

export type AiProviderId = 'claude' | 'meta-muse' | 'openai-compatible'

export const META_MUSE_ENDPOINT = 'https://api.meta.ai/v1/chat/completions'
export const META_MUSE_MODEL = 'muse-spark-1.2'

export interface AiProviderConfig {
  id: AiProviderId
  /** Full chat-completions endpoint; works with Meta, OpenRouter, and compatible APIs. */
  endpoint: string
  model: string
}

/** Why a doc changed under the editor's feet. */
export type DocChangeReason = 'external' | 'rename'

export interface DocChangedEvent {
  docId: string
  doc: LoadedDoc
  reason: DocChangeReason
}

export type Unsubscribe = () => void

// Type-only re-export of the shared engine's op/result shapes (erased at
// runtime, so the preload bundle stays free of the editor package).
export type { StructuralOp, MutationResult } from '@html-docs/editor/mutations'
import type { StructuralOp, MutationResult } from '@html-docs/editor/mutations'

export interface LocalVersion {
  id: string
  name: string | null
  created_at: string
  author_type: 'human' | 'agent'
  agent_name: string | null
}

// Type-only — same erasure note as StructuralOp above.
export type { DbCommentRow } from '@html-docs/editor/model/comment-shape'
import type { DbCommentRow } from '@html-docs/editor/model/comment-shape'

export interface NewCommentInput {
  regionKey: string
  content: string
  parentId?: string | null
  selectedText?: string | null
  anchorOffset?: number | null
}

export interface HtmlDocsApi {
  vault: {
    /** Native folder picker; returns the chosen path or null. */
    pick(): Promise<string | null>
    /** Scan a folder as the active vault. */
    open(path: string): Promise<VaultInfo>
    listDocs(): Promise<VaultDocMeta[]>
    readDoc(docId: string): Promise<LoadedDoc>
    /** Persist one region's content (debounced file write in main). */
    saveRegion(docId: string, regionKey: string, content: string): Promise<void>
    /** Apply a structural mutation through the shared engine and persist. */
    applyStructural(docId: string, op: StructuralOp): Promise<MutationResult>
    updateTitle(docId: string, title: string): Promise<void>
    createDoc(opts: { title: string; folder?: string }): Promise<VaultDocMeta>
    deleteDoc(docId: string): Promise<void>
    /** Store image bytes under assets/ and return the portable relative src. */
    saveImage(docId: string, bytes: ArrayBuffer, ext: string): Promise<string>
    /** Restore a full snapshot (structural undo / version restore). */
    restoreSnapshot(
      docId: string,
      snapshot: { shellHtml: string; regions: Record<string, string> },
    ): Promise<void>
    onDocsListChanged(cb: (docs: VaultDocMeta[]) => void): Unsubscribe
    onDocChanged(cb: (e: DocChangedEvent) => void): Unsubscribe
  }
  versions: {
    list(docId: string): Promise<LocalVersion[]>
    create(docId: string, name?: string): Promise<LocalVersion | null>
    restore(docId: string, versionId: string): Promise<void>
    rename(docId: string, versionId: string, name: string): Promise<void>
    remove(docId: string, versionId: string): Promise<void>
  }
  comments: {
    /** Flat rows, oldest first — build the tree with buildCommentTree. */
    list(docId: string): Promise<DbCommentRow[]>
    create(docId: string, input: NewCommentInput): Promise<DbCommentRow>
    update(docId: string, commentId: string, content: string): Promise<void>
    toggleResolved(docId: string, commentId: string): Promise<void>
    remove(docId: string, commentId: string): Promise<void>
    onChanged(cb: (docId: string) => void): Unsubscribe
  }
  agents: {
    detect(): Promise<Record<string, { available: boolean; version?: string }>>
    list(): Promise<SessionSummary[]>
    get(localId: string): Promise<SessionSummary | null>
    /** Start a fresh chat session. */
    start(opts: {
      adapter: 'claude' | 'codex' | 'pi' | 'openai-compatible'
      permissionMode: AgentPermissionMode
      title?: string
      model?: string | null
      /** Tool names the CLI must refuse (--disallowedTools) — e.g. Ask mode
       *  blocks Write/Edit/Bash for read-only exploration. */
      disallowedTools?: string[]
    }): Promise<SessionSummary>
    /** Create plans/<slug>.html + start a plan-mode session bound to it. */
    startPlan(
      title: string,
      model?: string | null,
      permissionMode?: AgentPermissionMode,
    ): Promise<{ session: SessionSummary; planDocId: string }>
    /** Docsmith: doc-bound assistant session for the given vault doc. */
    startDocChat(docId: string, model?: string | null): Promise<SessionSummary>
    /** Resume a discovered (terminal-started) session inside the app. */
    resumeDiscovered(sessionId: string): Promise<SessionSummary>
    send(localId: string, text: string, images?: AgentImageInput[]): Promise<void>
    interrupt(localId: string): Promise<void>
    stop(localId: string): Promise<void>
    remove(localId: string): Promise<void>
    /** Delete a discovered terminal session's transcript (+ canvas mirrors). */
    deleteDiscovered(sessionId: string): Promise<void>
    setPermissionMode(localId: string, mode: AgentPermissionMode): Promise<void>
    submitPlan(localId: string): Promise<void>
    /** Open the next plan round: new plans/ file, new ledger row, round-aware
     *  draft instruction. Works for any session kind. */
    newPlanRound(localId: string, goal?: string): Promise<SessionSummary>
    /** Switch the model mid-session (fork-respawn, history preserved). */
    setModel(localId: string, model: string | null): Promise<void>
    providerConfig(): Promise<AiProviderConfig>
    setProviderConfig(config: AiProviderConfig): Promise<AiProviderConfig>
    setProviderApiKey(key: string): Promise<void>
    hasProviderApiKey(): Promise<boolean>
    listDiscovered(): Promise<DiscoveredSessionSummary[]>
    /** Persisted task index across registered projects; active state still
     * comes from the live Mission Control feed. */
    projectTasks(projects: ProjectRef[]): Promise<ProjectTaskSummary[]>
    onEvent(cb: (e: { localId: string; event: AgentUiEvent }) => void): Unsubscribe
    /** Mission Control: merged in-app + terminal sessions. */
    fleetList(): Promise<FleetSessionSummary[]>
    onFleetChanged(cb: () => void): Unsubscribe
    /** Live read-only mirror of a terminal session's transcript. */
    openMirror(sessionId: string): Promise<MirrorSnapshot>
    closeMirror(sessionId: string): Promise<void>
    onMirrorChanged(cb: (snap: MirrorSnapshot) => void): Unsubscribe
    /** Hook-written deliverable HTML for a terminal session, if any. */
    readStage(sessionId: string): Promise<StageContent>
    /** Working-tree diff stats for the vault (diff meter). */
    diffStat(): Promise<DiffStat>
    /** Full diff text: uncommitted work + committed-but-unpushed. */
    diffFull(): Promise<{ working: string; unpushed: string; capped: boolean }>
    /** Branch + ahead/behind/dirty state (drives the Push button). */
    gitSync(): Promise<GitSyncState>
    /** USER-GATED push of the committed work. Only ever called from the
     *  Push button — agents are told never to push themselves. */
    push(): Promise<{ ok: boolean; message: string }>
    /** Rename a session card (fleet key: app:<localId> / term:<sessionId>);
     *  empty string reverts to the auto-generated name. */
    setTitle(key: string, title: string): Promise<void>
    /** Token totals for one session's transcript. */
    sessionUsage(sessionId: string): Promise<UsageTotals>
    /** Project-wide usage: totals, per-day timeline, heaviest sessions. */
    usageReport(): Promise<UsageReport>
    /** Steering bridge to a live terminal session (delivered by hooks). */
    hasSteeringBridge(sessionId: string): Promise<boolean>
    sendSteering(sessionId: string, text: string): Promise<SteeringMessage>
    listSteering(sessionId: string): Promise<SteeringMessage[]>
  }
  integrations: {
    pullRequests(): Promise<{ available: boolean; message: string; pullRequests: PullRequestInfo[] }>
    createPullRequest(input: { title: string; body: string; base: string; draft: boolean }): Promise<{ ok: boolean; message: string; url: string | null }>
    plugins(): Promise<{ available: boolean; message: string; plugins: PluginInfo[] }>
    setPluginEnabled(id: string, enabled: boolean): Promise<{ ok: boolean; message: string }>
    installPlugin(id: string): Promise<{ ok: boolean; message: string }>
    schedules(): Promise<ScheduledTask[]>
    saveSchedules(tasks: ScheduledTask[]): Promise<ScheduledTask[]>
  }
  sync: {
    /** Store (or clear with '') the account credential via safeStorage. */
    setApiKey(key: string): Promise<void>
    hasApiKey(): Promise<boolean>
    /** 'device' = login-derived hds_ session; 'key' = legacy pasted hdk_ key. */
    credentialKind(): Promise<'device' | 'key' | null>
    /** Browser-approval sign-in: opens the default browser and resolves
     *  once the user approves/denies (or the handshake expires). */
    signIn(): Promise<
      | { status: 'approved'; userName: string }
      | { status: 'denied' }
      | { status: 'expired' }
      | { status: 'cancelled' }
    >
    signInCancel(): Promise<void>
    /** Revoke the device session server-side and clear it locally. */
    signOut(): Promise<void>
    /** Cloud docs merged with local sync state. */
    list(): Promise<CloudDocViewSummary[]>
    /** Docs + folders + sites for the library screen. `cached: true`
     *  returns the last snapshot instantly (null before the first fetch). */
    library(opts?: { cached?: boolean }): Promise<CloudLibraryView | null>
    pull(cloudId: string, opts?: { force?: boolean }): Promise<{ relPath: string }>
    push(cloudId: string, opts?: { force?: boolean }): Promise<void>
    /** Publish a vault doc (first publish creates + links; later ones push). */
    publish(docId: string): Promise<{ url: string }>
    /** "Empty page" card: blank cloud doc, pulled + linked, ready to open. */
    createEmptyDoc(title: string): Promise<{ cloudId: string }>
    /** "Import a doc" card: file picker → publish → pull. Null on cancel. */
    importDocFile(): Promise<{ cloudId: string } | null>
    createFolder(name: string): Promise<void>
  }
  settings: {
    get(): Promise<AppSettings>
    set(patch: Partial<AppSettings>): Promise<void>
  }
  debug: {
    /** Smoke-test flags wired from env vars; all falsy in normal runs. */
    flags(): Promise<{
      autoOpenFirstDoc: boolean
      autoOpenSession: string | null
      stageDocRelPath: string | null
      startPlanGoal: string | null
      /** Screenshot harness run — the stage iframe relaxes its sandbox so
       *  capturePage can composite it (OOPIFs capture blank otherwise). */
      screenshotMode: boolean
      /** Pre-select a Mission Control status view (active|recent|idle). */
      mcTab: string | null
      /** Pre-select a session canvas tab by id (status|summary|diff|…). */
      sessionTab: string | null
      /** Open a rail view directly (settings|mission|docs|cloud). */
      openView: string | null
    }>
  }
}

export type CloudSyncStatus =
  | 'not-pulled'
  | 'in-sync'
  | 'local-changes'
  | 'remote-changes'
  | 'conflict'
  | 'missing-local'

export interface CloudDocViewSummary {
  id: string
  title: string
  updated_at: string
  visibility: string
  published_slug: string | null
  status: CloudSyncStatus
  relPath: string | null
  /** Absent until the server ships folder_id on the list endpoint. */
  folder_id?: string | null
}

export interface CloudFolderSummary {
  id: string
  parent_folder_id: string | null
  title: string
  visibility: string
  updated_at: string
}

export interface CloudSiteSummary {
  id: string
  folder_id: string
  slug: string
  name: string | null
  access: string
  published_at: string | null
  updated_at: string
}

/** One-call payload for the Cloud library screen. */
export interface CloudLibraryView {
  docs: CloudDocViewSummary[]
  folders: CloudFolderSummary[]
  sites: CloudSiteSummary[]
  baseUrl: string
  fetchedAt: string
}

export type AgentPermissionMode = 'plan' | 'default' | 'acceptEdits' | 'bypassPermissions'

export interface ChatMessageSummary {
  role: 'user' | 'assistant' | 'tool' | 'system'
  text: string
  toolName?: string
  ts: string
  /** Filenames of images the user attached to this message (for display). */
  attachments?: string[]
}

/** An image attached to a chat message, sent to the agent as a base64
 *  content block. `data` is base64 without the data: URI prefix. */
export interface AgentImageInput {
  name: string
  mediaType: string
  data: string
}

// ── The artifact ledger ─────────────────────────────────────────────────
// A session is a flight of rounds: plan → review → approve → execute →
// summarize. Every artifact a session produces is an append-only ledger row;
// canvas tabs derive 1:1 from rows, labels from `role` — never a fallback
// chain. relPath is the key; docId is resolved lazily at read time.

export type ArtifactRole = 'plan' | 'deliverable' | 'summary'
export type ArtifactStatus =
  | 'drafting'
  | 'review'
  | 'approved'
  | 'executing'
  | 'done'
  | 'superseded'

export interface SessionArtifact {
  id: string
  role: ArtifactRole
  /** Plan round this artifact belongs to (1, 2, 3…). */
  round: number
  /** Vault-relative path — the stable key for the artifact's doc. */
  relPath: string
  status: ArtifactStatus
  createdAt: string
  approvedAt?: string
  /** Vault version snapshot captured at approval (the freeze point). */
  versionId?: string
}

export interface SessionSummary {
  localId: string
  adapter: 'claude' | 'codex' | 'pi' | 'openai-compatible'
  sessionId: string | null
  title: string
  permissionMode: AgentPermissionMode
  kind: 'plan' | 'doc' | 'chat'
  model: string | null
  planDocId: string | null
  planSubmitted: boolean
  /** Latest TodoWrite, normalized for the plan rail. */
  todos: PlanStep[]
  /** Current deliverable doc (last plans/ or debriefs/ file written,
   *  falling back to the bound plan doc). */
  stageDocId: string | null
  /** Every plan doc this session authored, first-seen order — one preserved
   *  Plan tab each. Always includes the bound plan. */
  planDocIds: string[]
  /** The artifact ledger with docIds resolved at read time (null while the
   *  vault hasn't indexed a fresh file yet). */
  artifacts: (SessionArtifact & { docId: string | null })[]
  messages: ChatMessageSummary[]
  createdAt: string
  running: boolean
  busy: boolean
}

export interface DiscoveredSessionSummary {
  sessionId: string
  adapter: 'claude'
  preview: string
  title: string | null
  mtimeMs: number
}

// ── Mission Control (fleet + terminal-session mirror) ──────────────────

export interface FleetSessionSummary {
  origin: 'app' | 'terminal'
  /** Stable list key: `app:<localId>` or `term:<sessionId>`. */
  key: string
  localId: string | null
  sessionId: string | null
  title: string
  status: 'working' | 'idle' | 'stopped'
  /** Most recent step/activity — the card's one-liner. */
  step: string
  updatedAtMs: number
  /** True when Session Canvas hooks track this session (cloud doc exists). */
  hasCanvas: boolean
  canvasUrl: string | null
  kind: 'plan' | 'doc' | 'chat' | 'terminal'
  /** Plan rounds this session has opened (app sessions; 0 = none yet). */
  rounds?: number
  /** Checklist progress (planned steps done/total), when the session has one. */
  steps?: { done: number; total: number }
  /** Resolved execution identity, when the harness owns the session. */
  adapter?: 'claude' | 'codex' | 'pi' | 'openai-compatible'
  model?: string | null
  /** Presentation-only lifecycle hint for cards and Mission Control. */
  phase?: 'planning' | 'executing' | 'complete' | 'idle'
}

export interface ActivityEntry {
  ts: string
  tool: string
  detail: string
}

export interface PlanStep {
  status: 'done' | 'doing' | 'todo'
  text: string
}

/** Normalized live view of a terminal session's transcript. */
export interface MirrorSnapshot {
  sessionId: string
  title: string | null
  messages: ChatMessageSummary[]
  activity: ActivityEntry[]
  todos: PlanStep[]
  /** Latest plan-mode markdown (~/.claude/plans/*.md) seen in the transcript. */
  planMarkdown: string | null
  mtimeMs: number
  /** True while the assistant is mid-turn (derived from the transcript's last
   *  message, not file freshness). False once a turn ends / awaits input. */
  turnActive: boolean
}

/** Current deliverable for the stage hero panel. */
export interface StageContent {
  source: 'stage' | 'debrief' | null
  html: string | null
}

export interface DiffStat {
  isRepo: boolean
  files: number
  insertions: number
  deletions: number
}

// ── Token usage (read from transcripts) ─────────────────────────────────

export interface UsageTotals {
  input: number
  output: number
  cacheRead: number
  cacheWrite: number
  messages: number
}

export interface UsageDay extends UsageTotals {
  day: string
}

export interface UsageReport {
  totals: UsageTotals
  days: UsageDay[]
  sessions: Array<UsageTotals & { sessionId: string }>
}

/** Branch + sync state: what's committed-but-unpushed, what's still dirty. */
export interface GitSyncState {
  isRepo: boolean
  branch: string
  ahead: number
  behind: number
  noUpstream: boolean
  dirtyFiles: number
}

/** A message queued for a terminal session via the local steering file. */
export interface SteeringMessage {
  id: string
  ts: string
  author: string
  text: string
  /** True once a hook consumed it (id appears in the session's seen set). */
  delivered: boolean
}

/** Renderer-facing agent events (a subset of the adapter's AgentEvent). */
export type AgentUiEvent =
  | { type: 'session-started'; sessionId: string }
  | { type: 'text-delta'; text: string }
  | { type: 'assistant-message'; text: string }
  | { type: 'tool-use'; toolName: string; inputPreview: string; toolUseId: string; input?: unknown }
  | { type: 'tool-result'; toolUseId: string; isError: boolean }
  | { type: 'turn-complete'; isError: boolean; resultText: string }
  | { type: 'stderr'; text: string }
  | { type: 'exit'; code: number | null }

/** Request/response channels handled with ipcMain.handle. */
export const INVOKE_CHANNELS = [
  'vault:pick',
  'vault:open',
  'vault:listDocs',
  'vault:readDoc',
  'vault:saveRegion',
  'vault:applyStructural',
  'vault:updateTitle',
  'vault:createDoc',
  'vault:deleteDoc',
  'vault:saveImage',
  'vault:restoreSnapshot',
  'versions:list',
  'versions:create',
  'versions:restore',
  'versions:rename',
  'versions:remove',
  'settings:get',
  'settings:set',
  'debug:flags',
] as const

/** Main → renderer push events. */
export const EVENT_CHANNELS = ['vault:docsListChanged', 'vault:docChanged'] as const

export type InvokeChannel = (typeof INVOKE_CHANNELS)[number]
export type EventChannel = (typeof EVENT_CHANNELS)[number]
