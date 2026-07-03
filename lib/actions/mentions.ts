'use server'

import { createAdminClient } from '@/lib/supabase/admin'

/**
 * @-mention resolution + comment notifications.
 *
 * Mentions are scoped to the document's participants (owner + collaborators +
 * people who've already commented) — the people you'd actually tag. The
 * typeahead calls searchMentionableParticipants; notifyCommentActivity (called
 * from createComment) turns @names + replies into `notifications` rows.
 */

type AdminClient = ReturnType<typeof createAdminClient>

export interface MentionCandidate {
  id: string
  name: string
  email: string | null
}

/** Owner + collaborators + prior commenters on a doc, resolved to users. */
async function getParticipants(
  admin: AdminClient,
  documentId: string,
): Promise<MentionCandidate[]> {
  const ids = new Set<string>()

  const { data: doc } = await admin
    .from('documents')
    .select('owner_id')
    .eq('id', documentId)
    .maybeSingle()
  if (doc?.owner_id) ids.add(doc.owner_id)

  const { data: collabs } = await admin
    .from('document_collaborators')
    .select('user_id')
    .eq('document_id', documentId)
  for (const c of (collabs ?? []) as Array<{ user_id: string | null }>) {
    if (c.user_id) ids.add(c.user_id)
  }

  const { data: commenters } = await admin
    .from('document_comments')
    .select('user_id')
    .eq('document_id', documentId)
  for (const c of (commenters ?? []) as Array<{ user_id: string | null }>) {
    if (c.user_id) ids.add(c.user_id)
  }

  if (ids.size === 0) return []
  const { data: users } = await admin
    .from('users')
    .select('id, display_name, email')
    .in('id', Array.from(ids))
  return ((users ?? []) as Array<{ id: string; display_name: string | null; email: string | null }>).map(
    (u) => ({
      id: u.id,
      name: u.display_name || u.email?.split('@')[0] || 'Someone',
      email: u.email ?? null,
    }),
  )
}

/** Typeahead: participants matching `query` by name or email. */
export async function searchMentionableParticipants(
  documentId: string,
  query: string,
): Promise<MentionCandidate[]> {
  const admin = createAdminClient()
  const all = await getParticipants(admin, documentId)
  const q = query.trim().toLowerCase()
  const matches = q
    ? all.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          (c.email?.toLowerCase().includes(q) ?? false),
      )
    : all
  return matches.slice(0, 6)
}

/** Which participants are @-mentioned in `content` (by name or email local-part). */
function findMentioned(content: string, participants: MentionCandidate[]): MentionCandidate[] {
  const lower = content.toLowerCase()
  return participants.filter((p) => {
    const name = p.name.toLowerCase()
    const local = p.email?.split('@')[0]?.toLowerCase()
    return lower.includes(`@${name}`) || (!!local && lower.includes(`@${local}`))
  })
}

async function insertNotification(
  admin: AdminClient,
  row: {
    user_id: string
    type: string
    title: string
    body: string
    href: string
    metadata: Record<string, unknown>
  },
): Promise<void> {
  const { error } = await admin.from('notifications').insert(row)
  if (error) console.error('[mentions] notification insert error:', error)
}

/**
 * Notify people about a new comment: everyone @-mentioned, plus (for a reply)
 * the parent author and other participants in that thread. Skips the author and
 * agent/anonymous rows. Best-effort — never throws into the comment write path.
 */
export async function notifyCommentActivity(opts: {
  documentId: string
  commentId: string
  content: string
  parentId: string | null
  authorId: string | null
  authorName: string | null
}): Promise<void> {
  try {
    const { documentId, commentId, content, parentId, authorId, authorName } = opts
    const admin = createAdminClient()

    const { data: doc } = await admin
      .from('documents')
      .select('title')
      .eq('id', documentId)
      .maybeSingle()
    const docTitle = (doc?.title as string | undefined) || 'a document'
    const actor = authorName || 'Someone'
    const href = `/documents/${documentId}`
    const notified = new Set<string>()
    if (authorId) notified.add(authorId) // never notify yourself

    // 1) @-mentions
    const participants = await getParticipants(admin, documentId)
    for (const m of findMentioned(content, participants)) {
      if (notified.has(m.id)) continue
      notified.add(m.id)
      await insertNotification(admin, {
        user_id: m.id,
        type: 'comment_mention',
        title: `${actor} mentioned you`,
        body: `${actor} mentioned you in a comment on "${docTitle}".`,
        href,
        metadata: { document_id: documentId, comment_id: commentId },
      })
    }

    // 2) Reply: parent author + other thread participants
    if (parentId) {
      const { data: thread } = await admin
        .from('document_comments')
        .select('id, user_id, author_type')
        .or(`id.eq.${parentId},parent_id.eq.${parentId}`)
        .eq('document_id', documentId)
      for (const c of (thread ?? []) as Array<{
        user_id: string | null
        author_type: string | null
      }>) {
        if (!c.user_id || c.author_type === 'agent') continue
        if (notified.has(c.user_id)) continue
        notified.add(c.user_id)
        await insertNotification(admin, {
          user_id: c.user_id,
          type: 'comment_reply',
          title: `${actor} replied`,
          body: `${actor} replied to a comment thread on "${docTitle}".`,
          href,
          metadata: { document_id: documentId, comment_id: commentId },
        })
      }
    }
  } catch (e) {
    console.error('[mentions] notifyCommentActivity failed:', e)
  }
}
