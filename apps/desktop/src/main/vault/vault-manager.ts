/**
 * The active vault: a user-chosen folder of .html documents. Single owner
 * of vault state — the docId → relPath index, the in-memory models of open
 * docs, the debounced write pipeline, and structural mutations through the
 * shared engine. The watcher (watcher.ts) feeds external changes back in
 * through applyExternalChange.
 *
 * Write model: region edits update the in-memory model immediately and
 * debounce a full reconstructHtml → atomic file write (1s). Structural ops
 * write synchronously. Every write records a content hash so the watcher
 * can tell our writes from external ones.
 */

import { promises as fs } from 'node:fs'
import { createHash, randomUUID } from 'node:crypto'
import path from 'node:path'
import { extractTitle, parseHtml, reconstructHtml } from '@html-docs/editor/parser'
import {
  applyStructuralOp,
  type StructuralOp,
  type MutationResult,
} from '@html-docs/editor/mutations'
import type { VaultDocMeta, VaultInfo, LoadedDoc } from '../../shared/ipc-contract'
import {
  atomicWrite,
  extractDocId,
  provisionalId,
  readVaultDoc,
  toPortableUrls,
  withDocId,
} from './doc-file'
import { createVersion } from '../store/versions-store'

const SKIP_DIRS = new Set(['.htmldocs', 'node_modules', '.git'])

/** Markers that the vault root is a code repository rather than a pure
 *  document folder. In repo vaults only DOC_DIRS (plus root-level .html)
 *  are indexed — otherwise app source like src/renderer/index.html shows
 *  up as a "document" and deleting it deletes source code. */
const REPO_MARKERS = ['package.json', 'pnpm-workspace.yaml', 'Cargo.toml', 'go.mod', 'pyproject.toml']
const DOC_DIRS = new Set(['plans', 'debriefs', 'canvas', 'cloud', 'docs'])
const WRITE_DEBOUNCE_MS = 1000
const VERSION_IDLE_MS = 30_000

interface DocModel {
  docId: string
  relPath: string
  /** Display-space (vault:// asset urls) shell + regions. */
  shellHtml: string
  regions: Record<string, string>
  title: string
  isBlank: boolean
}

export interface VaultEvents {
  onDocsListChanged(docs: VaultDocMeta[]): void
  onDocChanged(docId: string, doc: LoadedDoc, reason: 'external' | 'rename'): void
}

export class VaultManager {
  private root: string | null = null
  /** docId (including provisional + alias ids) → relPath */
  private index = new Map<string, string>()
  private metaCache = new Map<string, VaultDocMeta>()
  private models = new Map<string, DocModel>()
  private writeTimers = new Map<string, NodeJS.Timeout>()
  private versionTimers = new Map<string, NodeJS.Timeout>()
  /** relPath → sha1 of the content we last wrote (self-write suppression). */
  private lastWrittenHash = new Map<string, string>()
  private events: VaultEvents | null = null

  setEvents(events: VaultEvents): void {
    this.events = events
  }

  get rootPath(): string | null {
    return this.root
  }

  isOwnWrite(relPath: string, content: string): boolean {
    return this.lastWrittenHash.get(relPath) === sha1(content)
  }

  async open(rootPath: string): Promise<VaultInfo> {
    const stat = await fs.stat(rootPath)
    if (!stat.isDirectory()) throw new Error(`Not a directory: ${rootPath}`)
    // Flush pending writes of the previous vault before switching.
    for (const docId of [...this.writeTimers.keys()]) await this.flushWrite(docId)
    this.root = rootPath
    this.models.clear()
    this.lastWrittenHash.clear()
    await this.rescan()
    return { path: rootPath, docCount: this.metaCache.size }
  }

  /** True when the open vault is a code repository (see REPO_MARKERS). */
  isRepoVault = false

