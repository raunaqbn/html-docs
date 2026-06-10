/**
 * Preload: exposes the typed HtmlDocsApi as window.htmldocs via
 * contextBridge. All invoke channels round-trip through ipcRenderer.invoke;
 * event subscriptions return an unsubscribe function.
 */

import { contextBridge, ipcRenderer } from 'electron'
import type {
  HtmlDocsApi,
  AppSettings,
  DocChangedEvent,
  VaultDocMeta,
} from '../shared/ipc-contract'

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_e: Electron.IpcRendererEvent, payload: T) => cb(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api: HtmlDocsApi = {
  vault: {
    pick: () => ipcRenderer.invoke('vault:pick'),
    open: (path: string) => ipcRenderer.invoke('vault:open', path),
    listDocs: () => ipcRenderer.invoke('vault:listDocs'),
    readDoc: (docId: string) => ipcRenderer.invoke('vault:readDoc', docId),
    onDocsListChanged: (cb: (docs: VaultDocMeta[]) => void) =>
      subscribe('vault:docsListChanged', cb),
    onDocChanged: (cb: (e: DocChangedEvent) => void) => subscribe('vault:docChanged', cb),
  },
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    set: (patch: Partial<AppSettings>) => ipcRenderer.invoke('settings:set', patch),
  },
  debug: {
    flags: () => ipcRenderer.invoke('debug:flags'),
  },
}

contextBridge.exposeInMainWorld('htmldocs', api)
