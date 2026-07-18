/**
 * Device-login code + session-token minting and hashing.
 *
 * A plain module (NOT 'use server') — pure crypto helpers with no auth
 * and no DB access, mirroring lib/agent-keys.ts. Imported by the device
 * handshake routes (app/api/v1/auth/device/*), the approval action
 * (lib/actions/device-login.ts), and the API auth resolver
 * (app/api/v1/_auth.ts).
 *
 * Three artifacts, one handshake:
 *
 *   device code   `hdd_` + 32 hex — the desktop's secret for polling.
 *                 Only its SHA-256 hash is stored.
 *   approval code 16 hex chars — embedded in the browser approval URL.
 *                 Not a secret by itself: approving requires a signed-in
 *                 session and an explicit click.
 *   session token `hds_` + 32 hex — the long-lived credential handed to
 *                 the desktop on claim. Only its SHA-256 hash is stored;
 *                 the v1 API resolves it with a USER persona.
 */

import { createHash, randomBytes } from 'crypto'

const DEVICE_CODE_PREFIX = 'hdd_'
const SESSION_TOKEN_PREFIX = 'hds_'
/** Chars of the plaintext kept as the non-secret, UI-displayable prefix. */
const DISPLAY_PREFIX_LEN = 12 // `hds_` + 8 hex

/** SHA-256 hex digest — the only form of codes/tokens stored in the DB. */
export function hashDeviceSecret(plaintext: string): string {
  return createHash('sha256').update(plaintext.trim()).digest('hex')
}

/** Mint the secret code the desktop polls the handshake with. */
export function generateDeviceCode(): { plaintext: string; hash: string } {
  const plaintext = DEVICE_CODE_PREFIX + randomBytes(16).toString('hex')
  return { plaintext, hash: hashDeviceSecret(plaintext) }
}

/** Mint the non-secret code that addresses the browser approval page. */
export function generateApprovalCode(): string {
  return randomBytes(8).toString('hex')
}

/**
 * Mint a device-session token. Returns the plaintext (handed to the
 * desktop exactly once), the displayable prefix, and the hash to persist.
 */
export function generateDeviceSessionToken(): {
  plaintext: string
  prefix: string
  hash: string
} {
  const plaintext = SESSION_TOKEN_PREFIX + randomBytes(16).toString('hex')
  return {
    plaintext,
    prefix: plaintext.slice(0, DISPLAY_PREFIX_LEN),
    hash: hashDeviceSecret(plaintext),
  }
}

/** True if a bearer credential is shaped like a device-session token. */
export function looksLikeDeviceSessionToken(value: string): boolean {
  return /^hds_[0-9a-f]{32}$/.test(value.trim())
}
