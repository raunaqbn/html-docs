import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { encryptIntegrationSecret } from '@/lib/integrations/crypto'
import { testGranolaKey } from '@/lib/integrations/granola'

async function currentUser() {
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  return data.user
}

export async function GET() {
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 })
  const { data } = await createAdminClient()
    .from('integration_connections')
    .select('id, external_account_email, metadata, revoked_at, created_at, updated_at')
    .eq('user_id', user.id)
    .eq('provider', 'granola')
    .is('revoked_at', null)
    .maybeSingle()
  return NextResponse.json({ connection: data || null })
}

export async function POST(req: NextRequest) {
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 })
  const body = (await req.json().catch(() => null)) as { api_key?: string } | null
  const apiKey = body?.api_key?.trim()
  if (!apiKey || apiKey.length > 1_000) {
    return NextResponse.json({ error: 'A Granola API key is required.' }, { status: 400 })
  }
  try {
    await testGranolaKey(apiKey)
    const now = new Date().toISOString()
    const { error } = await createAdminClient().from('integration_connections').upsert(
      {
        user_id: user.id,
        provider: 'granola',
        external_account_id: 'default',
        external_account_email: user.email || null,
        access_token_encrypted: encryptIntegrationSecret(apiKey),
        metadata: { last_successful_sync: new Date(Date.now() - 7 * 86400_000).toISOString() },
        revoked_at: null,
        updated_at: now,
      },
      { onConflict: 'user_id,provider,external_account_id' },
    )
    if (error) throw error
    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error('[granola] connect failed:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to connect Granola.' },
      { status: 400 },
    )
  }
}

export async function DELETE() {
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 })
  const { error } = await createAdminClient()
    .from('integration_connections')
    .delete()
    .eq('user_id', user.id)
    .eq('provider', 'granola')
  if (error) return NextResponse.json({ error: 'Unable to disconnect Granola.' }, { status: 500 })
  return NextResponse.json({ ok: true })
}
