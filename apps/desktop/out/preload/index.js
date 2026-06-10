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
    onDocsListChanged: (cb) => subscribe("vault:docsListChanged", cb),
    onDocChanged: (cb) => subscribe("vault:docChanged", cb)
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
