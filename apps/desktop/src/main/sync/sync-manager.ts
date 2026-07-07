/**
 * Drive-style manual sync between the vault and the html-docs.com account.
 * Pull writes the cloud doc into the vault (cloud/<slug>.html, identity =
 * cloud doc id); push preflights the remote updated_at and replaces the
 * cloud content with the local file. No merging — conflicts surface as
 * statuses and the UI asks before overwriting.
 */

import { promises as fs } from 'node:fs'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { reconstructHtml } from '@html-docs/editor/parser'
import type { VaultManager } from '../vault/vault-manager'
import { withDocId } from '../vault/doc-file'
import {
  baseUrl,
  createCloudDoc,
  getCloudDoc,
  listCloudDocs,
  listFolders,
  listSites,
  putCloudDoc,
  type CloudDocMeta,
  type CloudFolderMeta,
  type CloudSiteMeta,
} from './sync-client'
import { findMapping, readSyncState, upsertMapping } from './sync-state'

export type SyncStatus =
  | 'not-pulled'
  | 'in-sync'
  | 'local-changes'
  | 'remote-changes'
  | 'conflict'
  | 'missing-local'

export interface CloudDocView extends CloudDocMeta {
  status: SyncStatus
  relPath: string | null
}

export interface CloudLibrary {
  docs: CloudDocView[]
  folders: CloudFolderMeta[]
  sites: CloudSiteMeta[]
  baseUrl: string
  fetchedAt: string
}

function sha1(content: string): string {
  return createHash('sha1').update(content, 'utf8').digest('hex')
}

export class SyncManager {
  constructor(private readonly vault: VaultManager) {}

  private lastLibrary: CloudLibrary | null = null

  private root(): string {
    const root = this.vault.rootPath
    if (!root) throw new Error('No vault open')
    return root
  }

  /**
   * Everything the Cloud library screen needs in one call. With
   * `cached: true` it returns the last fetched snapshot immediately (null
   * on first run) so the tab paints instantly; a plain call fetches fresh.
   * Folders/sites tolerate failure (older server, endpoint missing) — the
   * doc list is the only hard requirement.
   */
  async library(opts: { cached?: boolean } = {}): Promise<CloudLibrary | null> {
    if (opts.cached) return this.lastLibrary
    const [docs, folders, sites] = await Promise.all([
      this.listWithStatus(),
      listFolders().catch(() => [] as CloudFolderMeta[]),
      listSites().catch(() => [] as CloudSiteMeta[]),
    ])
    this.lastLibrary = {
      docs,
      folders,
      sites,
      baseUrl: baseUrl(),
      fetchedAt: new Date().toISOString(),
    }
    return this.lastLibrary
  }

  /**
   * "Empty page" card: create a blank cloud doc, pull it into the vault
   * (so it's linked and editable right away), return the cloud id.
   */
  async createEmptyDoc(title: string): Promise<{ cloudId: string }> {
    const safeTitle = title.trim() || 'Untitled'
    const created = await createCloudDoc(safeTitle, blankDocHtml(safeTitle))
    await this.pull(created.id, { force: true })
    return { cloudId: created.id }
  }