  async rescan(): Promise<VaultDocMeta[]> {
    if (!this.root) throw new Error('No vault open')
    this.index.clear()
    this.metaCache.clear()

    this.isRepoVault = (
      await Promise.all(
        REPO_MARKERS.map((m) =>
          fs.access(path.join(this.root!, m)).then(
            () => true,
            () => false,
          ),
        ),
      )
    ).some(Boolean)

    const walk = async (dir: string, isRoot: boolean): Promise<void> => {
      const entries = await fs.readdir(dir, { withFileTypes: true })
      for (const entry of entries) {
        if (entry.isDirectory()) {
          if (SKIP_DIRS.has(entry.name) || entry.name.startsWith('.')) continue
          // Repo vaults: recurse only into document folders, so source
          // HTML (src/renderer/index.html…) never becomes a "document".
          if (this.isRepoVault && isRoot && !DOC_DIRS.has(entry.name)) continue
          await walk(path.join(dir, entry.name), false)
          continue
        }
        if (!entry.name.toLowerCase().endsWith('.html')) continue
        const abs = path.join(dir, entry.name)
        const relPath = path.relative(this.root!, abs).split(path.sep).join('/')
        try {
          await this.indexFile(relPath)
        } catch (err) {
          console.warn(`[vault] skipping unreadable file ${relPath}:`, err)
        }
      }
    }
    await walk(this.root, true)
    return this.listDocs()
  }

  private async indexFile(relPath: string): Promise<VaultDocMeta> {
    const abs = path.join(this.root!, relPath)
    const [raw, stat] = await Promise.all([fs.readFile(abs, 'utf8'), fs.stat(abs)])
    const embedded = extractDocId(raw)
    const docId = embedded ?? provisionalId(relPath)
    const meta: VaultDocMeta = {
      docId,
      relPath,
      title: extractTitle(raw) || path.basename(relPath, '.html'),
      mtimeMs: stat.mtimeMs,
    }
    this.index.set(docId, relPath)
    // A doc opened under a provisional id gets a real UUID injected on its
    // first save — keep serving the provisional id as an alias.
    if (embedded) this.index.set(provisionalId(relPath), relPath)
    this.metaCache.set(relPath, meta)
    return meta
  }

  listDocs(): VaultDocMeta[] {
    return [...this.metaCache.values()].sort((a, b) => b.mtimeMs - a.mtimeMs)
  }

  async readDoc(docId: string): Promise<LoadedDoc> {
    if (!this.root) throw new Error('No vault open')
    const relPath = this.index.get(docId)
    if (!relPath) throw new Error(`Unknown document: ${docId}`)
    const loaded = await readVaultDoc(this.root, relPath, docId)
    this.models.set(docId, {
      docId,
      relPath,
      shellHtml: loaded.shellHtml,
      regions: { ...loaded.regions },
      title: loaded.title,
      isBlank: loaded.isBlank,
    })
    return loaded
  }

  private model(docId: string): DocModel {
    const m = this.models.get(docId)
    if (!m) throw new Error(`Document not open: ${docId}`)
    return m
  }

  // ── Write pipeline ──────────────────────────────────────────────────

  saveRegion(docId: string, regionKey: string, content: string): void {
    const m = this.model(docId)
    m.regions[regionKey] = content
    this.scheduleWrite(docId)
  }

  private scheduleWrite(docId: string): void {
    clearTimeout(this.writeTimers.get(docId))
    this.writeTimers.set(
      docId,
      setTimeout(() => void this.flushWrite(docId).catch(console.error), WRITE_DEBOUNCE_MS),
    )
    this.scheduleVersionCapture(docId)
  }

  async flushWrite(docId: string): Promise<void> {
    clearTimeout(this.writeTimers.get(docId))
    this.writeTimers.delete(docId)
    const m = this.models.get(docId)
    if (!m || !this.root) return

    let full = reconstructHtml(m.shellHtml, m.regions)
    full = toPortableUrls(full, m.relPath)

    // First save of a file that had no identity: inject a real UUID and
    // alias it so both ids keep resolving this session.
    if (!extractDocId(full)) {
      const realId = m.docId.startsWith('path:') ? randomUUID() : m.docId
      full = withDocId(full, realId)
      this.index.set(realId, m.relPath)
    }

    const abs = path.join(this.root, m.relPath)
    this.lastWrittenHash.set(m.relPath, sha1(full))
    await atomicWrite(abs, full)

    const meta = this.metaCache.get(m.relPath)
    if (meta) {
      meta.mtimeMs = Date.now()
      meta.title = m.title
      this.events?.onDocsListChanged(this.listDocs())
    }
  }

