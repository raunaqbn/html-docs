import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { syncGranolaConnection } from '@/lib/integrations/granola'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 })
  }
  const admin = createAdminClient()
  const { data: connections, error } = await admin
    .from('integration_connections')
    .select('id, user_id, access_token_encrypted, cursor, metadata')
    .eq('provider', 'granola')
    .is('revoked_at', null)
    .limit(25)
  if (error) return NextResponse.json({ error: 'Unable to load integrations.' }, { status: 500 })

  const results = []
  for (const connection of connections || []) {
    try {
      results.push({ id: connection.id, ok: true, ...(await syncGranolaConnection(admin, connection)) })
    } catch (syncError) {
      console.error('[meeting-imports] Granola sync failed:', connection.id, syncError)
      results.push({ id: connection.id, ok: false })
    }
  }
  return NextResponse.json({ ok: true, connections: results, ran_at: new Date().toISOString() })
}
