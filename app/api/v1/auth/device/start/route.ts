import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { generateApprovalCode, generateDeviceCode } from '@/lib/device-auth'
import { checkRateLimit, pruneRateLimitBuckets } from '@/lib/rate-limit'
import { getShareBaseUrl } from '@/lib/share-url'

/**
 * Begin a desktop device login (browser-approval flow).
 *
 * `POST /api/v1/auth/device/start` — body `{ device_name?: string }`.
 * Unauthenticated by design: the caller is a desktop app that has no
 * credential yet. Mints a secret device code (returned once, stored
 * hashed) and a non-secret approval code, and returns the browser URL
 * the user approves the login at.
 *
 * Response:
 *   {
 *     device_code:      "hdd_…",   // secret — poll with this
 *     verification_url: "https://…/auth/device?code=<approval_code>",
 *     expires_in:       600,       // seconds
 *     interval:         3          // suggested polling interval, seconds
 *   }
 */

const EXPIRES_IN_SECONDS = 600
const POLL_INTERVAL_SECONDS = 3
const MAX_DEVICE_NAME_LEN = 80

export async function POST(req: NextRequest) {
  try {
    pruneRateLimitBuckets()
    // Handshake starts are cheap but unauthenticated — bucket by IP.
    const ip =
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
    const rl = checkRateLimit(`device-start:${ip}`, 'write')
    if (!rl.ok) {
      return NextResponse.json(
        { error: 'Rate limit exceeded. Slow down and retry.' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfter) } },
      )
    }

    let deviceName = 'Desktop'
    try {
      const body = (await req.json()) as { device_name?: unknown }
      if (typeof body.device_name === 'string' && body.device_name.trim()) {
        deviceName = body.device_name.replace(/\s+/g, ' ').trim().slice(0, MAX_DEVICE_NAME_LEN)
      }
    } catch {
      // empty / non-JSON body is fine — default device name
    }

    const deviceCode = generateDeviceCode()
    const approvalCode = generateApprovalCode()

    const admin = createAdminClient()
    const { error } = await admin.from('device_login_requests').insert({
      device_code_hash: deviceCode.hash,
      approval_code: approvalCode,
      device_name: deviceName,
      status: 'pending',
      expires_at: new Date(Date.now() + EXPIRES_IN_SECONDS * 1000).toISOString(),
    })
    if (error) {
      console.error('[v1/auth/device/start] insert error:', error)
      return NextResponse.json(
        { error: 'Failed to start device login. Has scripts/sql/device_sessions.sql been run?' },
        { status: 500 },
      )
    }

    // Canonical domain when configured; the request origin keeps local
    // dev working (getShareBaseUrl returns '' server-side without env).
    const base = getShareBaseUrl() || req.nextUrl.origin
    return NextResponse.json({
      device_code: deviceCode.plaintext,
      verification_url: `${base}/auth/device?code=${approvalCode}`,
      expires_in: EXPIRES_IN_SECONDS,
      interval: POLL_INTERVAL_SECONDS,
    })
  } catch (error) {
    console.error('[v1/auth/device/start] failed:', error)
    return NextResponse.json({ error: 'Failed to start device login.' }, { status: 500 })
  }
}
