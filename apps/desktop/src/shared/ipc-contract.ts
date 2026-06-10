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

export interface HtmlDocsApi {
  vault: {
    /** Native folder picker; returns the chosen path or null. */
    pick(): Promise<string | null>
    /** Scan a folder as the active vault. */
    open(path: string): Promise<VaultInfo>
    listDocs(): Promise<VaultDocMeta[]>
    readDoc(docId: string): Promise<LoadedDoc>
    onDocsListChanged(cb: (docs: VaultDocMeta[]) => void): Unsubscribe
    onDocChanged(cb: (e: DocChangedEvent) => void): Unsubscribe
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

/** Request/response channels handled with ipcMain.handle. */
export const INVOKE_CHANNELS = [
  'vault:pick',
  'vault:open',
  'vault:listDocs',
  'vault:readDoc',
  'settings:get',
  'settings:set',
] as const

/** Main → renderer push events. */
export const EVENT_CHANNELS = ['vault:docsListChanged', 'vault:docChanged'] as const

export type InvokeChannel = (typeof INVOKE_CHANNELS)[number]
export type EventChannel = (typeof EVENT_CHANNELS)[number]
