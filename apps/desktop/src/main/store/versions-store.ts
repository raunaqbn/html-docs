/**
 * Local version history: .htmldocs/versions/<docId>/<timestamp>.json in the
 * vault. Same snapshot shape and retention policy as the web app
 * (MAX_AUTO_VERSIONS unnamed kept; named + most-recent never pruned).
 */

import { promises as fs } from 'node:fs'
import path from 'node:path'
import {
  MAX_AUTO_VERSIONS,
  snapshotsEqual,
  type VersionSnapshot,
} from '@html-docs/editor/model/version-shape'
import type { LocalVersion } from '../../shared/ipc-contract'

interface StoredVersion extends LocalVersion {
  snapshot: VersionSnapshot
}

function versionsDir(vaultRoot: string, docId: string): string {
  return path.join(vaultRoot, '.htmldocs', 'versions', encodeURIComponent(docId))
}

async function readAll(vaultRoot: string, docId: string): Promise<StoredVersion[]> {
  const dir = versionsDir(vaultRoot, docId)
  let files: string[]
  try {
    files = await fs.readdir(dir)
  } catch {
    return []
  }
  const versions: StoredVersion[] = []
  for (const file of files) {
    if (!file.endsWith('.json')) continue
    try {
      versions.push(JSON.parse(await fs.readFile(path.join(dir, file), 'utf8')))
    } catch {
      // torn/corrupt version file — skip, never block the editor
    }
  }
  versions.sort((a, b) => b.created_at.localeCompare(a.created_at))
  return versions
}

function versionPath(vaultRoot: string, docId: string, versionId: string): string {
  return path.join(versionsDir(vaultRoot, docId), `${versionId}.json`)
}

export async function listVersions(vaultRoot: string, docId: string): Promise<LocalVersion[]> {
  return (await readAll(vaultRoot, docId)).map(({ snapshot: _s, ...meta }) => meta)
}

export async function getVersionSnapshot(
  vaultRoot: string,
  docId: string,
  versionId: string,
): Promise<VersionSnapshot | null> {
  try {
    const stored: StoredVersion = JSON.parse(
      await fs.readFile(versionPath(vaultRoot, docId, versionId), 'utf8'),
    )
    return stored.snapshot
  } catch {
    return null
  }
}

/** Returns null when the snapshot equals the latest stored one (no-op). */
export async function createVersion(
  vaultRoot: string,
  docId: string,
  snapshot: VersionSnapshot,
  opts: { name?: string; authorType?: 'human' | 'agent'; agentName?: string } = {},
): Promise<LocalVersion | null> {
  const existing = await readAll(vaultRoot, docId)
  if (!opts.name && existing[0] && snapshotsEqual(existing[0].snapshot, snapshot)) {
    return null
  }

  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const stored: StoredVersion = {
    id,
    name: opts.name ?? null,
    created_at: new Date().toISOString(),
    author_type: opts.authorType ?? 'human',
    agent_name: opts.agentName ?? null,
    snapshot,
  }
  const dir = versionsDir(vaultRoot, docId)
  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(versionPath(vaultRoot, docId, id), JSON.stringify(stored), 'utf8')

  // Prune: unnamed beyond the cap (never the most recent, never named).
  const all = [stored, ...existing]
  const unnamed = all.filter((v) => v.name === null)
  for (const victim of unnamed.slice(MAX_AUTO_VERSIONS)) {
    if (victim.id === all[0].id) continue
    await fs.rm(versionPath(vaultRoot, docId, victim.id), { force: true })
  }

  const { snapshot: _s, ...meta } = stored
  return meta
}

export async function renameVersion(
  vaultRoot: string,
  docId: string,
  versionId: string,
  name: string,
): Promise<void> {
  const file = versionPath(vaultRoot, docId, versionId)
  const stored: StoredVersion = JSON.parse(await fs.readFile(file, 'utf8'))
  stored.name = name
  await fs.writeFile(file, JSON.stringify(stored), 'utf8')
}

export async function removeVersion(
  vaultRoot: string,
  docId: string,
  versionId: string,
): Promise<void> {
  await fs.rm(versionPath(vaultRoot, docId, versionId), { force: true })
}
