/**
 * Minimal REST client for the html-docs.com agent API (/api/v1/docs).
 * The API key is stored encrypted with Electron safeStorage.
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

export function baseUrl(): string {
  return process.env.HTMLDOCS_CLOUD_URL || DEFAULT_BASE_URL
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
}

export async function listCloudDocs(): Promise<CloudDocMeta[]> {
  const res = await authedFetch('/api/v1/docs?limit=200')
  const body = (await res.json()) as { docs?: CloudDocMeta[] }
  return body.docs ?? []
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