  async applyStructural(docId: string, op: StructuralOp): Promise<MutationResult> {
    const m = this.model(docId)
    const result = applyStructuralOp(m.shellHtml, op)
    if (!result.ok) return result

    if (result.shellChanged) m.shellHtml = result.newHtml
    for (const [key, content] of Object.entries(result.updateRegions)) m.regions[key] = content
    for (const [key, content] of Object.entries(result.insertRegions)) m.regions[key] = content
    for (const key of result.deleteRegionKeys) delete m.regions[key]

    await this.flushWrite(docId)
    this.scheduleVersionCapture(docId)
    return result
  }

  async updateTitle(docId: string, title: string): Promise<void> {
    const m = this.model(docId)
    m.title = title
    const safe = title.replace(/&/g, '&amp;').replace(/</g, '&lt;')
    if (/<title[^>]*>[\s\S]*?<\/title>/i.test(m.shellHtml)) {
      m.shellHtml = m.shellHtml.replace(/<title[^>]*>[\s\S]*?<\/title>/i, `<title>${safe}</title>`)
    } else if (/<head[^>]*>/i.test(m.shellHtml)) {
      m.shellHtml = m.shellHtml.replace(/<head([^>]*)>/i, `<head$1><title>${safe}</title>`)
    }
    await this.flushWrite(docId)
  }

  async restoreSnapshot(
    docId: string,
    snapshot: { shellHtml: string; regions: Record<string, string> },
  ): Promise<void> {
    const m = this.model(docId)
    m.shellHtml = snapshot.shellHtml
    m.regions = { ...snapshot.regions }
    m.title = extractTitle(snapshot.shellHtml) || m.title
    await this.flushWrite(docId)
  }

  async createDoc(opts: {
    title: string
    folder?: string
    /** Optional body markup replacing the default empty paragraph. */
    bodyHtml?: string
    /** Optional extra markup injected into <head> (e.g. plan-scaffold styles). */
    headHtml?: string
  }): Promise<VaultDocMeta> {
    if (!this.root) throw new Error('No vault open')
    const docId = randomUUID()
    const slugBase =
      opts.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60) || 'untitled'
    const folder = opts.folder?.replace(/^\/+|\/+$/g, '') ?? ''
    let relPath = folder ? `${folder}/${slugBase}.html` : `${slugBase}.html`
    for (let n = 2; this.metaCache.has(relPath); n++) {
      relPath = folder ? `${folder}/${slugBase}-${n}.html` : `${slugBase}-${n}.html`
    }

    const safe = opts.title.replace(/&/g, '&amp;').replace(/</g, '&lt;')
    // Parse + reconstruct so the file is born with data-editable-region
    // attributes — agents and external editors then edit inside stable
    // regions from the very first revision (comment anchors depend on it).
    const raw = blankDocTemplate(safe, docId, opts.bodyHtml, opts.headHtml)
    const parsed = parseHtml(raw, { allowInlineScripts: true })
    const html = reconstructHtml(parsed.shellHtml, parsed.regions)
    const abs = path.join(this.root, relPath)
    await fs.mkdir(path.dirname(abs), { recursive: true })
    this.lastWrittenHash.set(relPath, sha1(html))
    await atomicWrite(abs, html)

