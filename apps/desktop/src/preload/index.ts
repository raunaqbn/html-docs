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
    saveRegion: (docId, regionKey, content) =>
      ipcRenderer.invoke('vault:saveRegion', docId, regionKey, content),
    applyStructural: (docId, op) => ipcRenderer.invoke('vault:applyStructural', docId, op),
    updateTitle: (docId, title) => ipcRenderer.invoke('vault:updateTitle', docId, title),
    createDoc: (opts) => ipcRenderer.invoke('vault:createDoc', opts),
    deleteDoc: (docId) => ipcRenderer.invoke('vault:deleteDoc', docId),
    saveImage: (docId, bytes, ext) => ipcRenderer.invoke('vault:saveImage', docId, bytes, ext),
    restoreSnapshot: (docId, snapshot) =>
      ipcRenderer.invoke('vault:restoreSnapshot', docId, snapshot),
    onDocsListChanged: (cb: (docs: VaultDocMeta[]) => void) =>
      subscribe('vault:docsListChanged', cb),
    onDocChanged: (cb: (e: DocChangedEvent) => void) => subscribe('vault:docChanged', cb),
  },
  versions: {
    list: (docId) => ipcRenderer.invoke('versions:list', docId),
    create: (docId, name) => ipcRenderer.invoke('versions:create', docId, name),
    restore: (docId, versionId) => ipcRenderer.invoke('versions:restore', docId, versionId),
    rename: (docId, versionId, name) =>
      ipcRenderer.invoke('versions:rename', docId, versionId, name),
    remove: (docId, versionId) => ipcRenderer.invoke('versions:remove', docId, versionId),
  },
  comments: {
    list: (docId) => ipcRenderer.invoke('comments:list', docId),
    create: (docId, input) => ipcRenderer.invoke('comments:create', docId, input),
    update: (docId, commentId, content) =>
      ipcRenderer.invoke('comments:update', docId, commentId, content),
    toggleResolved: (docId, commentId) =>
      ipcRenderer.invoke('comments:toggleResolved', docId, commentId),
    remove: (docId, commentId) => ipcRenderer.invoke('comments:remove', docId, commentId),
    onChanged: (cb: (docId: string) => void) => subscribe('comments:changed', cb),
  },
  agents: {
    detect: () => ipcRenderer.invoke('agents:detect'),
    list: () => ipcRenderer.invoke('agents:list'),
    get: (localId) => ipcRenderer.invoke('agents:get', localId),
    start: (opts) => ipcRenderer.invoke('agents:start', opts),
    startPlan: (title, model, permissionMode) =>
      ipcRenderer.invoke('agents:startPlan', title, model, permissionMode),
    startDocChat: (docId, model) => ipcRenderer.invoke('agents:startDocChat', docId, model),
    resumeDiscovered: (sessionId) => ipcRenderer.invoke('agents:resumeDiscovered', sessionId),
    send: (localId, text, images) => ipcRenderer.invoke('agents:send', localId, text, images),
    interrupt: (localId) => ipcRenderer.invoke('agents:interrupt', localId),
    stop: (localId) => ipcRenderer.invoke('agents:stop', localId),
    remove: (localId) => ipcRenderer.invoke('agents:remove', localId),
    deleteDiscovered: (sessionId) => ipcRenderer.invoke('agents:deleteDiscovered', sessionId),
    setPermissionMode: (localId, mode) =>
      ipcRenderer.invoke('agents:setPermissionMode', localId, mode),
    submitPlan: (localId) => ipcRenderer.invoke('agents:submitPlan', localId),
    newPlanRound: (localId, goal) => ipcRenderer.invoke('agents:newPlanRound', localId, goal),
    setModel: (localId, model) => ipcRenderer.invoke('agents:setModel', localId, model),
    providerConfig: () => ipcRenderer.invoke('agents:providerConfig'),
    setProviderConfig: (config) => ipcRenderer.invoke('agents:setProviderConfig', config),
    setProviderApiKey: (key) => ipcRenderer.invoke('agents:setProviderApiKey', key),
    hasProviderApiKey: () => ipcRenderer.invoke('agents:hasProviderApiKey'),
    listDiscovered: () => ipcRenderer.invoke('agents:listDiscovered'),
    projectTasks: (projects) => ipcRenderer.invoke('agents:projectTasks', projects),
    onEvent: (cb) => subscribe('agents:event', cb),
    fleetList: () => ipcRenderer.invoke('agents:fleetList'),
    onFleetChanged: (cb) => subscribe('agents:fleetChanged', cb),
    openMirror: (sessionId) => ipcRenderer.invoke('agents:openMirror', sessionId),
    closeMirror: (sessionId) => ipcRenderer.invoke('agents:closeMirror', sessionId),
    onMirrorChanged: (cb) => subscribe('agents:mirrorChanged', cb),
    readStage: (sessionId) => ipcRenderer.invoke('agents:readStage', sessionId),
    diffStat: () => ipcRenderer.invoke('agents:diffStat'),
    diffFull: () => ipcRenderer.invoke('agents:diffFull'),
    gitSync: () => ipcRenderer.invoke('agents:gitSync'),
    push: () => ipcRenderer.invoke('agents:push'),
    setTitle: (key, title) => ipcRenderer.invoke('agents:setTitle', key, title),
    sessionUsage: (sessionId) => ipcRenderer.invoke('agents:sessionUsage', sessionId),
    usageReport: () => ipcRenderer.invoke('agents:usageReport'),
    hasSteeringBridge: (sessionId) => ipcRenderer.invoke('agents:hasSteeringBridge', sessionId),
    sendSteering: (sessionId, text) => ipcRenderer.invoke('agents:sendSteering', sessionId, text),
    listSteering: (sessionId) => ipcRenderer.invoke('agents:listSteering', sessionId),
  },
  integrations: {
    pullRequests: () => ipcRenderer.invoke('integrations:pullRequests'),
    createPullRequest: (input) => ipcRenderer.invoke('integrations:createPullRequest', input),
    plugins: () => ipcRenderer.invoke('integrations:plugins'),
    setPluginEnabled: (id, enabled) => ipcRenderer.invoke('integrations:setPluginEnabled', id, enabled),
    installPlugin: (id) => ipcRenderer.invoke('integrations:installPlugin', id),
    schedules: () => ipcRenderer.invoke('integrations:schedules'),
    saveSchedules: (tasks) => ipcRenderer.invoke('integrations:saveSchedules', tasks),
  },
  sync: {
    setApiKey: (key) => ipcRenderer.invoke('sync:setApiKey', key),
    hasApiKey: () => ipcRenderer.invoke('sync:hasApiKey'),
    credentialKind: () => ipcRenderer.invoke('sync:credentialKind'),
    signIn: () => ipcRenderer.invoke('sync:signIn'),
    signInCancel: () => ipcRenderer.invoke('sync:signInCancel'),
    signOut: () => ipcRenderer.invoke('sync:signOut'),
    list: () => ipcRenderer.invoke('sync:list'),
    library: (opts) => ipcRenderer.invoke('sync:library', opts),
    pull: (cloudId, opts) => ipcRenderer.invoke('sync:pull', cloudId, opts),
    push: (cloudId, opts) => ipcRenderer.invoke('sync:push', cloudId, opts),
    publish: (docId) => ipcRenderer.invoke('sync:publish', docId),
    createEmptyDoc: (title) => ipcRenderer.invoke('sync:createEmptyDoc', title),
    importDocFile: () => ipcRenderer.invoke('sync:importDocFile'),
    createFolder: (name) => ipcRenderer.invoke('sync:createFolder', name),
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
