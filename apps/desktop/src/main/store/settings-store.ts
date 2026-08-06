/**
 * Tiny JSON settings file in the app's userData dir. Secrets (the cloud
 * API key, M6) go through safeStorage, not here.
 */

import { app } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import {
  META_MUSE_ENDPOINT,
  META_MUSE_MODEL,
  type AppSettings,
} from '../../shared/ipc-contract'

const DEFAULTS: AppSettings = {
  lastVaultPath: null,
  projects: [],
  aiProvider: {
    id: 'meta-muse',
    endpoint: META_MUSE_ENDPOINT,
    model: META_MUSE_MODEL,
  },
}

function settingsPath(): string {
  return path.join(app.getPath('userData'), 'settings.json')
}

export async function getSettings(): Promise<AppSettings> {
  try {
    const raw = await fs.readFile(settingsPath(), 'utf8')
    return { ...DEFAULTS, ...JSON.parse(raw) }
  } catch {
    return { ...DEFAULTS }
  }
}

export async function patchSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const next = { ...(await getSettings()), ...patch }
  await fs.mkdir(path.dirname(settingsPath()), { recursive: true })
  await fs.writeFile(settingsPath(), JSON.stringify(next, null, 2), 'utf8')
  return next
}