    const meta = await this.indexFile(relPath)
    this.events?.onDocsListChanged(this.listDocs())
    return meta
  }

  async deleteDoc(docId: string): Promise<void> {
    if (!this.root) throw new Error('No vault open')
    const relPath = this.index.get(docId)
    if (!relPath) return
    await fs.rm(path.join(this.root, relPath), { force: true })
    this.forgetPath(relPath)
    this.events?.onDocsListChanged(this.listDocs())
  }

  async saveImage(docId: string, bytes: ArrayBuffer, ext: string): Promise<string> {
    if (!this.root) throw new Error('No vault open')
    const m = this.model(docId)
    const safeExt = ext.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'png'
    const name = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${safeExt}`
    const docDir = path.posix.dirname(m.relPath)
    const relAsset = docDir === '.' ? `assets/${name}` : `${docDir}/assets/${name}`
    const abs = path.join(this.root, relAsset)
    await fs.mkdir(path.dirname(abs), { recursive: true })
    await fs.writeFile(abs, Buffer.from(bytes))
    // Display-space URL — the renderer inserts it as-is; the write path
    // maps it back to a doc-relative src in the saved file.
    return `vault://doc/${relAsset}`
  }

  // ── Versions ────────────────────────────────────────────────────────

  private scheduleVersionCapture(docId: string): void {
    clearTimeout(this.versionTimers.get(docId))
    this.versionTimers.set(
      docId,
      setTimeout(() => void this.captureVersion(docId).catch(console.error), VERSION_IDLE_MS),
    )
  }

  async captureVersion(
    docId: string,
    opts: { name?: string; authorType?: 'human' | 'agent'; agentName?: string } = {},
  ) {
    const m = this.models.get(docId)
    if (!m || !this.root) return null
    return createVersion(
      this.root,
      this.canonicalId(m),
      {
        title: m.title,
        html_content: m.shellHtml,
        regions: Object.entries(m.regions).map(([region_key, content]) => ({
          region_key,
          content,
        })),
      },
      opts,
    )
  }

  /** Prefer the embedded UUID over a provisional path id for sidecar keys. */
  canonicalId(m: { docId: string; relPath: string }): string {
    if (!m.docId.startsWith('path:')) return m.docId
    for (const [id, rel] of this.index) {
      if (rel === m.relPath && !id.startsWith('path:')) return id
    }
    return m.docId
  }

  resolveCanonicalId(docId: string): string {
    const relPath = this.index.get(docId)
    if (!relPath) return docId
    return this.canonicalId({ docId, relPath })
  }

  // ── External changes (fed by the watcher) ───────────────────────────

  /** Whether a relPath is eligible to be a document under the current
   *  vault policy (repo vaults index only root-level .html + DOC_DIRS). */
  isIndexablePath(relPath: string): boolean {
    if (!relPath.toLowerCase().endsWith('.html')) return false
    if (!this.isRepoVault) return true
    const top = relPath.split('/')[0]
    return !relPath.includes('/') || DOC_DIRS.has(top)
  }

  async applyExternalChange(relPath: string): Promise<void> {
    if (!this.root) return
    if (!this.isIndexablePath(relPath)) return
    const previous = this.metaCache.get(relPath)
    let meta: VaultDocMeta
    try {
      meta = await this.indexFile(relPath)
    } catch {
      return // unreadable mid-write; the next event retries
    }
    this.events?.onDocsListChanged(this.listDocs())

    // If the doc is open, snapshot before clobbering (the agent/external
    // tool may have rewritten heavily), then reload the model and notify.
    const openId = [...this.models.keys()].find((id) => this.models.get(id)!.relPath === relPath)
    if (!openId) return
    await this.captureVersion(openId).catch(() => {})
    const loaded = await readVaultDoc(this.root, relPath, openId)
    const m = this.models.get(openId)!
    m.shellHtml = loaded.shellHtml
    m.regions = { ...loaded.regions }
    m.title = loaded.title
    m.isBlank = loaded.isBlank
    this.events?.onDocChanged(openId, loaded, 'external')
    void previous
  }

  /** relPath → timer; a rename surfaces as unlink+add, so removals get a
   *  grace period during which a matching add (same embedded id) turns the
   *  pair into a rename instead of a delete. */
  private pendingRemovals = new Map<string, NodeJS.Timeout>()

  handleFileAdded(relPath: string): void {
    if (!this.isIndexablePath(relPath)) return
    void (async () => {
      const abs = path.join(this.root!, relPath)
      const raw = await fs.readFile(abs, 'utf8')
      // Echo of our own atomic-rename write — already indexed.
      if (this.isOwnWrite(relPath, raw)) return

      const embedded = extractDocId(raw)
      if (embedded) {
        const oldRelPath = this.index.get(embedded)
        if (oldRelPath && oldRelPath !== relPath && this.pendingRemovals.has(oldRelPath)) {
          // Rename: cancel the removal and move everything to the new path.
          clearTimeout(this.pendingRemovals.get(oldRelPath))
          this.pendingRemovals.delete(oldRelPath)
          this.movePath(oldRelPath, relPath)
          await this.indexFile(relPath)
          this.events?.onDocsListChanged(this.listDocs())
          const openId = [...this.models.keys()].find(
            (id) => this.models.get(id)!.relPath === relPath,
          )
          if (openId && this.root) {
            const loaded = await readVaultDoc(this.root, relPath, openId)
            this.events?.onDocChanged(openId, loaded, 'rename')
          }
          return
        }
      }

      // A save that surfaces as 'add' rather than 'change' — an atomic
      // temp→rename write, or macOS/chokidar coalescing a create+rewrite (the
      // plan scaffold immediately overwritten by the agent's draft) into a
      // single event — must still refresh an already-open doc. Route it
      // through the external-change path so the open model reloads and
      // onDocChanged fires; otherwise the editor/stage keeps rendering stale
      // content (the scaffold) even though disk holds the new draft. Cancel
      // any pending self-removal for this path so the reindex isn't undone.
      const pending = this.pendingRemovals.get(relPath)
      if (pending) {
        clearTimeout(pending)
        this.pendingRemovals.delete(relPath)
      }
      const isOpen = [...this.models.values()].some((m) => m.relPath === relPath)
      if (isOpen) {
        await this.applyExternalChange(relPath)
      } else {
        await this.indexFile(relPath)
        this.events?.onDocsListChanged(this.listDocs())
      }
    })().catch(() => {})
  }

  handleFileRemoved(relPath: string): void {
    clearTimeout(this.pendingRemovals.get(relPath))
    this.pendingRemovals.set(
      relPath,
      setTimeout(() => {
        this.pendingRemovals.delete(relPath)
        this.forgetPath(relPath)
        this.events?.onDocsListChanged(this.listDocs())
      }, 750),
    )
  }

  private movePath(oldRelPath: string, newRelPath: string): void {
    this.metaCache.delete(oldRelPath)
    for (const [id, rel] of [...this.index]) {
      if (rel === oldRelPath) this.index.set(id, newRelPath)
    }
    for (const m of this.models.values()) {
      if (m.relPath === oldRelPath) m.relPath = newRelPath
    }
    const hash = this.lastWrittenHash.get(oldRelPath)
    if (hash !== undefined) {
      this.lastWrittenHash.delete(oldRelPath)
      this.lastWrittenHash.set(newRelPath, hash)
    }
  }

  private forgetPath(relPath: string): void {
    this.metaCache.delete(relPath)
    for (const [id, rel] of [...this.index]) {
      if (rel === relPath) this.index.delete(id)
    }
    for (const [id, m] of [...this.models]) {
      if (m.relPath === relPath) this.models.delete(id)
    }
    this.lastWrittenHash.delete(relPath)
  }
}

