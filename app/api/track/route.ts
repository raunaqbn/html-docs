import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

/**
 * Lightweight page-view ingestion endpoint. Called from PageViewTracker on
 * every client-side navigation. Writes to `page_views` via the service-role
 * client so anonymous visitors can be recorded without RLS getting in the way.
 *
 * No rate-limiting; this is a personal-scale app. If traffic grows enough to
 * matter we can move ingestion to an Edge Function with a token bucket.
 */
export async function POST(request: Request) {
  let body: { path?: unknown; visitor_id?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'invalid json' }, { status: 400 })
  }

  const path = typeof body.path === 'string' ? body.path : null
  const visitorId = typeof body.visitor_id === 'string' ? body.visitor_id : null
  if (!path || !visitorId) {
    return NextResponse.json({ error: 'missing path or visitor_id' }, { status: 400 })
  }

  // Resolve the signed-in user (if any) from the auth cookie. Anonymous
  // visitors get a null user_id and are tracked only by visitor_id.
  const userClient = await createClient()
  const {
    data: { user },
  } = await userClient.auth.getUser()

  const admin = createAdminClient()
  const { error } = await admin.from('page_views').insert({
    path: path.slice(0, 500),
    visitor_id: visitorId.slice(0, 100),
    user_id: user?.id ?? null,
  })

  if (error) {
    console.error('[v0] track insert error:', error)
    return NextResponse.json({ error: 'insert failed' }, { status: 500 })
  }

  return NextResponse.json({ ok: true })
}
