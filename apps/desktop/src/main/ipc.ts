/**
 * ipcMain.handle registry implementing the HtmlDocsApi contract. Keep the
 * handler names in lockstep with INVOKE_CHANNELS in shared/ipc-contract.ts.
 */

import { ipcMain, dialog, shell, BrowserWindow } from 'electron'
import type {
  AppSettings,
  AiProviderConfig,
  VaultDocMeta,
  DocChangedEvent,
  AgentPermissionMode,
  AgentImageInput,
} from '../shared/ipc-contract'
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
import { AgentManager, type SessionRecord } from './agents/agent-manager'
import type { PermissionMode } from './agents/types'
import { FleetService } from './agents/fleet'
import { TitleService } from './agents/titles'
import { sessionUsage, usageReport } from './agents/usage'
import { hasSteeringBridge, listSteering, sendSteering } from './agents/steering'
import { TranscriptMirror, transcriptPath } from './agents/transcript-mirror'
import { diffShortstat, diffFull, gitSyncState, gitPush } from './util/git'
import { SyncManager } from './sync/sync-manager'
import {
  setApiKey,
  getApiKey,
  createFolder,
  credentialKind,
  startDeviceSignIn,
  pollDeviceSignIn,
  revokeDeviceSession,
} from './sync/sync-client'
import os from 'node:os'
import { setProviderApiKey, getProviderApiKey } from './agents/provider-credentials'
import { ScheduleService, createPullRequest, installPlugin, listPlugins, listPullRequests, setPluginEnabled } from './integrations'

export const vault = new VaultManager()
const watcher = new VaultWatcher(vault)
export const agents = new AgentManager(vault)
const titles = new TitleService()
const fleet = new FleetService(agents, titles)
const sync = new SyncManager(vault)
const schedules = new ScheduleService(async (task) => {
  await agents.startPlanSession(task.goal, null, 'acceptEdits')
})
let mirror: TranscriptMirror | null = null

function toSummary(record: SessionRecord) {
  const { sentCommentIds: _s, stageRelPath, ...rest } = record
  const { planRelPaths: _p, taskItems, artifacts: _a, ...rest2 } = rest
  // The checklist comes from TodoWrite when present, else the Task tools.
  const todos =
    record.todos && record.todos.length > 0
      ? record.todos
      : (taskItems ?? []).map((t) => ({ status: t.status, text: t.text }))
  const docs = vault.listDocs()
  // The deliverable file may predate the watcher's index entry; resolve at
  // read time and fall back to the bound plan doc.
  const stageDocId =
    (stageRelPath ? docs.find((d) => d.relPath === stageRelPath)?.docId : null) ??
    record.planDocId ??
    null
  // The artifact ledger, docIds resolved lazily (null until the vault indexes
  // a fresh file — the renderer shows a skeleton under the right label).
  const artifacts = agents
    .ledgerOf(record)
    .map((a) => ({ ...a, docId: docs.find((d) => d.relPath === a.relPath)?.docId ?? null }))
  // Legacy mirror of the ledger's plan rows (kept for compatibility).
  const planDocIds = artifacts
    .filter((a) => a.role === 'plan' && a.docId)
    .map((a) => a.docId as string)
  return {
    ...rest2,
    todos,
    stageDocId,
    planDocIds,
    artifacts,
    running: record.running ?? false,
    busy: record.busy ?? false,
  }
}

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

agents.setEmitter((localId, event) => {
  // The renderer event set matches the adapter's minus nothing today;
  // forward as-is.
  broadcast('agents:event', { localId, event })
})