function sha1(content: string): string {
  return createHash('sha1').update(content, 'utf8').digest('hex')
}

function blankDocTemplate(
  safeTitle: string,
  docId: string,
  bodyHtml?: string,
  headHtml?: string,
): string {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="htmldocs-id" content="${docId}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${safeTitle}</title>
<style>
  body.blank-doc { max-width: 720px; margin: 0 auto; padding: 48px 24px;
    font-family: Inter, system-ui, -apple-system, sans-serif; color: #1a1915;
    background: #faf9f5; line-height: 1.6; }
  body.blank-doc h1, body.blank-doc h2 { font-family: Georgia, serif; }
  body.blank-doc h1 { font-size: 2rem; }
</style>
${headHtml ?? ''}
</head>
<body class="blank-doc">
<h1>${safeTitle}</h1>
${bodyHtml ?? '<p></p>'}
</body>
</html>
`
}

/** Head styles that turn the initial plan scaffold into a design-system doc
 *  the moment "New plan" is clicked — so the stage looks intentional and the
 *  Approve button is present before the agent has drafted anything. Overrides
 *  the blank-doc defaults; the agent replaces the whole file as it drafts. */
export const PLAN_HEAD_STYLE = `<style>
  body.blank-doc{max-width:none;margin:0;padding:40px 48px;background:#fff;color:#4A4540;
    font-family:Inter,system-ui,-apple-system,sans-serif;line-height:1.65;font-size:14.5px}
  body.blank-doc h1{font-family:Georgia,serif;font-weight:400;font-size:34px;color:#1E1B16;
    line-height:1.15;margin:0 0 6px;max-width:720px}
  body.blank-doc h1::before{content:"IMPLEMENTATION PLAN";display:block;
    font-family:Inter,system-ui,sans-serif;font-size:11px;font-weight:700;
    letter-spacing:.16em;color:#BC5B3C;margin-bottom:14px}
  body.blank-doc h2{font-family:Georgia,serif;font-weight:400;font-size:21px;color:#1E1B16;
    margin:26px 0 8px;max-width:720px}
  body.blank-doc p,body.blank-doc li{max-width:720px}
  .plan-status{display:inline-flex;align-items:center;gap:8px;font-size:11px;font-weight:600;
    color:#BC5B3C;background:#F4E8E3;border-radius:20px;padding:5px 13px;margin:6px 0 20px}
  .plan-status::before{content:"";width:7px;height:7px;border-radius:50%;background:#BC5B3C;
    animation:hd-plan-pulse 1.1s ease-in-out infinite}
  @keyframes hd-plan-pulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.3;transform:scale(.55)}}
  .plan-ph{color:#8A857C;font-style:italic}
  .plan-diagram{max-width:720px;border:1px dashed #D8D3C7;border-radius:8px;background:#FAF8F3;
    padding:30px;text-align:center;color:#8A857C;font-size:13px;margin:16px 0}
  .plan-actions{max-width:720px;margin:30px 0 8px;padding-top:22px;border-top:1px solid #E8E3D8}
  .plan-actions button{background:#BC5B3C;color:#fff;border:none;border-radius:6px;padding:9px 16px;
    font:inherit;font-weight:600;cursor:pointer;margin:4px 8px 4px 0}
  .plan-actions button[data-hd-action="message"]{background:#fff;color:#4A4540;border:1px solid #D8D3C7}
</style>`

/** The initial plan-scaffold body. Shows the user's real goal immediately
 *  (under Goal), a phased-approach placeholder, a diagram frame, and the
 *  live Approve / Keep-refining buttons — so the stage reads as a designed
 *  plan the instant "New plan" is clicked, before the agent drafts. */
export function planTemplateBody(goal: string): string {
  const g = goal.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').trim()
  return `
<p class="plan-status">Drafting — the agent is designing this plan</p>
<h2>Goal</h2>
<p>${g || 'The agent is capturing the goal…'}</p>
<h2>Approach</h2>
<p class="plan-ph">A phased approach appears here as the agent maps the work.</p>
<div class="plan-diagram">◇ Architecture diagram — sketched here once the agent maps the code</div>
<h2>Steps</h2>
<ul><li class="plan-ph">Steps appear here as the plan takes shape…</li></ul>
<div class="plan-actions">
<button data-hd-action="approve">Approve &amp; run this plan</button>
<button data-hd-action="message" data-hd-text="Keep refining the plan — add more detail on the trickiest phase before I approve">Keep refining</button>
</div>
`
}
