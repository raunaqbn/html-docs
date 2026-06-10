/**
 * Vault file watcher. Routes external edits (agents, other editors, git)
 * back into the VaultManager; suppresses echoes of our own writes by
 * comparing the file's content hash against what the manager last wrote.
 */

import { promises as fs } from 'node:fs'
import path from 'node:path'
import chokidar, { type FSWatcher } from 'chokidar'
import type { VaultManager } from './vault-manager'

export class VaultWatcher {
  private watcher: FSWatcher | null = null

  constructor(private readonly vault: VaultManager) {}

  async start(vaultRoot: string): Promise<void> {
    await this.stop()
    this.watcher = chokidar.watch(vaultRoot, {
      ignored: (p, stats) => {
        const base = path.basename(p)
        if (base.startsWith('.')) return true // .htmldocs, .git, dotfiles
        if (base.endsWith('.htmldocs-tmp~')) return true
        if (stats?.isFile() && !base.toLowerCase().endsWith('.html')) return true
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
      const relPath = rel(abs)
      // Our own atomic-rename writes surface as 'add' on some platforms;
      // the hash check inside applyExternalChange path handles dedupe via
      // handleFileAdded being index-only (no model clobber).
      this.vault.handleFileAdded(relPath)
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
