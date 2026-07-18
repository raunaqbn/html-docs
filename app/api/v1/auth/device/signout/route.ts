import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { hashDeviceSecret, looksLikeDeviceSessionToken } from '@/lib/device-auth'

/**
 * Sign out a device session.
 *
 * `POST /api/v1/auth/device/signout` — authenticated by the session's own
 * bearer token (`Authorization: Bearer hds_…`). Revokes exactly that
 * session (soft delete), so the desktop's local sign-out also kills the
 * credential server-side. Idempotent: revoking an already-revoked or
 * unknown token still returns ok.
 */
export async function POST(req: NextRequest) {
  try {
    const auth = req.headers.get('authorization') || ''
    const token = auth.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() || ''
    if (!looksLikeDeviceSessionToken(token)) {
      return NextResponse.json(
        { error: 'This endpoint requires a device session token (Bearer hds_…).' },
        { status: 401 },
      )
    }

    const admin = createAdminClient()
    await admin
      .from('device_sessions')
      .update({ revoked_at: new Date().toISOString() })
      .eq('token_hash', hashDeviceSecret(token))
      .is('revoked_at', null)

    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error('[v1/auth/device/signout] failed:', error)
    return NextResponse.json({ error: 'Failed to sign out.' }, { status: 500 })
  }
}
