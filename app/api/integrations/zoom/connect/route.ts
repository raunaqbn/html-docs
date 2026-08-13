import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { zoomAuthorizeUrl } from '@/lib/integrations/zoom'

export async function GET() {
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  if (!data.user) return NextResponse.redirect('/auth/login')
  try {
    return NextResponse.redirect(zoomAuthorizeUrl(data.user.id))
  } catch (error) {
    console.error('[zoom] authorization start failed:', error)
    return NextResponse.redirect('/settings/integrations?zoom=not_configured')
  }
}
