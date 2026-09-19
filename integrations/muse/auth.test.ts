import assert from 'node:assert/strict'
import test from 'node:test'
import { NextRequest } from 'next/server'
import { resolveBearerPrincipal } from '../../app/api/v1/_auth'

function fakeAdmin(revoked = false) {
  let writes = 0
  const query = {
    select() { return this },
    eq() { return this },
    maybeSingle: async () => ({ data: { id: 'key-1', user_id: 'owner-1', agent_name: 'Muse', revoked_at: revoked ? '2026-01-01' : null } }),
    update: (payload: { last_used_at: string }) => {
      assert.ok(Number.isFinite(Date.parse(payload.last_used_at)))
      return {
        eq(column: string, id: string) {
          assert.equal(column, 'id')
          assert.equal(id, 'key-1')
          // Like Supabase, constructing a query alone doesn't execute it.
          return { then(resolve: (value: { error: null }) => void) { writes++; resolve({ error: null }) } }
        },
      }
    },
  }
  return {
    client: { from(table: string) { assert.equal(table, 'agent_api_keys'); return query } } as unknown as Parameters<typeof resolveBearerPrincipal>[0],
    writes: () => writes,
  }
}

test('authenticated Muse activity actually executes its usage update', async () => {
  const admin = fakeAdmin()
  const result = await resolveBearerPrincipal(admin.client, new NextRequest('https://www.html-docs.com/api/v1/docs'), 'hdk_example')
  assert.equal(result.ok, true)
  assert.equal(admin.writes(), 1)
})

test('revoked Muse credentials never record successful activity', async () => {
  const admin = fakeAdmin(true)
  const result = await resolveBearerPrincipal(admin.client, new NextRequest('https://www.html-docs.com/api/v1/docs'), 'hdk_example')
  assert.equal(result.ok, false)
  assert.equal(admin.writes(), 0)
})
