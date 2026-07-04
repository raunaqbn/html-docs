import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'

/**
 * The authenticated user, memoized for one request via React's `cache()`.
 *
 * `supabase.auth.getUser()` round-trips to Supabase's Auth API on every
 * call — by design, since (unlike `getSession()`) it revalidates the JWT
 * server-side instead of trusting the cookie. A single /documents render
 * used to call it independently from ~5 places (the page, getRootItems,
 * getSharedWithMeDocuments, getSharedWithMeFolders, getPublishedDocuments),
 * paying for that round trip every time. Routing all of them through this
 * cached helper collapses that to one call per request.
 */
export const getCachedUser = cache(async () => {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  return user
})