fleet.setOnChange(() => broadcast('agents:fleetChanged', null))
// A freshly generated short name repaints the grid like any fleet change.
titles.setOnChange(() => broadcast('agents:fleetChanged', null))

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
    await fleet.start(path)
    await titles.start(path)
    await schedules.start(path)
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

  // ── Agents ──────────────────────────────────────────────────────────

  ipcMain.handle('agents:detect', async () => agents.detectAdapters())

  ipcMain.handle('agents:list', async () => (await agents.listSessions()).map(toSummary))

  ipcMain.handle('agents:get', async (_e, localId: string) => {
    const record = agents.getSession(localId)
    return record ? toSummary(record) : null
  })

  ipcMain.handle(
    'agents:start',
    async (
      _e,
      opts: {
        adapter: 'claude' | 'codex' | 'pi' | 'openai-compatible'
        permissionMode: PermissionMode
        title?: string
        model?: string | null
        disallowedTools?: string[]
      },
    ) => toSummary(await agents.start(opts)),
  )

  ipcMain.handle(
    'agents:startPlan',
    async (_e, title: string, model?: string | null, permissionMode?: AgentPermissionMode) => {
      const { record, planDocId } = await agents.startPlanSession(title, model, permissionMode)
      return { session: toSummary(record), planDocId }
    },
  )

  ipcMain.handle('agents:startDocChat', async (_e, docId: string, model?: string | null) =>
    toSummary(await agents.startDocChat(docId, model)),
  )

  ipcMain.handle('agents:resumeDiscovered', async (_e, sessionId: string) => {
    const found = (await agents.listDiscovered()).find((d) => d.sessionId === sessionId)
    return toSummary(
      await agents.start({
        adapter: 'claude',
        // acceptEdits, not default: app sessions are non-interactive, so a
        // 'default' permission prompt can never be answered and every file
        // write gets blocked (agents then detour to /tmp).
        permissionMode: 'acceptEdits',
        title: found?.title ?? found?.preview.slice(0, 60) ?? 'Resumed session',
        resumeSessionId: sessionId,
      }),
    )
  })

  ipcMain.handle(
    'agents:send',
    async (_e, localId: string, text: string, images?: AgentImageInput[]) =>
      agents.send(localId, text, images),
  )

  ipcMain.handle('agents:interrupt', async (_e, localId: string) => agents.interrupt(localId))

  ipcMain.handle('agents:stop', async (_e, localId: string) => agents.stop(localId))

  ipcMain.handle('agents:remove', async (_e, localId: string) => agents.remove(localId))

  ipcMain.handle('agents:deleteDiscovered', async (_e, sessionId: string) => {
    await agents.deleteDiscovered(sessionId)
    // The fleet watcher covers the transcript dir (unlink → poke), but nudge
    // a refresh directly so the card disappears immediately.
    broadcast('agents:fleetChanged', null)
  })

  ipcMain.handle('agents:setPermissionMode', async (_e, localId: string, mode: PermissionMode) =>
    agents.setPermissionMode(localId, mode),
  )

  ipcMain.handle('agents:submitPlan', async (_e, localId: string) => agents.submitPlan(localId))
  ipcMain.handle('agents:newPlanRound', async (_e, localId: string, goal?: string) =>
    toSummary(await agents.newPlanRound(localId, goal)),
  )
  ipcMain.handle('agents:setModel', async (_e, localId: string, model: string | null) =>
    agents.setModel(localId, model),
  )
  ipcMain.handle('agents:providerConfig', async () => (await getSettings()).aiProvider)
  ipcMain.handle('agents:setProviderConfig', async (_e, config: AiProviderConfig) => {
    if (config.id !== 'claude' && config.id !== 'meta-muse' && config.id !== 'openai-compatible') {
      throw new Error('Unsupported provider')
    }
    if (!config.endpoint.trim() || !config.model.trim()) throw new Error('Endpoint and model are required')
    return (await patchSettings({ aiProvider: config })).aiProvider
  })
  ipcMain.handle('agents:setProviderApiKey', async (_e, key: string) => setProviderApiKey(key))
  ipcMain.handle('agents:hasProviderApiKey', async () => (await getProviderApiKey()) !== null)

  ipcMain.handle('agents:listDiscovered', async () =>
    (await agents.listDiscovered()).map(({ cwd: _c, ...d }) => d),
  )
  ipcMain.handle('agents:projectTasks', async (_e, projects) => agents.listProjectTasks(projects))

  // ── Mission Control ─────────────────────────────────────────────────

  ipcMain.handle('agents:fleetList', async () => fleet.list())

  ipcMain.handle('agents:openMirror', async (_e, sessionId: string) => {
    const root = vault.rootPath
    if (!root) throw new Error('No vault open')
    // Only one detail view is open at a time — retarget the singleton.
    await mirror?.close()
    mirror = new TranscriptMirror(sessionId, transcriptPath(root, sessionId), (snap) =>
      broadcast('agents:mirrorChanged', snap),
    )
    return mirror.open()
  })

  ipcMain.handle('agents:closeMirror', async (_e, sessionId: string) => {
    if (mirror?.sessionId === sessionId) {
      await mirror.close()
      mirror = null
    }
  })

  ipcMain.handle('agents:readStage', async (_e, sessionId: string) => fleet.readStage(sessionId))

  ipcMain.handle('agents:diffStat', async () => {
    const root = vault.rootPath
    if (!root) return { isRepo: false, files: 0, insertions: 0, deletions: 0 }
    return diffShortstat(root)
  })

  ipcMain.handle('agents:diffFull', async () => {
    const root = vault.rootPath
    if (!root) return { working: '', unpushed: '', capped: false }
    return diffFull(root)
  })

  ipcMain.handle('agents:gitSync', async () => {
    const root = vault.rootPath
    if (!root)
      return { isRepo: false, branch: '', ahead: 0, behind: 0, noUpstream: false, dirtyFiles: 0 }
    return gitSyncState(root)
  })

  ipcMain.handle('agents:push', async () => {
    const root = vault.rootPath
    if (!root) return { ok: false, message: 'No vault open' }
    return gitPush(root)
  })

  ipcMain.handle('agents:setTitle', async (_e, key: string, title: string) =>
    titles.set(key, title),
  )

  ipcMain.handle('agents:sessionUsage', async (_e, sessionId: string) =>
    sessionUsage(requireRoot(), sessionId),
  )

  ipcMain.handle('agents:usageReport', async () => usageReport(requireRoot()))

  ipcMain.handle('agents:hasSteeringBridge', async (_e, sessionId: string) =>
    hasSteeringBridge(requireRoot(), sessionId),
  )

  ipcMain.handle('agents:sendSteering', async (_e, sessionId: string, text: string) =>
    sendSteering(requireRoot(), sessionId, text),
  )

  ipcMain.handle('agents:listSteering', async (_e, sessionId: string) =>
    listSteering(requireRoot(), sessionId),
  )

  // ── Integrations ────────────────────────────────────────────────────
  ipcMain.handle('integrations:pullRequests', async () => listPullRequests(requireRoot()))
  ipcMain.handle('integrations:createPullRequest', async (_e, input) => createPullRequest(requireRoot(), input))
  ipcMain.handle('integrations:plugins', async () => listPlugins())
  ipcMain.handle('integrations:setPluginEnabled', async (_e, id: string, enabled: boolean) => setPluginEnabled(id, enabled))
  ipcMain.handle('integrations:installPlugin', async (_e, id: string) => installPlugin(id))
  ipcMain.handle('integrations:schedules', async () => schedules.list())
  ipcMain.handle('integrations:saveSchedules', async (_e, tasks) => schedules.save(tasks))

  // ── Cloud sync ──────────────────────────────────────────────────────

  ipcMain.handle('sync:setApiKey', async (_e, key: string) => setApiKey(key))

  ipcMain.handle('sync:hasApiKey', async () => (await getApiKey()) !== null)

  ipcMain.handle('sync:credentialKind', async () => credentialKind())

  // Browser-approval sign-in. One invoke drives the whole flow: start the
  // handshake, open the approval page in the default browser, poll until
  // the user decides (or the handshake expires), store the session token.
  // A newer sign-in (or sync:signInCancel) aborts the poll loop.
  let signInGeneration = 0
  ipcMain.handle('sync:signIn', async () => {
    const generation = ++signInGeneration
    const deviceName = `${os.hostname()} — HTML-Docs Desktop`
    const started = await startDeviceSignIn(deviceName)
    void shell.openExternal(started.verificationUrl)

    const deadline = Date.now() + started.expiresIn * 1000
    const intervalMs = Math.max(started.interval, 2) * 1000
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, intervalMs))
      if (generation !== signInGeneration) return { status: 'cancelled' as const }
      const poll = await pollDeviceSignIn(started.deviceCode)
      if (poll.status === 'approved') {
        await setApiKey(poll.token)
        return { status: 'approved' as const, userName: poll.userName }
      }
      if (poll.status === 'denied') return { status: 'denied' as const }
      if (poll.status === 'expired') return { status: 'expired' as const }
    }
    return { status: 'expired' as const }
  })

  ipcMain.handle('sync:signInCancel', async () => {
    signInGeneration++
  })

  ipcMain.handle('sync:signOut', async () => {
    // Revoke server-side first (needs the stored token), then clear locally.
    await revokeDeviceSession()
    await setApiKey('')
  })

  ipcMain.handle('sync:list', async () => sync.listWithStatus())

  ipcMain.handle('sync:pull', async (_e, cloudId: string, opts?: { force?: boolean }) => {
    const result = await sync.pull(cloudId, opts)
    broadcast('vault:docsListChanged', vault.listDocs())
    return result
  })

  ipcMain.handle('sync:push', async (_e, cloudId: string, opts?: { force?: boolean }) =>
    sync.push(cloudId, opts),
  )

  ipcMain.handle('sync:publish', async (_e, docId: string) => sync.publish(docId))

  ipcMain.handle('sync:library', async (_e, opts?: { cached?: boolean }) => sync.library(opts))

  ipcMain.handle('sync:createEmptyDoc', async (_e, title: string) => {
    const result = await sync.createEmptyDoc(title)
    broadcast('vault:docsListChanged', vault.listDocs())
    return result
  })

  ipcMain.handle('sync:importDocFile', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    const picked = win
      ? await dialog.showOpenDialog(win, {
          title: 'Import a doc',
          filters: [{ name: 'HTML documents', extensions: ['html', 'htm'] }],
          properties: ['openFile'],
        })
      : { canceled: true as const, filePaths: [] as string[] }
    if (picked.canceled || picked.filePaths.length === 0) return null
    const result = await sync.importDocFile(picked.filePaths[0])
    broadcast('vault:docsListChanged', vault.listDocs())
    return result
  })

  ipcMain.handle('sync:createFolder', async (_e, name: string) => {
    await createFolder(name)
  })

  // ── Settings / debug ────────────────────────────────────────────────

  ipcMain.handle('settings:get', async () => getSettings())

  ipcMain.handle('settings:set', async (_e, patch: Partial<AppSettings>) => {
    await patchSettings(patch)
  })

  // Debug flags for headless smoke tests (HTMLDOCS_AUTOOPEN=1 auto-opens
  // the first doc after the vault loads; HTMLDOCS_OPEN_SESSION=<sessionId|first>
  // auto-opens a session detail view). Inert in normal runs.
  ipcMain.handle('debug:flags', async () => ({
    autoOpenFirstDoc: process.env.HTMLDOCS_AUTOOPEN === '1',
    autoOpenSession: process.env.HTMLDOCS_OPEN_SESSION || null,
    stageDocRelPath: process.env.HTMLDOCS_STAGE_DOC || null,
    startPlanGoal: process.env.HTMLDOCS_START_PLAN || null,
    // Screenshot harness: capturePage can't composite cross-origin OOPIFs
    // (the sandboxed stage), so screenshot runs relax the stage sandbox to
    // same-origin so it captures. Never set in normal runs.
    screenshotMode: !!process.env.HTMLDOCS_SCREENSHOT,
    // Pre-select a Mission Control status view (active|recent|idle).
    mcTab: process.env.HTMLDOCS_MC_TAB || null,
    // Pre-select a session canvas tab (status|summary|diff|plan ids).
    sessionTab: process.env.HTMLDOCS_SESSION_TAB || null,
    // Open a rail view directly (settings|mission|docs|cloud).
    openView: process.env.HTMLDOCS_OPEN_VIEW || null,
  }))
}
