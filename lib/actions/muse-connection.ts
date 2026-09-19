'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

export type MuseConnectionStatus =
  | { state: 'signed-out' | 'not-connected' | 'waiting' | 'error' }
  | { state: 'connected'; lastUsedAt: string }

/** Only report authenticated activity on an active Muse key, never a button click. */
export async function getMuseConnectionStatus(): Promise<MuseConnectionStatus> {
  try {
    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (!user) return { state: authError && authError.name !== 'AuthSessionMissingError' ? 'error' : 'signed-out' }
    const { data, error } = await createAdminClient()
      .from('agent_api_keys')
      .select('last_used_at')
      .eq('user_id', user.id)
      .is('revoked_at', null)
      .or('agent_name.ilike.muse,name.ilike.muse')
      .order('last_used_at', { ascending: false, nullsFirst: false })
      .limit(1)
    if (error) return { state: 'error' }
    if (!data?.length) return { state: 'not-connected' }
    return data[0].last_used_at
      ? { state: 'connected', lastUsedAt: data[0].last_used_at }
      : { state: 'waiting' }
  } catch {
    return { state: 'error' }
  }
}
