import test, { mock } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import type { User } from '@supabase/supabase-js'
import { getDocumentShareSettingsAdmin, updateDocumentSharingAdmin } from './document-sharing-ops'

const require = createRequire(import.meta.url)
const cache = require('next/cache')
const invalidated: string[] = []
mock.method(cache, 'revalidateTag', (tag: string, profile: unknown) => {
  assert.deepEqual(profile, { expire: 0 })
  invalidated.push(tag)
})
mock.method(cache, 'revalidatePath', () => {})

const user = { id: 'owner', email: 'owner@example.com', app_metadata: {} } as User
function fixture(options: { workspace?: Record<string, unknown>; role?: string; owner?: string } = {}) {
  const document = {
    id: 'doc', title: 'Test', owner_id: options.owner ?? 'owner', workspace_id: options.workspace ? 'workspace' : null,
    visibility: 'private', share_token: null, share_code: null, share_can_edit: false,
  }
  const writes: Record<string, unknown>[] = []
  const admin = {
    from(table: string) {
      const query = {
        select() { return query }, eq() { return query }, or() { return query },
        neq() { return query }, is() { return query }, not() { return query },
        update(value: Record<string, unknown>) { writes.push(value); Object.assign(document, value); return query },
        insert() { return Promise.resolve({ error: null }) },
        maybeSingle() { return Promise.resolve({ data: table === 'documents' ? { ...document } : table === 'workspaces' ? options.workspace : null }) },
        then(resolve: (value: unknown) => unknown) {
          return Promise.resolve({ data: table === 'workspace_members' && options.role ? [{ role: options.role }] : [], error: null }).then(resolve)
        },
      }
      return query
    },
  } as unknown as Parameters<typeof updateDocumentSharingAdmin>[0]
  return { admin, writes, document }
}

test('owner can enable sharing, keep stable links, and revoke link editing', async () => {
  const { admin, writes } = fixture()
  const first = await updateDocumentSharingAdmin(admin, user, 'doc', { visibility: 'unlisted', shareCanEdit: true })
  assert.ok(first.shareCode)
  assert.ok(first.shareToken)
  assert.equal(first.shareCanEdit, true)
  const again = await updateDocumentSharingAdmin(admin, user, 'doc', { visibility: 'unlisted', shareCanEdit: true })
  assert.equal(again.shareCode, first.shareCode)
  assert.equal(again.shareToken, first.shareToken)
  const publicSettings = await updateDocumentSharingAdmin(admin, user, 'doc', { visibility: 'public' })
  assert.equal(publicSettings.shareToken, null)
  assert.equal(publicSettings.shareCanEdit, false)
  const privateSettings = await updateDocumentSharingAdmin(admin, user, 'doc', { visibility: 'private', shareCanEdit: true })
  assert.equal(privateSettings.shareCanEdit, false)
  assert.equal(privateSettings.shareToken, null)
  assert.equal(privateSettings.shareCode, first.shareCode)
  assert.equal(writes.length, 4)
  assert.ok(invalidated.includes('doc:doc'))
  assert.ok(invalidated.includes(`share-code:${first.shareCode}`))
})

test('non-manager cannot read sharing secrets or change sharing', async () => {
  const { admin, writes } = fixture({ owner: 'someone-else' })
  await assert.rejects(getDocumentShareSettingsAdmin(admin, user, 'doc'), /permission/)
  await assert.rejects(updateDocumentSharingAdmin(admin, user, 'doc', { visibility: 'public' }), /permission/)
  assert.equal(writes.length, 0)
})

test('workspace policy blocks public links and link editing before any write', async () => {
  for (const policy of [
    { public_link_policy: 'blocked', external_sharing_policy: 'allowed', link_editing_allowed: true },
    { public_link_policy: 'allowed', external_sharing_policy: 'blocked', link_editing_allowed: true },
    { public_link_policy: 'admins_only', external_sharing_policy: 'allowed', link_editing_allowed: true },
    { public_link_policy: 'allowed', external_sharing_policy: 'allowed', link_editing_allowed: false },
  ]) {
    const { admin, writes } = fixture({ workspace: { id: 'workspace', ...policy } })
    await assert.rejects(updateDocumentSharingAdmin(admin, user, 'doc', { visibility: 'unlisted', shareCanEdit: true }), /blocked by your workspace policy/)
    assert.equal(writes.length, 0)
  }
})

test('workspace admin can manage another owner document under admins-only policy', async () => {
  const { admin } = fixture({ owner: 'other', role: 'admin', workspace: {
    id: 'workspace', public_link_policy: 'admins_only', external_sharing_policy: 'allowed', link_editing_allowed: true,
  } })
  const settings = await updateDocumentSharingAdmin(admin, user, 'doc', { visibility: 'public' })
  assert.equal(settings.visibility, 'public')
  assert.equal(settings.isOwner, false)
})

test('disabling sharing remains allowed when workspace blocks links', async () => {
  const { admin } = fixture({ workspace: {
    id: 'workspace', public_link_policy: 'blocked', external_sharing_policy: 'blocked', link_editing_allowed: false,
  } })
  const settings = await updateDocumentSharingAdmin(admin, user, 'doc', { visibility: 'private' })
  assert.equal(settings.shareCanEdit, false)
})
