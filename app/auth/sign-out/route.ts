import { createClient } from '@/lib/supabase/server'
import { NextResponse, type NextRequest } from 'next/server'

export async function POST(request: NextRequest) {
  const supabase = await createClient()
  await supabase.auth.signOut()

  // A form POST needs a 303 so the browser follows the redirect with GET.
  return NextResponse.redirect(new URL('/', request.url), 303)
}
