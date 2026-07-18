import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  generateDeviceSessionToken,
  hashDeviceSecret,
} from '@/lib/device-auth'
import { checkRateLimit, pruneRateLimitBuckets } from '@/lib/rate-limit'

/**
 * Poll a desktop device login for approval.
 *
 * `POST /api/v1/auth/device/poll` — body `{ device_code: "hdd_…" }`.
 * Authenticated by the secret device code itself (looked up hashed).
 *
 * Response `status` values:
 *   pending  — user hasn't approved yet; keep polling
 *   approved — first successful claim; body also carries the minted
 *              session token (`token`, shown once) and the user
 *   denied   — user clicked Deny
 *   expired  — handshake timed out (10 min); start over
 *
 * A request row is single-use: the first poll that sees `approved`
 * atomically flips it to `claimed` and mints the session; any later
 * poll with the same code gets 404.
 */

export async function POST(req: NextRequest) {
  try {
    pruneRateLimitBuckets()

    let deviceCode = ''
    try {
      const body = (await req.json()) as { device_code?: unknown }
      if (typeof body.device_code === 'string') deviceCode = body.device_code.trim()
    } catch {
      // fall through to the missing-code error
    }
    if (!deviceCode) {
      return NextResponse.json({ error: 'Missing device_code.' }, { status: 400 })
    }

    const codeHash = hashDeviceSecret(deviceCode)
    // The code hash is the poller's identity — rate-limit per handshake.
    const rl = checkRateLimit(`device-poll:${codeHash}`, 'read')
    if (!rl.ok) {
      return NextResponse.json(
        { error: 'Polling too fast. Slow down.' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfter) } },
      )
    }

    const admin = createAdminClient()
    const { data: request } = await admin
      .from('device_login_requests')
      .select('id, status, user_id, device_name, expires_at')
      .eq('device_code_hash', codeHash)
      .maybeSingle()

    if (!request || request.status === 'claimed') {
      return NextResponse.json({ error: 'Unknown or already-used device code.' }, { status: 404 })
    }

    if (new Date(request.expires_at).getTime() < Date.now()) {
      return NextResponse.json({ status: 'expired' })
    }

    if (request.status === 'pending') {
      return NextResponse.json({ status: 'pending' })
    }
    if (request.status === 'denied') {
      return NextResponse.json({ status: 'denied' })
    }

    // status === 'approved' — claim it atomically. Only the poll that wins
    // this update mints the session; a concurrent duplicate gets 404.
    const { data: claimed } = await admin
      .from('device_login_requests')
      .update({ status: 'claimed' })
      .eq('id', request.id)
      .eq('status', 'approved')
      .select('id, user_id')
      .maybeSingle()

    if (!claimed?.user_id) {
      return NextResponse.json({ error: 'Unknown or already-used device code.' }, { status: 404 })
    }

    const token = generateDeviceSessionToken()
    const { error: sessionError } = await admin.from('device_sessions').insert({
      user_id: claimed.user_id,
      token_prefix: token.prefix,
      token_hash: token.hash,
      device_name: request.device_name || 'Desktop',
    })
    if (sessionError) {
      console.error('[v1/auth/device/poll] session insert error:', sessionError)
      return NextResponse.json({ error: 'Failed to create device session.' }, { status: 500 })
    }

    const { data: profile } = await admin
      .from('users')
      .select('display_name, email')
      .eq('id', claimed.user_id)
      .maybeSingle()

    return NextResponse.json({
      status: 'approved',
      token: token.plaintext,
      user: {
        id: claimed.user_id,
        name:
          profile?.display_name ||
          profile?.email?.split('@')[0] ||
          'You',
        email: profile?.email ?? null,
      },
    })
  } catch (error) {
    console.error('[v1/auth/device/poll] failed:', error)
    return NextResponse.json({ error: 'Failed to poll device login.' }, { status: 500 })
  }
}
