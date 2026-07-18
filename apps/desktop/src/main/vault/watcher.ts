/**
 * Vault file watcher. Routes external edits (agents, other editors, git)
 * back into the VaultManager; suppresses echoes of our own writes by
 * comparing the file's content hash against what the manager last wrote.
 */

import { promises as fs } from 'node:fs'
import path from 'node:path'
import chokidar, { type FSWatcher } from 'chokidar'
import type { VaultManager } from './vault-manager'

/** Directories a code-repo vault carries that must never be recursively
 *  watched — they'd swamp chokidar's startup and starve real doc events. */
const IGNORE_DIRS = new Set([
  'node_modules',
  'dist',
  'build',
  'out',
  'coverage',
  '.next',
  '.turbo',
  '.cache',
  'target',
  'vendor',
])

export class VaultWatcher {
  private watcher: FSWatcher | null = null

  constructor(private readonly vault: VaultManager) {}

  async start(vaultRoot: string): Promise<void> {
    await this.stop()
    this.watcher = chokidar.watch(vaultRoot, {
      ignored: (p, stats) => {
        const base = path.basename(p)
        if (base.startsWith('.')) return true // .htmldocs, .git, dotfiles
        // Heavy directories a repo vault carries: descending into them makes
        // chokidar spend its startup building tens of thousands of watches
        // (and on macOS drop or never deliver events for the few dirs we
        // actually care about — plans/, debriefs/…). Prune them outright.
        if (IGNORE_DIRS.has(base)) return true
        if (base.endsWith('.htmldocs-tmp~')) return true
        if (stats?.isFile() && !/\.(?:html?|md|markdown)$/i.test(base)) return true
        return false
      },
      ignoreInitial: true,
      // Editors and agents often write in bursts; wait for quiescence so we
      // never parse a half-written file.
      awaitWriteFinish: { stabilityThreshold: 300, pollInterval: 50 },
    })

    const rel = (abs: string) => path.relative(vaultRoot, abs).split(path.sep).join('/')

    this.watcher.on('change', (abs) => {
      void (async () => {
        const relPath = rel(abs)
        let content: string
        try {
          content = await fs.readFile(abs, 'utf8')
        } catch {
          return
        }
        if (this.vault.isOwnWrite(relPath, content)) return
        await this.vault.applyExternalChange(relPath)
      })().catch(console.error)
    })

    this.watcher.on('add', (abs) => {
      // On macOS a save often surfaces as 'add' (atomic rename, or a
      // create+rewrite coalesced by awaitWriteFinish). handleFileAdded now
      // reloads an already-open doc for external adds, not just re-indexes.
      this.vault.handleFileAdded(rel(abs))
    })

    this.watcher.on('unlink', (abs) => {
      this.vault.handleFileRemoved(rel(abs))
    })
  }

  async stop(): Promise<void> {
    await this.watcher?.close()
    this.watcher = null
  }
}
