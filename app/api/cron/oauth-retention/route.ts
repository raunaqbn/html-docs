import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    console.error('[cron/oauth-retention] CRON_SECRET is not set')
    return NextResponse.json({ error: 'Cron not configured.' }, { status: 500 })
  }
  if (req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 })
  }

  const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60_000).toISOString()
  const admin = createAdminClient()
  const [codes, expiredTokens, revokedTokens] = await Promise.all([
    admin.from('oauth_authorization_codes').delete().lt('expires_at', cutoff),
    admin.from('oauth_tokens').delete().lt('refresh_expires_at', cutoff),
    admin.from('oauth_tokens').delete().lt('revoked_at', cutoff),
  ])
  const error = codes.error || expiredTokens.error || revokedTokens.error
  if (error) {
    console.error('[cron/oauth-retention] cleanup failed:', error)
    return NextResponse.json({ error: 'OAuth retention cleanup failed.' }, { status: 500 })
  }
  return NextResponse.json({ ok: true, cutoff, ran_at: new Date().toISOString() })
}
