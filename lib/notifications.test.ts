import assert from 'node:assert/strict'
import test from 'node:test'
import { getActiveNotifications } from './notifications'
import type { Notification } from './types'

type Row = Record<string, unknown>
function database(notifications: Notification[], comments: Row[], failComments = false) {
  const tables: Record<string, Row[]> = { notifications: notifications as unknown as Row[], document_comments: comments }
  return {
    from(table: string) {
      const filters: Array<(row: Row) => boolean> = []
      let update: Row | undefined
      let range = [0, 999]
      const query = {
        select() { return query },
        eq(key: string, value: unknown) { filters.push((r) => r[key] === value); return query },
        in(key: string, values: unknown[]) { filters.push((r) => values.includes(r[key])); return query },
        order() { return query },
        range(start: number, end: number) { range = [start, end]; return query },
        update(value: Row) { update = value; return query },
        then(resolve: (value: unknown) => unknown) {
          if (failComments && table === 'document_comments') return Promise.resolve(resolve({ data: null, error: new Error('offline') }))
          const rows = tables[table].filter((r) => filters.every((f) => f(r)))
          if (update) rows.forEach((r) => Object.assign(r, update))
          return Promise.resolve(resolve({ data: rows.slice(range[0], range[1] + 1).map((r) => ({ ...r })), error: null }))
        },
      }
      return query
    },
  } as unknown as Parameters<typeof getActiveNotifications>[0]
}
function notification(id: string, commentId = id, userId = 'me'): Notification {
  return { id, user_id: userId, type: 'comment_reply', title: 'Reply', body: null, href: '/documents/doc', read: false, metadata: { document_id: 'doc', comment_id: commentId }, created_at: '2026-09-19T10:00:00Z' }
}
function comment(id: string, parentId: string | null = null, resolved = false): Row {
  return { id, parent_id: parentId, resolved, document_id: 'doc', user_id: 'other', created_at: '2026-09-19T09:00:00Z' }
}

test('dismisses resolved roots, nested replies and deleted comments; preserves active and other-user notifications', async () => {
  const rows = [notification('root'), notification('nested'), notification('deleted'), notification('active'), notification('other', 'root', 'someone-else')]
  const db = database(rows, [comment('root', null, true), comment('nested', 'child'), comment('child', 'root'), comment('active')])
  assert.deepEqual((await getActiveNotifications(db, 'me')).map((n) => n.id), ['active'])
  assert.deepEqual(rows.map((n) => n.read), [true, true, true, false, false])
  assert.deepEqual((await getActiveNotifications(db, 'me')).map((n) => n.id), ['active'])
})

test('a personal reply clears earlier thread activity but keeps newer notifications', async () => {
  const rows = [notification('old', 'root'), { ...notification('new', 'root'), created_at: '2026-09-19T12:00:00Z' }]
  const reply = { ...comment('my-reply', 'root'), user_id: 'me', created_at: '2026-09-19T11:00:00Z' }
  const db = database(rows, [comment('root'), reply])
  assert.deepEqual((await getActiveNotifications(db, 'me')).map((n) => n.id), ['new'])
})

test('paginates unread inbox beyond 1000 rows and removes resolved access requests', async () => {
  const rows = Array.from({ length: 1001 }, (_, i) => ({ ...notification(String(i)), type: 'access_granted' }))
  rows.push({ ...notification('resolved'), type: 'access_request_resolved' })
  rows.push({ ...notification('read'), type: 'access_granted', read: true })
  const result = await getActiveNotifications(database(rows, []), 'me')
  assert.equal(result.length, 1001)
  assert.equal(rows[1001].read, true)
})

test('a failed comment lookup does not mistake unavailable threads for deleted ones', async () => {
  const rows = [notification('keep')]
  await assert.rejects(getActiveNotifications(database(rows, [], true), 'me'), /Could not load notification threads/)
  assert.equal(rows[0].read, false)
})
