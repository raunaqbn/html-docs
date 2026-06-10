/**
 * The active vault: a user-chosen folder of .html documents. Maintains the
 * docId → relPath index (rebuilt by scanning on open) and serves reads.
 * Watching/writing arrive in M3 — the manager is already the single owner
 * of vault state so they slot in here.
 */

import { promises as fs } from 'node:fs'
import path from 'node:path'
import { extractTitle } from '@html-docs/editor/parser'
import type { VaultDocMeta, VaultInfo, LoadedDoc } from '../../shared/ipc-contract'
import { extractDocId, provisionalId, readVaultDoc } from './doc-file'

const SKIP_DIRS = new Set(['.htmldocs', 'node_modules', '.git'])

export class VaultManager {
  private root: string | null = null
  /** docId → relPath */
  private index = new Map<string, string>()
  /** relPath → cached meta */
  private metaCache = new Map<string, VaultDocMeta>()

  get rootPath(): string | null {
    return this.root
  }

  async open(rootPath: string): Promise<VaultInfo> {
    const stat = await fs.stat(rootPath)
    if (!stat.isDirectory()) throw new Error(`Not a directory: ${rootPath}`)
    this.root = rootPath
    await this.rescan()
    return { path: rootPath, docCount: this.index.size }
  }

  async rescan(): Promise<VaultDocMeta[]> {
    if (!this.root) throw new Error('No vault open')
    this.index.clear()
    this.metaCache.clear()

    const docs: VaultDocMeta[] = []
    const walk = async (dir: string): Promise<void> => {
      const entries = await fs.readdir(dir, { withFileTypes: true })
      for (const entry of entries) {
        if (entry.isDirectory()) {
          if (!SKIP_DIRS.has(entry.name) && !entry.name.startsWith('.')) {
            await walk(path.join(dir, entry.name))
          }
          continue
        }
        if (!entry.name.toLowerCase().endsWith('.html')) continue

        const abs = path.join(dir, entry.name)
        const relPath = path.relative(this.root!, abs).split(path.sep).join('/')
        try {
          const [raw, stat] = await Promise.all([fs.readFile(abs, 'utf8'), fs.stat(abs)])
          const docId = extractDocId(raw) ?? provisionalId(relPath)
          const meta: VaultDocMeta = {
            docId,
            relPath,
            title: extractTitle(raw) || path.basename(relPath, '.html'),
            mtimeMs: stat.mtimeMs,
          }
          this.index.set(docId, relPath)
          this.metaCache.set(relPath, meta)
          docs.push(meta)
        } catch (err) {
          console.warn(`[vault] skipping unreadable file ${relPath}:`, err)
        }
      }
    }
    await walk(this.root)
    docs.sort((a, b) => b.mtimeMs - a.mtimeMs)
    return docs
  }

  listDocs(): VaultDocMeta[] {
    return [...this.metaCache.values()].sort((a, b) => b.mtimeMs - a.mtimeMs)
  }

  async readDoc(docId: string): Promise<LoadedDoc> {
    if (!this.root) throw new Error('No vault open')
    const relPath = this.index.get(docId)
    if (!relPath) throw new Error(`Unknown document: ${docId}`)
    return readVaultDoc(this.root, relPath, docId)
  }
}
