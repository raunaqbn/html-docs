import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  exchangeZoomCode,
  saveZoomConnection,
  verifyZoomOAuthState,
} from '@/lib/integrations/zoom'

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get('code')
  const state = req.nextUrl.searchParams.get('state')
  const verified = state ? verifyZoomOAuthState(state) : null
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  if (!code || !verified || !data.user || data.user.id !== verified.userId) {
    return NextResponse.redirect(new URL('/settings/integrations?zoom=invalid_state', req.url))
  }
  try {
    const token = await exchangeZoomCode(code)
    await saveZoomConnection(createAdminClient(), data.user.id, token)
    return NextResponse.redirect(new URL('/settings/integrations?zoom=connected', req.url))
  } catch (error) {
    console.error('[zoom] callback failed:', error)
    return NextResponse.redirect(new URL('/settings/integrations?zoom=error', req.url))
  }
}
