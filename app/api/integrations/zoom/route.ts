import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { decryptIntegrationSecret } from '@/lib/integrations/crypto'
import { revokeZoomToken } from '@/lib/integrations/zoom'

async function userId() {
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  return data.user?.id || null
}

export async function GET() {
  const id = await userId()
  if (!id) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 })
  const { data } = await createAdminClient()
    .from('integration_connections')
    .select('id, external_account_id, external_account_email, scopes, created_at, updated_at')
    .eq('user_id', id)
    .eq('provider', 'zoom')
    .is('revoked_at', null)
  return NextResponse.json({ connections: data || [] })
}

export async function DELETE() {
  const id = await userId()
  if (!id) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 })
  const admin = createAdminClient()
  const { data: rows } = await admin
    .from('integration_connections')
    .select('id, access_token_encrypted')
    .eq('user_id', id)
    .eq('provider', 'zoom')
  for (const row of rows || []) {
    try {
      await revokeZoomToken(decryptIntegrationSecret(row.access_token_encrypted))
    } catch {
      // Local credential deletion still wins if Zoom is unavailable.
    }
  }
  const { error } = await admin
    .from('integration_connections')
    .delete()
    .eq('user_id', id)
    .eq('provider', 'zoom')
  if (error) return NextResponse.json({ error: 'Unable to disconnect Zoom.' }, { status: 500 })
  return NextResponse.json({ ok: true })
}
