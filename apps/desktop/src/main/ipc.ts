/**
 * ipcMain.handle registry implementing the HtmlDocsApi contract. Keep the
 * handler names in lockstep with INVOKE_CHANNELS in shared/ipc-contract.ts.
 */

import { ipcMain, dialog, BrowserWindow } from 'electron'
import type { AppSettings, VaultDocMeta, DocChangedEvent } from '../shared/ipc-contract'
import type { StructuralOp } from '@html-docs/editor/mutations'
import { VaultManager } from './vault/vault-manager'
import { VaultWatcher } from './vault/watcher'
import { getSettings, patchSettings } from './store/settings-store'
import {
  listVersions,
  getVersionSnapshot,
  renameVersion,
  removeVersion,
} from './store/versions-store'
import {
  listComments,
  createComment,
  updateComment,
  toggleResolved,
  removeComment,
  type NewCommentInput,
} from './store/comments-store'

export const vault = new VaultManager()
const watcher = new VaultWatcher(vault)

function broadcast(channel: string, payload: unknown): void {
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send(channel, payload)
  }
}

vault.setEvents({
  onDocsListChanged: (docs: VaultDocMeta[]) => broadcast('vault:docsListChanged', docs),
  onDocChanged: (docId, doc, reason) =>
    broadcast('vault:docChanged', { docId, doc, reason } satisfies DocChangedEvent),
})

export function registerIpcHandlers(): void {
  ipcMain.handle('vault:pick', async () => {
    const result = await dialog.showOpenDialog({
      title: 'Choose a vault folder',
      properties: ['openDirectory', 'createDirectory'],
    })
    if (result.canceled || result.filePaths.length === 0) return null
    return result.filePaths[0]
  })

  ipcMain.handle('vault:open', async (_e, path: string) => {
    const info = await vault.open(path)
    await watcher.start(path)
    await patchSettings({ lastVaultPath: path })
    return info
  })

  ipcMain.handle('vault:listDocs', async () => vault.listDocs())

  ipcMain.handle('vault:readDoc', async (_e, docId: string) => vault.readDoc(docId))

  ipcMain.handle('vault:saveRegion', async (_e, docId: string, regionKey: string, content: string) => {
    vault.saveRegion(docId, regionKey, content)
  })

  ipcMain.handle('vault:applyStructural', async (_e, docId: string, op: StructuralOp) =>
    vault.applyStructural(docId, op),
  )

  ipcMain.handle('vault:updateTitle', async (_e, docId: string, title: string) =>
    vault.updateTitle(docId, title),
  )

  ipcMain.handle('vault:createDoc', async (_e, opts: { title: string; folder?: string }) =>
    vault.createDoc(opts),
  )

  ipcMain.handle('vault:deleteDoc', async (_e, docId: string) => vault.deleteDoc(docId))

  ipcMain.handle('vault:saveImage', async (_e, docId: string, bytes: ArrayBuffer, ext: string) =>
    vault.saveImage(docId, bytes, ext),
  )

  ipcMain.handle(
    'vault:restoreSnapshot',
    async (_e, docId: string, snapshot: { shellHtml: string; regions: Record<string, string> }) =>
      vault.restoreSnapshot(docId, snapshot),
  )

  // ── Versions ─────────────────────────────────────────────────────────

  const requireRoot = (): string => {
    const root = vault.rootPath
    if (!root) throw new Error('No vault open')
    return root
  }

  ipcMain.handle('versions:list', async (_e, docId: string) =>
    listVersions(requireRoot(), vault.resolveCanonicalId(docId)),
  )

  ipcMain.handle('versions:create', async (_e, docId: string, name?: string) =>
    vault.captureVersion(docId, { name }),
  )

  ipcMain.handle('versions:restore', async (_e, docId: string, versionId: string) => {
    const snapshot = await getVersionSnapshot(
      requireRoot(),
      vault.resolveCanonicalId(docId),
      versionId,
    )
    if (!snapshot) throw new Error('Version not found')
    // Snapshot first so the restore itself is undoable.
    await vault.captureVersion(docId)
    await vault.restoreSnapshot(docId, {
      shellHtml: snapshot.html_content,
      regions: Object.fromEntries(snapshot.regions.map((r) => [r.region_key, r.content])),
    })
    const doc = await vault.readDoc(docId)
    broadcast('vault:docChanged', { docId, doc, reason: 'external' } satisfies DocChangedEvent)
  })

  ipcMain.handle('versions:rename', async (_e, docId: string, versionId: string, name: string) =>
    renameVersion(requireRoot(), vault.resolveCanonicalId(docId), versionId, name),
  )

  ipcMain.handle('versions:remove', async (_e, docId: string, versionId: string) =>
    removeVersion(requireRoot(), vault.resolveCanonicalId(docId), versionId),
  )

  // ── Comments ─────────────────────────────────────────────────────────

  ipcMain.handle('comments:list', async (_e, docId: string) =>
    listComments(requireRoot(), vault.resolveCanonicalId(docId)),
  )

  ipcMain.handle('comments:create', async (_e, docId: string, input: NewCommentInput) => {
    const row = await createComment(requireRoot(), vault.resolveCanonicalId(docId), input)
    broadcast('comments:changed', docId)
    return row
  })

  ipcMain.handle('comments:update', async (_e, docId: string, commentId: string, content: string) => {
    await updateComment(requireRoot(), vault.resolveCanonicalId(docId), commentId, content)
    broadcast('comments:changed', docId)
  })

  ipcMain.handle('comments:toggleResolved', async (_e, docId: string, commentId: string) => {
    await toggleResolved(requireRoot(), vault.resolveCanonicalId(docId), commentId)
    broadcast('comments:changed', docId)
  })

  ipcMain.handle('comments:remove', async (_e, docId: string, commentId: string) => {
    await removeComment(requireRoot(), vault.resolveCanonicalId(docId), commentId)
    broadcast('comments:changed', docId)
  })

  // ── Settings / debug ────────────────────────────────────────────────

  ipcMain.handle('settings:get', async () => getSettings())

  ipcMain.handle('settings:set', async (_e, patch: Partial<AppSettings>) => {
    await patchSettings(patch)
  })

  // Debug flags for headless smoke tests (HTMLDOCS_AUTOOPEN=1 auto-opens
  // the first doc after the vault loads). Inert in normal runs.
  ipcMain.handle('debug:flags', async () => ({
    autoOpenFirstDoc: process.env.HTMLDOCS_AUTOOPEN === '1',
  }))
}
