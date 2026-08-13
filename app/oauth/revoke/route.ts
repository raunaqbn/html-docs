import { NextRequest } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { hashOAuthSecret } from '@/lib/oauth-server'

export async function POST(req: NextRequest) {
  const form = await req.formData().catch(() => null)
  const token = form ? String(form.get('token') || '') : ''
  const clientId = form ? String(form.get('client_id') || '') : ''
  if (token && clientId) {
    const hash = hashOAuthSecret(token)
    await createAdminClient()
      .from('oauth_tokens')
      .update({ revoked_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq('client_id', clientId)
      .or(`access_token_hash.eq.${hash},refresh_token_hash.eq.${hash}`)
  }
  return new Response(null, { status: 200, headers: { 'Cache-Control': 'no-store' } })
}
