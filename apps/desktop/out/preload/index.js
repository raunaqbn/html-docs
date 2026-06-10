"use strict";
const electron = require("electron");
function subscribe(channel, cb) {
  const listener = (_e, payload) => cb(payload);
  electron.ipcRenderer.on(channel, listener);
  return () => electron.ipcRenderer.removeListener(channel, listener);
}
const api = {
  vault: {
    pick: () => electron.ipcRenderer.invoke("vault:pick"),
    open: (path) => electron.ipcRenderer.invoke("vault:open", path),
    listDocs: () => electron.ipcRenderer.invoke("vault:listDocs"),
    readDoc: (docId) => electron.ipcRenderer.invoke("vault:readDoc", docId),
    saveRegion: (docId, regionKey, content) => electron.ipcRenderer.invoke("vault:saveRegion", docId, regionKey, content),
    applyStructural: (docId, op) => electron.ipcRenderer.invoke("vault:applyStructural", docId, op),
    updateTitle: (docId, title) => electron.ipcRenderer.invoke("vault:updateTitle", docId, title),
    createDoc: (opts) => electron.ipcRenderer.invoke("vault:createDoc", opts),
    deleteDoc: (docId) => electron.ipcRenderer.invoke("vault:deleteDoc", docId),
    saveImage: (docId, bytes, ext) => electron.ipcRenderer.invoke("vault:saveImage", docId, bytes, ext),
    restoreSnapshot: (docId, snapshot) => electron.ipcRenderer.invoke("vault:restoreSnapshot", docId, snapshot),
    onDocsListChanged: (cb) => subscribe("vault:docsListChanged", cb),
    onDocChanged: (cb) => subscribe("vault:docChanged", cb)
  },
  versions: {
    list: (docId) => electron.ipcRenderer.invoke("versions:list", docId),
    create: (docId, name) => electron.ipcRenderer.invoke("versions:create", docId, name),
    restore: (docId, versionId) => electron.ipcRenderer.invoke("versions:restore", docId, versionId),
    rename: (docId, versionId, name) => electron.ipcRenderer.invoke("versions:rename", docId, versionId, name),
    remove: (docId, versionId) => electron.ipcRenderer.invoke("versions:remove", docId, versionId)
  },
  comments: {
    list: (docId) => electron.ipcRenderer.invoke("comments:list", docId),
    create: (docId, input) => electron.ipcRenderer.invoke("comments:create", docId, input),
    update: (docId, commentId, content) => electron.ipcRenderer.invoke("comments:update", docId, commentId, content),
    toggleResolved: (docId, commentId) => electron.ipcRenderer.invoke("comments:toggleResolved", docId, commentId),
    remove: (docId, commentId) => electron.ipcRenderer.invoke("comments:remove", docId, commentId),
    onChanged: (cb) => subscribe("comments:changed", cb)
  },
  agents: {
    detect: () => electron.ipcRenderer.invoke("agents:detect"),
    list: () => electron.ipcRenderer.invoke("agents:list"),
    get: (localId) => electron.ipcRenderer.invoke("agents:get", localId),
    start: (opts) => electron.ipcRenderer.invoke("agents:start", opts),
    startPlan: (title) => electron.ipcRenderer.invoke("agents:startPlan", title),
    resumeDiscovered: (sessionId) => electron.ipcRenderer.invoke("agents:resumeDiscovered", sessionId),
    send: (localId, text) => electron.ipcRenderer.invoke("agents:send", localId, text),
    interrupt: (localId) => electron.ipcRenderer.invoke("agents:interrupt", localId),
    stop: (localId) => electron.ipcRenderer.invoke("agents:stop", localId),
    remove: (localId) => electron.ipcRenderer.invoke("agents:remove", localId),
    setPermissionMode: (localId, mode) => electron.ipcRenderer.invoke("agents:setPermissionMode", localId, mode),
    submitPlan: (localId) => electron.ipcRenderer.invoke("agents:submitPlan", localId),
    listDiscovered: () => electron.ipcRenderer.invoke("agents:listDiscovered"),
    onEvent: (cb) => subscribe("agents:event", cb)
  },
  sync: {
    setApiKey: (key) => electron.ipcRenderer.invoke("sync:setApiKey", key),
    hasApiKey: () => electron.ipcRenderer.invoke("sync:hasApiKey"),
    list: () => electron.ipcRenderer.invoke("sync:list"),
    pull: (cloudId, opts) => electron.ipcRenderer.invoke("sync:pull", cloudId, opts),
    push: (cloudId, opts) => electron.ipcRenderer.invoke("sync:push", cloudId, opts)
  },
  settings: {
    get: () => electron.ipcRenderer.invoke("settings:get"),
    set: (patch) => electron.ipcRenderer.invoke("settings:set", patch)
  },
  debug: {
    flags: () => electron.ipcRenderer.invoke("debug:flags")
  }
};
electron.contextBridge.exposeInMainWorld("htmldocs", api);
