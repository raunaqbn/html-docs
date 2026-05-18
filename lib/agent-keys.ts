/**
 * Agent API key minting + hashing.
 *
 * A plain module (NOT 'use server') — pure crypto helpers with no auth
 * and no DB access, safe to import from both the session-gated minting
 * action (lib/actions/agent-keys.ts) and the API auth resolver
 * (app/api/v1/_auth.ts).
 *
 * Key format: `hdk_` + 32 lowercase hex chars (128 bits of entropy).
 * Only the SHA-256 hash is ever persisted; the plaintext is shown to
 * the user exactly once at creation time.
 */

import { createHash, randomBytes } from 'crypto'

const KEY_PREFIX = 'hdk_'
/** Chars of the plaintext kept as the non-secret, UI-displayable prefix. */
const DISPLAY_PREFIX_LEN = 12 // `hdk_` + 8 hex

/** SHA-256 hex digest of a plaintext key — the only form stored in the DB. */
export function hashApiKey(plaintext: string): string {
  return createHash('sha256').update(plaintext.trim()).digest('hex')
}

/**
 * Mint a fresh API key. Returns the plaintext (show once, never stored),
 * the displayable prefix, and the hash to persist.
 */
export function generateApiKey(): {
  plaintext: string
  prefix: string
  hash: string
} {
  const plaintext = KEY_PREFIX + randomBytes(16).toString('hex')
  return {
    plaintext,
    prefix: plaintext.slice(0, DISPLAY_PREFIX_LEN),
    hash: hashApiKey(plaintext),
  }
}

/** True if a string is shaped like one of our API keys. */
export function looksLikeApiKey(value: string): boolean {
  return /^hdk_[0-9a-f]{32}$/.test(value.trim())
}
