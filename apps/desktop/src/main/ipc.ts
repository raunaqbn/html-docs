/**
 * ipcMain.handle registry implementing the HtmlDocsApi contract. Keep the
 * handler names in lockstep with INVOKE_CHANNELS in shared/ipc-contract.ts.
 */

import { ipcMain, dialog, BrowserWindow } from 'electron'
import type { AppSettings, VaultDocMeta, DocChangedEvent } from '../shared/ipc-contract'
import { VaultManager } from './vault/vault-manager'
import { getSettings, patchSettings } from './store/settings-store'

export const vault = new VaultManager()

export function broadcastDocsListChanged(docs: VaultDocMeta[]): void {
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send('vault:docsListChanged', docs)
  }
}

export function broadcastDocChanged(event: DocChangedEvent): void {
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send('vault:docChanged', event)
  }
}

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
    await patchSettings({ lastVaultPath: path })
    return info
  })

  ipcMain.handle('vault:listDocs', async () => vault.listDocs())

  ipcMain.handle('vault:readDoc', async (_e, docId: string) => vault.readDoc(docId))

  ipcMain.handle('settings:get', async () => getSettings())

  // Debug flags for headless smoke tests (HTMLDOCS_AUTOOPEN=1 auto-opens
  // the first doc after the vault loads). Inert in normal runs.
  ipcMain.handle('debug:flags', async () => ({
    autoOpenFirstDoc: process.env.HTMLDOCS_AUTOOPEN === '1',
  }))

  ipcMain.handle('settings:set', async (_e, patch: Partial<AppSettings>) => {
    await patchSettings(patch)
  })
}
