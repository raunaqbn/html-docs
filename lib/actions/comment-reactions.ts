'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

/**
 * Emoji reactions on comments. See scripts/sql/comment_reactions.sql.
 */

export interface Reaction {
  id: string
  comment_id: string
  user_id: string | null
  user_name: string | null
  emoji: string
  created_at: string
}

/** A reaction summary for one comment: counts per emoji + which the caller made. */
export interface ReactionSummary {
  emoji: string
  count: number
  reactedByMe: boolean
  /** Display names of reactors (for a tooltip). */
  names: string[]
}

function displayNameFor(user: {
  email?: string | null
  user_metadata?: Record<string, unknown>
} | null): string | null {
  const meta = user?.user_metadata
  return (
    (meta?.display_name as string | undefined) ||
    (meta?.full_name as string | undefined) ||
    (meta?.name as string | undefined) ||
    user?.email?.split('@')[0] ||
    null
  )
}

/** Toggle a reaction: adds it if absent, removes it if the caller already made
 *  that exact (comment, emoji). Returns the new reacted state. */
export async function toggleReaction(
  commentId: string,
  emoji: string,
): Promise<{ ok: boolean; reacted?: boolean; error?: string }> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { ok: false, error: 'Sign in to react.' }
  const admin = createAdminClient()

  const { data: existing } = await admin
    .from('comment_reactions')
    .select('id')
    .eq('comment_id', commentId)
    .eq('user_id', user.id)
    .eq('emoji', emoji)
    .maybeSingle()

  if (existing) {
    await admin.from('comment_reactions').delete().eq('id', existing.id)
    return { ok: true, reacted: false }
  }

  const { error } = await admin.from('comment_reactions').insert({
    comment_id: commentId,
    user_id: user.id,
    user_name: displayNameFor(user),
    emoji,
  })
  if (error) {
    console.error('[reactions] toggle error:', error)
    return { ok: false, error: 'Failed to react.' }
  }
  return { ok: true, reacted: true }
}

/** Reaction summaries keyed by comment id, for a set of comments. */
export async function getReactionsForComments(
  commentIds: string[],
): Promise<Record<string, ReactionSummary[]>> {
  if (commentIds.length === 0) return {}
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  const admin = createAdminClient()

  const { data, error } = await admin
    .from('comment_reactions')
    .select('comment_id, user_id, user_name, emoji')
    .in('comment_id', commentIds)
  if (error) {
    console.error('[reactions] get error:', error)
    return {}
  }

  const byComment: Record<string, Map<string, ReactionSummary>> = {}
  for (const r of (data ?? []) as Reaction[]) {
    const map = (byComment[r.comment_id] ??= new Map())
    const s = map.get(r.emoji) ?? {
      emoji: r.emoji,
      count: 0,
      reactedByMe: false,
      names: [],
    }
    s.count += 1
    if (user && r.user_id === user.id) s.reactedByMe = true
    if (r.user_name) s.names.push(r.user_name)
    map.set(r.emoji, s)
  }

  const out: Record<string, ReactionSummary[]> = {}
  for (const [cid, map] of Object.entries(byComment)) {
    out[cid] = Array.from(map.values()).sort((a, b) => b.count - a.count)
  }
  return out
}
