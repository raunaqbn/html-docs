/**
 * Secret storage for the user's OpenAI-compatible provider key. Kept out of
 * settings.json and session records: only the Electron main process reads it.
 */
import { app, safeStorage } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'

function keyPath(): string {
  return path.join(app.getPath('userData'), 'agent-provider-key.bin')
}

export async function setProviderApiKey(key: string): Promise<void> {
  const value = key.trim()
  if (!value) {
    await fs.rm(keyPath(), { force: true })
    return
  }
  const bytes = safeStorage.isEncryptionAvailable()
    ? safeStorage.encryptString(value)
    : Buffer.from(value, 'utf8')
  await fs.mkdir(path.dirname(keyPath()), { recursive: true })
  await fs.writeFile(keyPath(), bytes)
}

export async function getProviderApiKey(): Promise<string | null> {
  try {
    const bytes = await fs.readFile(keyPath())
    return safeStorage.isEncryptionAvailable()
      ? safeStorage.decryptString(bytes)
      : bytes.toString('utf8')
  } catch {
    // Meta's official SDK/quickstart variable. This also keeps local
    // development secrets in an ignored .env.local instead of source.
    return process.env.MODEL_API_KEY?.trim() || null
  }
}