  /**
   * "Import a doc" card: publish a local HTML file as a new cloud doc and
   * pull the server-parsed version back into the vault.
   */
  async importDocFile(filePath: string): Promise<{ cloudId: string }> {
    const html = await fs.readFile(filePath, 'utf8')
    const title =
      /<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1]?.trim() ||
      path.basename(filePath).replace(/\.html?$/i, '')
    const created = await createCloudDoc(title, html)
    await this.pull(created.id, { force: true })
    return { cloudId: created.id }
  }

  async listWithStatus(): Promise<CloudDocView[]> {
    const root = this.root()
    const [cloud, state] = await Promise.all([listCloudDocs(), readSyncState(root)])
    const views: CloudDocView[] = []
    for (const doc of cloud) {
      const mapping = state.docs.find((m) => m.cloudId === doc.id)
      if (!mapping) {
        views.push({ ...doc, status: 'not-pulled', relPath: null })
        continue
      }
      let localHash: string | null = null
      try {
        localHash = sha1(await fs.readFile(path.join(root, mapping.relPath), 'utf8'))
      } catch {
        views.push({ ...doc, status: 'missing-local', relPath: mapping.relPath })
        continue
      }
      const localChanged = localHash !== mapping.lastSyncedLocalHash
      const remoteChanged = doc.updated_at !== mapping.lastSyncedUpdatedAt
      views.push({
        ...doc,
        relPath: mapping.relPath,
        status:
          localChanged && remoteChanged
            ? 'conflict'
            : localChanged
              ? 'local-changes'
              : remoteChanged
                ? 'remote-changes'
                : 'in-sync',
      })
    }
    return views
  }

  /** Pull the cloud doc into the vault. Overwrites local when forced. */
  async pull(cloudId: string, opts: { force?: boolean } = {}): Promise<{ relPath: string }> {
    const root = this.root()
    const existing = await findMapping(root, cloudId)

    if (existing && !opts.force) {
      try {
        const current = sha1(await fs.readFile(path.join(root, existing.relPath), 'utf8'))
        if (current !== existing.lastSyncedLocalHash) {
          throw new Error('local-changes')
        }
      } catch (e) {
        if ((e as Error).message === 'local-changes') {
          throw new Error('Local file has unsynced changes — pull would overwrite them')
        }
        // missing local file — pulling recreates it, fine
      }
    }

    const doc = await getCloudDoc(cloudId)
    const regions: Record<string, string> = Array.isArray(doc.regions)
      ? Object.fromEntries(doc.regions.map((r) => [r.region_key, r.content]))
      : (doc.regions ?? {})
    let full = reconstructHtml(doc.html_content, regions)
    full = withDocId(full, cloudId)

    const relPath = existing?.relPath ?? (await this.freshCloudPath(doc.title))
    const abs = path.join(root, relPath)
    await fs.mkdir(path.dirname(abs), { recursive: true })
    await fs.writeFile(abs, full, 'utf8')
    await this.vault.rescan()

    await upsertMapping(root, {
      cloudId,
      token: existing?.token ?? null,
      localDocId: cloudId,
      relPath,
      lastSyncedUpdatedAt: doc.updated_at,
      lastSyncedLocalHash: sha1(full),
    })
    return { relPath }
  }

  /** Push the local file to the cloud. Preflights remote drift. */
  async push(cloudId: string, opts: { force?: boolean } = {}): Promise<void> {
    const root = this.root()
    const mapping = await findMapping(root, cloudId)
    if (!mapping) throw new Error('Doc is not linked — pull it first')

    // Flush any pending editor writes so the file is current.
    await this.vault.flushWrite(mapping.localDocId).catch(() => {})
    const local = await fs.readFile(path.join(root, mapping.relPath), 'utf8')

    if (!opts.force) {
      const remote = await getCloudDoc(cloudId)
      if (remote.updated_at !== mapping.lastSyncedUpdatedAt) {
        throw new Error('Remote has changed since last sync — pull first or force push')
      }
    }

    await putCloudDoc(cloudId, local)
    const after = await getCloudDoc(cloudId)
    await upsertMapping(root, {
      ...mapping,
      lastSyncedUpdatedAt: after.updated_at,
      lastSyncedLocalHash: sha1(local),
    })
  }

  /**
   * Publish a vault doc to the cloud on demand: first publish creates the
   * cloud doc and links it; later publishes delegate to push (force — the
   * local file is the source of truth for a publish action). Returns the
   * shareable URL. Nothing leaves the machine except through this action.
   */
  async publish(docId: string): Promise<{ url: string }> {
    const root = this.root()
    const canonical = this.vault.resolveCanonicalId(docId)
    await this.vault.flushWrite(canonical).catch(() => {})
    const doc = await this.vault.readDoc(canonical)
    const abs = path.join(root, doc.relPath)

    const state = await readSyncState(root)
    const mapping = state.docs.find((m) => m.relPath === doc.relPath)
    if (mapping) {
      await this.push(mapping.cloudId, { force: true })
      return { url: `${baseUrl()}/d/${mapping.cloudId}` }
    }

    const html = await fs.readFile(abs, 'utf8')
    const created = await createCloudDoc(doc.title, html)
    const after = await getCloudDoc(created.id)
    await upsertMapping(root, {
      cloudId: created.id,
      token: created.token ?? null,
      localDocId: canonical,
      relPath: doc.relPath,
      lastSyncedUpdatedAt: after.updated_at,
      lastSyncedLocalHash: sha1(html),
    })
    const url = created.url?.startsWith('http') ? created.url : `${baseUrl()}${created.url ?? `/d/${created.id}`}`
    return { url }
  }

  private async freshCloudPath(title: string): Promise<string> {
    const root = this.root()
    const slug =
      title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60) || 'untitled'
    let relPath = `cloud/${slug}.html`
    for (let n = 2; ; n++) {
      try {
        await fs.access(path.join(root, relPath))
        relPath = `cloud/${slug}-${n}.html`
      } catch {
        return relPath
      }
    }
  }
}

/** Starter shell for the "Empty page" card — mirrors the web's blank doc. */
function blankDocHtml(title: string): string {
  const esc = title.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  return `<!DOCTYPE html><html><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc}</title>
<style>
  body.blank-doc { max-width: 720px; margin: 0 auto; padding: 48px 24px;
    font-family: Inter, system-ui, -apple-system, sans-serif; color: #1a1915;
    background: #faf9f5; line-height: 1.6; }
  body.blank-doc h1, body.blank-doc h2 { font-family: Georgia, serif; }
  body.blank-doc h1 { font-size: 2rem; }
</style>
</head>
<body class="blank-doc">
<h1>${esc}</h1>
<p>Start writing…</p>
</body></html>
`
}
