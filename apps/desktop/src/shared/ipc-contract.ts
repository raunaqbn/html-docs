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
      adapter: 'claude' | 'codex'
      permissionMode: AgentPermissionMode
      title?: string
      model?: string | null
    }): Promise<SessionSummary>
    /** Create plans/<slug>.html + start a plan-mode session bound to it. */
    startPlan(title: string, model?: string | null): Promise<{ session: SessionSummary; planDocId: string }>
    /** Docsmith: doc-bound assistant session for the given vault doc. */
    startDocChat(docId: string, model?: string | null): Promise<SessionSummary>
    /** Resume a discovered (terminal-started) session inside the app. */
    resumeDiscovered(sessionId: string): Promise<SessionSummary>
    send(localId: string, text: string): Promise<void>
    interrupt(localId: string): Promise<void>
    stop(localId: string): Promise<void>
    remove(localId: string): Promise<void>
    setPermissionMode(localId: string, mode: AgentPermissionMode): Promise<void>
    submitPlan(localId: string): Promise<void>
    listDiscovered(): Promise<DiscoveredSessionSummary[]>
    onEvent(cb: (e: { localId: string; event: AgentUiEvent }) => void): Unsubscribe
  }
  sync: {
    /** Store (or clear with '') the hdk_ API key via safeStorage. */
    setApiKey(key: string): Promise<void>
    hasApiKey(): Promise<boolean>
    /** Cloud docs merged with local sync state. */
    list(): Promise<CloudDocViewSummary[]>
    pull(cloudId: string, opts?: { force?: boolean }): Promise<{ relPath: string }>
    push(cloudId: string, opts?: { force?: boolean }): Promise<void>
  }
  settings: {
    get(): Promise<AppSettings>
    set(patch: Partial<AppSettings>): Promise<void>
  }
  debug: {
    /** Smoke-test flags wired from env vars; all false in normal runs. */
    flags(): Promise<{ autoOpenFirstDoc: boolean }>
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
}

export type AgentPermissionMode = 'plan' | 'default' | 'acceptEdits' | 'bypassPermissions'

export interface ChatMessageSummary {
  role: 'user' | 'assistant' | 'tool' | 'system'
  text: string
  toolName?: string
  ts: string
}

export interface SessionSummary {
  localId: string
  adapter: 'claude' | 'codex'
  sessionId: string | null
  title: string
  permissionMode: AgentPermissionMode
  kind: 'plan' | 'doc' | 'chat'
  model: string | null
  planDocId: string | null
  planSubmitted: boolean
  messages: ChatMessageSummary[]
  createdAt: string
  running: boolean
  busy: boolean
}

export interface DiscoveredSessionSummary {
  sessionId: string
  adapter: 'claude'
  preview: string
  mtimeMs: number
}

/** Renderer-facing agent events (a subset of the adapter's AgentEvent). */
export type AgentUiEvent =
  | { type: 'session-started'; sessionId: string }
  | { type: 'text-delta'; text: string }
  | { type: 'assistant-message'; text: string }
  | { type: 'tool-use'; toolName: string; inputPreview: string; toolUseId: string }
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
