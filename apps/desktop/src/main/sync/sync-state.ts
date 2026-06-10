/**
 * Cloud-sync bookkeeping at .htmldocs/sync.json: which local docs map to
 * which html-docs.com docs and what state was last synced (drive-style
 * manual sync — no merging, conflicts surface to the user).
 */

import { promises as fs } from 'node:fs'
import path from 'node:path'

export interface SyncMapping {
  cloudId: string
  /** Share token returned by the API — fallback auth for pushes. */
  token: string | null
  localDocId: string
  relPath: string
  lastSyncedUpdatedAt: string
  /** sha1 of the local file content at last sync. */
  lastSyncedLocalHash: string
}

interface SyncState {
  docs: SyncMapping[]
}

function syncPath(vaultRoot: string): string {
  return path.join(vaultRoot, '.htmldocs', 'sync.json')
}

export async function readSyncState(vaultRoot: string): Promise<SyncState> {
  try {
    return JSON.parse(await fs.readFile(syncPath(vaultRoot), 'utf8'))
  } catch {
    return { docs: [] }
  }
}

export async function upsertMapping(vaultRoot: string, mapping: SyncMapping): Promise<void> {
  const state = await readSyncState(vaultRoot)
  const idx = state.docs.findIndex((d) => d.cloudId === mapping.cloudId)
  if (idx >= 0) state.docs[idx] = mapping
  else state.docs.push(mapping)
  await fs.mkdir(path.dirname(syncPath(vaultRoot)), { recursive: true })
  await fs.writeFile(syncPath(vaultRoot), JSON.stringify(state, null, 2), 'utf8')
}

export async function findMapping(
  vaultRoot: string,
  cloudId: string,
): Promise<SyncMapping | null> {
  const state = await readSyncState(vaultRoot)
  return state.docs.find((d) => d.cloudId === cloudId) ?? null
}
