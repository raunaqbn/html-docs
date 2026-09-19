import type { createAdminClient } from '@/lib/supabase/admin'
import type { Notification } from '@/lib/types'

/**
 * Reconcile old comment notifications as well as new ones, including threads
 * resolved through the API. Walk parents so replies inherit thread resolution.
 */
export async function getActiveNotifications(admin: ReturnType<typeof createAdminClient>, userId: string): Promise<Notification[]> {
  const notifications: Notification[] = []
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await admin.from('notifications')
      .select('*').eq('user_id', userId).eq('read', false)
      .order('created_at', { ascending: false }).order('id')
      .range(offset, offset + 999)
    if (error) throw new Error('Could not load notifications.')
    notifications.push(...(data as Notification[]))
    if (data.length < 1000) break
  }

  type CommentState = { id: string; parent_id: string | null; resolved: boolean; document_id: string }
  const comments = new Map<string, CommentState>()
  const checked = new Set<string>()
  let pending = notifications
    .filter((n) => n.type === 'comment_mention' || n.type === 'comment_reply')
    .map((n) => n.metadata?.comment_id)
    .filter((id): id is string => typeof id === 'string')
  while (pending.length) {
    const ids = [...new Set(pending)].filter((id) => !checked.has(id))
    if (!ids.length) break
    pending = []
    for (let offset = 0; offset < ids.length; offset += 100) {
      const batch = ids.slice(offset, offset + 100)
      const { data, error } = await admin.from('document_comments')
        .select('id, parent_id, resolved, document_id').in('id', batch)
      if (error) throw new Error('Could not load notification threads.')
      batch.forEach((id) => checked.add(id))
      for (const comment of data as CommentState[]) {
        comments.set(comment.id, comment)
        if (comment.parent_id) pending.push(comment.parent_id)
      }
    }
  }

  // A reply acknowledges earlier activity in that thread for its author only.
  const lastReplies = new Map<string, string>()
  const threadIds = [...comments.keys()]
  for (let offset = 0; offset < threadIds.length; offset += 100) {
    for (let page = 0; ; page += 1000) {
      const { data, error } = await admin.from('document_comments')
        .select('parent_id, created_at').eq('user_id', userId)
        .in('parent_id', threadIds.slice(offset, offset + 100))
        .order('id').range(page, page + 999)
      if (error) throw new Error('Could not load notification replies.')
      for (const reply of data) {
        if (!lastReplies.has(reply.parent_id) || new Date(reply.created_at).getTime() > new Date(lastReplies.get(reply.parent_id)!).getTime()) {
          lastReplies.set(reply.parent_id, reply.created_at)
        }
      }
      if (data.length < 1000) break
    }
  }

  const dismissed = notifications.filter((n) => {
    if (n.type === 'access_request_resolved') return true
    if (n.type !== 'comment_mention' && n.type !== 'comment_reply') return false
    let id = n.metadata?.comment_id
    const visited = new Set<string>()
    while (typeof id === 'string' && !visited.has(id)) {
      visited.add(id)
      const comment = comments.get(id)
      if (!comment) return true
      if (comment.document_id !== n.metadata?.document_id) return false
      if (comment.resolved) return true
      const repliedAt = lastReplies.get(id)
      if (repliedAt && new Date(repliedAt).getTime() > new Date(n.created_at).getTime()) return true
      id = comment.parent_id
    }
    return false
  })
  for (let offset = 0; offset < dismissed.length; offset += 100) {
    const { error } = await admin.from('notifications').update({ read: true })
      .eq('user_id', userId).in('id', dismissed.slice(offset, offset + 100).map((n) => n.id))
    if (error) throw new Error('Could not dismiss handled notifications.')
  }
  const dismissedIds = new Set(dismissed.map((n) => n.id))
  return notifications.filter((n) => !dismissedIds.has(n.id))
}

