import assert from 'node:assert/strict'
import test from 'node:test'
import type { SupabaseClient } from '@supabase/supabase-js'
import { deliverSharedDocuments } from './shared-document-delivery'

function fixture(count = 1) {
  const invitations = Array.from({ length: count }, (_, i) => ({
    id: `invite-${i}`, document_id: `doc-${i}`, user_id: 'recipient',
    role: 'editor', created_at: '2026-09-19T00:00:00Z',
    document: { owner_id: 'owner', title: 'Shared document' },
  }))
  const notifications = new Map<string, Record<string, unknown>>()
  const library = new Map<string, Record<string, unknown>>()
  let failLibrary = false
  const client = { from(table: string) {
    let userId: string
    let ids: string[] | undefined
    let start = 0
    let end = Infinity
    const query = {
      select() { return query },
      eq(_column: string, value: string) { userId = value; return query },
      in(_column: string, value: string[]) { ids = value; return query },
      order() { return query },
      range(a: number, b: number) { start = a; end = b; return query },
      then(resolve: (value: unknown) => void) {
        const rows = table === 'document_collaborators' ? invitations : [...notifications.values()]
        resolve({ data: rows.filter(row => row.user_id === userId && (!ids || ids.includes(row.id as string))).slice(start, end + 1), error: null })
      },
      async upsert(rows: Record<string, unknown>[], options: { ignoreDuplicates: boolean }) {
        if (table === 'shared_documents' && failLibrary) return { error: new Error('temporary failure') }
        const target = table === 'shared_documents' ? library : notifications
        for (const row of rows) {
          const key = (table === 'shared_documents' ? row.document_id : row.id) as string
          if (!options.ignoreDuplicates || !target.has(key)) target.set(key, row)
        }
        return { error: null }
      },
    }
    return query
  }} as unknown as SupabaseClient
  return { client, invitations, notifications, library, failLibrary: (value: boolean) => { failLibrary = value } }
}

test('delivers a private invitation before the recipient opens it', async () => {
  const f = fixture()
  await deliverSharedDocuments(f.client, 'recipient')
  assert.equal(f.library.size, 1)
  assert.equal(f.notifications.get('invite-0')?.href, '/d/doc-0')
  assert.equal(f.notifications.get('invite-0')?.type, 'document_shared')
})

test('repeated deliveries preserve read state and removal from the library', async () => {
  const f = fixture()
  await deliverSharedDocuments(f.client, 'recipient')
  f.notifications.get('invite-0')!.read = true
  f.library.clear()
  await deliverSharedDocuments(f.client, 'recipient')
  assert.equal(f.library.size, 0)
  assert.equal(f.notifications.size, 1)
  assert.equal(f.notifications.get('invite-0')?.read, true)
})

test('retries failed library writes without losing the notification', async () => {
  const f = fixture()
  f.failLibrary(true)
  await assert.rejects(deliverSharedDocuments(f.client, 'recipient'))
  assert.equal(f.notifications.size, 0)
  f.failLibrary(false)
  await deliverSharedDocuments(f.client, 'recipient')
  assert.equal(f.library.size, 1)
  assert.equal(f.notifications.size, 1)
})

test('paginates invitations and excludes owners and other recipients', async () => {
  const f = fixture(402)
  f.invitations[0].document.owner_id = 'recipient'
  f.invitations[1].user_id = 'someone-else'
  await deliverSharedDocuments(f.client, 'recipient')
  assert.equal(f.notifications.size, 400)
  assert.equal(f.library.size, 400)
  assert.ok(f.library.has('doc-401'))
})

test('pending invitations deliver after the account is linked', async () => {
  const f = fixture()
  f.invitations[0].user_id = ''
  await deliverSharedDocuments(f.client, 'recipient')
  assert.equal(f.notifications.size, 0)
  f.invitations[0].user_id = 'recipient'
  await deliverSharedDocuments(f.client, 'recipient')
  assert.equal(f.notifications.size, 1)
})
