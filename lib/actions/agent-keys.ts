'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { generateApiKey } from '@/lib/agent-keys'
import { revalidatePath } from 'next/cache'

/** A key as shown in the dashboard — never includes the hash or plaintext. */
export interface AgentKeyRow {
  id: string
  name: string
  key_prefix: string
  agent_name: string
  last_used_at: string | null
  revoked_at: string | null
  created_at: string
}

export type CreateAgentKeyResult =
  | { ok: true; plaintextKey: string; prefix: string }
  | { ok: false; error: string }

const MAX_NAME_LEN = 80

/**
 * Mint a new agent API key for the signed-in user. The plaintext key is
 * returned exactly once — only its SHA-256 hash is stored — so the caller
 * must surface it to the user immediately.
 */
export async function createAgentKey(
  name: string,
  agentName: string,
): Promise<CreateAgentKeyResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { ok: false, error: 'Sign in to create API keys.' }

  const cleanName = name.trim().slice(0, MAX_NAME_LEN)
  if (!cleanName) return { ok: false, error: 'Give the key a name.' }
  const cleanAgentName = agentName.trim().slice(0, MAX_NAME_LEN) || 'Agent'

  const { plaintext, prefix, hash } = generateApiKey()

  const admin = createAdminClient()
  const { error } = await admin.from('agent_api_keys').insert({
    user_id: user.id,
    name: cleanName,
    key_prefix: prefix,
    key_hash: hash,
    agent_name: cleanAgentName,
  })
  if (error) {
    console.error('[agent-keys] create error:', error)
    return { ok: false, error: 'Failed to create the key.' }
  }

  revalidatePath('/settings/api-keys')
  return { ok: true, plaintextKey: plaintext, prefix }
}

/** List the signed-in user's keys. Never returns the hash or plaintext. */
export async function listAgentKeys(): Promise<AgentKeyRow[]> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return []

  const admin = createAdminClient()
  const { data, error } = await admin
    .from('agent_api_keys')
    .select('id, name, key_prefix, agent_name, last_used_at, revoked_at, created_at')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })

  if (error || !data) {
    console.error('[agent-keys] list error:', error)
    return []
  }
  return data as AgentKeyRow[]
}

/** Revoke a key (soft delete). Scoped to the signed-in user's own keys. */
export async function revokeAgentKey(id: string): Promise<boolean> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return false

  const admin = createAdminClient()
  const { error } = await admin
    .from('agent_api_keys')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', id)
    .eq('user_id', user.id)

  if (error) {
    console.error('[agent-keys] revoke error:', error)
    return false
  }
  revalidatePath('/settings/api-keys')
  return true
}
