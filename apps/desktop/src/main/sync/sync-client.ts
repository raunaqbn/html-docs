/**
 * Minimal REST client for the html-docs.com agent API (/api/v1/docs).
 *
 * The account credential is stored encrypted with Electron safeStorage.
 * Two kinds share one slot:
 *   • device session (`hds_…`) — the preferred, login-derived credential
 *     minted by the browser-approval flow (sign in → attribution is the
 *     real user, not an "Agent")
 *   • legacy agent key (`hdk_…`) — pasted from Settings → Developers;
 *     still accepted so existing setups keep working.
 */

import { app, safeStorage } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'

const DEFAULT_BASE_URL = 'https://www.html-docs.com'

function keyPath(): string {
  return path.join(app.getPath('userData'), 'cloud-key.bin')
}

export async function setApiKey(key: string): Promise<void> {
  const trimmed = key.trim()
  if (!trimmed) {
    await fs.rm(keyPath(), { force: true })
    return
  }
  const encrypted = safeStorage.isEncryptionAvailable()
    ? safeStorage.encryptString(trimmed)
    : Buffer.from(trimmed, 'utf8') // headless/dev fallback
  await fs.mkdir(path.dirname(keyPath()), { recursive: true })
  await fs.writeFile(keyPath(), encrypted)
}

export async function getApiKey(): Promise<string | null> {
  try {
    const raw = await fs.readFile(keyPath())
    return safeStorage.isEncryptionAvailable()
      ? safeStorage.decryptString(raw)
      : raw.toString('utf8')
  } catch {
    return null
  }
}

export type CredentialKind = 'device' | 'key'

/** Which kind of credential is stored, or null when signed out. */
export async function credentialKind(): Promise<CredentialKind | null> {
  const key = await getApiKey()
  if (!key) return null
  return key.startsWith('hds_') ? 'device' : 'key'
}

export function baseUrl(): string {
  return process.env.HTMLDOCS_CLOUD_URL || DEFAULT_BASE_URL
}

// ── Device sign-in (browser-approval flow) ──────────────────────────────

export interface DeviceSignInStart {
  deviceCode: string
  verificationUrl: string
  expiresIn: number
  interval: number
}

/** Begin a device login; the returned URL is opened in the user's browser. */
export async function startDeviceSignIn(deviceName: string): Promise<DeviceSignInStart> {
  const res = await fetch(`${baseUrl()}/api/v1/auth/device/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ device_name: deviceName }),
  })
  const body = (await res.json().catch(() => ({}))) as {
    device_code?: string
    verification_url?: string
    expires_in?: number
    interval?: number
    error?: string
  }
  if (!res.ok || !body.device_code || !body.verification_url) {
    throw new Error(body.error || `Sign-in start failed (${res.status})`)
  }
  return {
    deviceCode: body.device_code,
    verificationUrl: body.verification_url,
    expiresIn: body.expires_in ?? 600,
    interval: body.interval ?? 3,
  }
}

export type DevicePollResult =
  | { status: 'pending' }
  | { status: 'denied' }
  | { status: 'expired' }
  | { status: 'approved'; token: string; userName: string }

/** One poll of a pending device login. */
export async function pollDeviceSignIn(deviceCode: string): Promise<DevicePollResult> {
  const res = await fetch(`${baseUrl()}/api/v1/auth/device/poll`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ device_code: deviceCode }),
  })
  const body = (await res.json().catch(() => ({}))) as {
    status?: string
    token?: string
    user?: { name?: string }
    error?: string
  }
  if (res.status === 429) return { status: 'pending' } // backoff handled by caller
  if (!res.ok) throw new Error(body.error || `Sign-in poll failed (${res.status})`)
  if (body.status === 'approved' && body.token) {
    return { status: 'approved', token: body.token, userName: body.user?.name ?? 'you' }
  }
  if (body.status === 'denied') return { status: 'denied' }
  if (body.status === 'expired') return { status: 'expired' }
  return { status: 'pending' }
}

/** Best-effort server-side revocation of the stored device session. */
export async function revokeDeviceSession(): Promise<void> {
  const key = await getApiKey()
  if (!key || !key.startsWith('hds_')) return
  await fetch(`${baseUrl()}/api/v1/auth/device/signout`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}` },
  }).catch(() => {})
}

async function authedFetch(pathname: string, init: RequestInit = {}): Promise<Response> {
  const key = await getApiKey()
  if (!key) throw new Error('No API key configured')
  const res = await fetch(`${baseUrl()}${pathname}`, {
    ...init,
    headers: { Authorization: `Bearer ${key}`, ...(init.headers ?? {}) },
  })
  if (!res.ok) {
    let detail = `${res.status}`
    try {
      const body = (await res.json()) as { error?: string }
      if (body?.error) detail = `${res.status}: ${body.error}`
    } catch {
      // non-JSON error body
    }
    throw new Error(`Cloud request failed (${detail})`)
  }
  return res
}

export interface CloudDocMeta {
  id: string
  title: string
  updated_at: string
  visibility: string
  published_slug: string | null
  token: string | null
  /** Absent until the server ships folder_id on the list endpoint. */
  folder_id?: string | null
}

export async function listCloudDocs(): Promise<CloudDocMeta[]> {
  // The API caps a page at 200; accounts can hold more. Walk pages until a
  // short one, bounded so a misbehaving server can't loop us forever.
  const all: CloudDocMeta[] = []
  for (let offset = 0; offset < 2000; offset += 200) {
    const res = await authedFetch(`/api/v1/docs?limit=200&offset=${offset}`)
    const body = (await res.json()) as { docs?: CloudDocMeta[] }
    const page = body.docs ?? []
    all.push(...page)
    if (page.length < 200) break
  }
  return all
}

export interface CloudFolderMeta {
  id: string
  parent_folder_id: string | null
  title: string
  visibility: string
  updated_at: string
}

export async function listFolders(): Promise<CloudFolderMeta[]> {
  const res = await authedFetch('/api/v1/folders?limit=200')
  const body = (await res.json()) as { folders?: CloudFolderMeta[] }
  return body.folders ?? []
}

export async function createFolder(name: string): Promise<CloudFolderMeta> {
  const res = await authedFetch('/api/v1/folders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  })
  const body = (await res.json()) as { folder: CloudFolderMeta }
  return body.folder
}

export interface CloudSiteMeta {
  id: string
  folder_id: string
  slug: string
  name: string | null
  access: string
  published_at: string | null
  updated_at: string
}

export async function listSites(): Promise<CloudSiteMeta[]> {
  const res = await authedFetch('/api/v1/sites')
  const body = (await res.json()) as { sites?: CloudSiteMeta[] }
  return body.sites ?? []
}

export interface CloudDoc {
  id: string
  title: string
  html_content: string
  regions: Array<{ region_key: string; content: string }> | Record<string, string>
  updated_at: string
}

export async function getCloudDoc(cloudId: string): Promise<CloudDoc> {
  const res = await authedFetch(`/api/v1/docs/${cloudId}`)
  return (await res.json()) as CloudDoc
}

export async function putCloudDoc(cloudId: string, html: string): Promise<void> {
  await authedFetch(`/api/v1/docs/${cloudId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'text/html' },
    body: html,
  })
}

export interface CreatedCloudDoc {
  id: string
  url: string
  token?: string
}

/** Create a new cloud doc from a local file (first publish). */
export async function createCloudDoc(title: string, html: string): Promise<CreatedCloudDoc> {
  const res = await authedFetch(`/api/v1/docs?title=${encodeURIComponent(title)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/html' },
    body: html,
  })
  return (await res.json()) as CreatedCloudDoc
}
