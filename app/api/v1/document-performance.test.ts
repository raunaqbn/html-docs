import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test, { mock } from 'node:test'
import { NextRequest, NextResponse } from 'next/server'
import { timedRead } from './_read'
import { publicResponse } from '@/lib/public-response'
import { regionBatches } from '@/lib/region-rows'
import { mapBounded } from '@/lib/db-pages'

// Use the empty React Server marker in this isolated node:test process.
const require = createRequire(import.meta.url)
const marker = require.resolve('server-only')
require(marker.replace(/index\.js$/, 'empty.js'))
require.cache[marker] = require.cache[marker.replace(/index\.js$/, 'empty.js')]
const cache = require('next/cache')
mock.method(cache, 'revalidateTag', () => {})
mock.method(cache, 'revalidatePath', () => {})
const docs: typeof import('./docs/[id]/route') = require('./docs/[id]/route')
const collection: typeof import('./docs/route') = require('./docs/route')
const comments: typeof import('./docs/[id]/comments/route') = require('./docs/[id]/comments/route')
const sync: typeof import('./sites/[id]/sync/route') = require('./sites/[id]/sync/route')
const ops: typeof import('@/lib/document-api-ops') = require('@/lib/document-api-ops')
const { createAdminClient }: typeof import('@/lib/supabase/admin') = require('@/lib/supabase/admin')
process.env.SUPABASE_URL = 'https://fixture.invalid'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'fixture'
process.env.REGION_YJS_CREATION_ENABLED = 'true'

const params = Promise.resolve({ id: 'doc' })
const headers = { authorization: 'Bearer hdk_fixture', 'content-type': 'application/json' }
const url = 'https://example.invalid/api/v1/docs/doc'
const doc = {
  id: 'doc', owner_id: 'owner', title: 'Test', visibility: 'private',
  editor_engine: 'regions', content_revision: 7, region_sync_engine: 'legacy',
  html_content: '<p data-editable-region="region-a">{{region-a}}</p>',
}
type Call = { table: string; method: string; query: URLSearchParams; body: Record<string, unknown> }
function fixture(handler: (call: Call) => unknown) {
  const calls: Call[] = []
  globalThis.fetch = async (input, init) => {
    const endpoint = new URL(String(input))
    assert.equal(endpoint.host, 'fixture.invalid')
    const call = {
      table: endpoint.pathname.split('/').at(-1)!,
      method: init?.method ?? 'GET',
      query: endpoint.searchParams,
      body: JSON.parse(String(init?.body || '{}')),
    }
    calls.push(call)
    if (call.table === 'agent_api_keys') {
      return Response.json([{ id: 'key', user_id: 'owner', agent_name: 'Fixture' }])
    }
    const result = handler(call)
    return result instanceof Response ? result : Response.json(result)
  }
  return calls
}

test('owner GET reads one narrow shell and every region page, with private timing headers', async () => {
  const calls = fixture(({ table, query }) => {
    if (table === 'documents') return [doc]
    const offset = Number(query.get('offset'))
    return Array.from({ length: offset ? 1 : 1000 }, (_, i) => ({
      region_key: 'region-' + (offset + i), content: 'Text',
    }))
  })
  const res = await docs.GET(new NextRequest(url, { headers }), { params })
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('etag'), '"7"')
  assert.equal(res.headers.get('cache-control'), 'private, no-store')
  assert.match(res.headers.get('server-timing')!, /auth_doc.*regions.*total/)
  assert.deepEqual(calls.map(c => c.table), ['agent_api_keys', 'documents', 'editable_regions', 'editable_regions'])
  assert.doesNotMatch(calls[1].query.get('select')!, /\*|source_artifact_html/)
  assert.equal((await res.json()).regions.length, 1001)
})

test('private documents remain gated before region fetch or conditional response', async () => {
  const calls = fixture(() => [doc])
  const res = await docs.GET(new NextRequest(url, {
    headers: { 'x-doc-token': 'wrong', 'if-none-match': '"7"' },
  }), { params })
  assert.equal(res.status, 403)
  assert.equal(calls.length, 1)
})

test('read deadline cancels I/O and returns retryable 504', async () => {
  let aborted = false
  const res = await timedRead(new NextRequest(url), signal => new Promise(resolve => {
    signal.addEventListener('abort', () => {
      aborted = true
      setImmediate(() => resolve(new NextResponse()))
    })
  }), 5)
  assert.equal(aborted, true)
  assert.equal(res.status, 504)
  assert.equal(res.headers.get('retry-after'), '2')
})

test('shell-only create, PUT and empty replacements stop before any mutation', async () => {
  const calls = fixture(({ table }) => table === 'documents' ? [doc] : [{ region_key: 'region-a' }])
  const request = (html: string, method = 'PUT') =>
    new NextRequest(url, { headers, method, body: JSON.stringify({ html }) })
  for (const html of [doc.html_content, doc.html_content + '<p>Mixed</p>', '<p></p>', '<img src="x">']) {
    const res = await docs.PUT(request(html), { params })
    assert.equal(res.status, 422)
  }
  assert.equal((await collection.POST(request(doc.html_content, 'POST'))).status, 422)
  assert.ok(calls.every(c => c.method === 'GET'))
})

test('atomic replacement preserves content and seeds Yjs only at the returned revision', async () => {
  const calls = fixture(({ table }) => table === 'replace_region_document' ? 9 : 'generation')
  const result = await ops.replaceDocumentContent(createAdminClient(), 'doc',
    '<p data-editable-region="region-a">Edited</p>', 'Updated', { expectedRevision: 7 })
  assert.deepEqual(calls.map(c => c.table), ['replace_region_document', 'initialize_region_yjs_document'])
  assert.deepEqual(calls[0].body.p_regions, { 'region-a': 'Edited' })
  assert.equal(calls[1].body.p_expected_revision, 9)
  assert.equal(result.revision, 9)
  assert.equal(result.regionSyncEngine, 'yjs')
})

test('missing RPC never falls back to deleting rows', async () => {
  const calls = fixture(({ table }) => table === 'documents' ? [doc] :
    Response.json({ code: 'PGRST202', message: 'missing migration' }, { status: 404 }))
  await assert.rejects(ops.replaceDocumentContent(createAdminClient(), 'doc', '<p>New</p>'))
  assert.deepEqual(calls.map(c => c.table), ['documents', 'replace_region_document'])
})

test('comments retain replies across the 1,000 row boundary and batch profile reads', async () => {
  const calls = fixture(({ table, query }) => {
    if (table === 'documents') return [doc]
    if (table === 'users') return []
    if (Number(query.get('offset'))) return [{ id: 'reply', parent_id: '0', content: 'Reply' }]
    return Array.from({ length: 1000 }, (_, i) => ({ id: String(i), user_id: 'user' + i % 101 }))
  })
  const res = await comments.GET(new NextRequest(url, { headers }), { params })
  const body = await res.json()
  assert.equal(body.comments[0].replies[0].id, 'reply')
  assert.equal(calls.filter(c => c.table === 'users').length, 2)
})

test('sync sees unchanged pages beyond 1,000 and skips pruning after a failed page', async () => {
  const calls = fixture(({ table, query }) => {
    if (table === 'sites') return [{ id: 'site', owner_id: 'owner', slug: 'site' }]
    if (Number(query.get('offset'))) {
      return [{ id: 'last', page_slug: 'last', sync_source_path: 'last.md', sync_hash: 'hash' }]
    }
    return Array.from({ length: 1000 }, (_, i) => ({ id: String(i), sync_source_path: i + '.md' }))
  })
  const body = JSON.stringify({ prune: true, pages: [{ path: 'last.md', hash: 'hash' }, { path: 'missing.md' }] })
  const res = await sync.POST(new NextRequest(url, { method: 'POST', headers, body }), { params })
  assert.deepEqual((await res.json()).counts, { skipped: 1, error: 1 })
  assert.ok(calls.every(c => c.method === 'GET'))
})

test('public validators follow final rendered content, including nav changes', async () => {
  const first = publicResponse(new Request(url), 'one', {})
  const conditional = new Request(url, { headers: { 'if-none-match': '"old", ' + first.headers.get('etag') } })
  const same = publicResponse(conditional, 'one', {})
  assert.equal(same.status, 304)
  assert.equal(await same.text(), '')
  assert.equal(publicResponse(conditional, 'two', {}).status, 200)
  assert.match(first.headers.get('cache-control')!, /must-revalidate/)
})

test('byte-aware region batches respect encoded JSON and preserve order', () => {
  const rows = Array.from({ length: 501 }, (_, i) => ({
    document_id: 'doc', region_key: String(i), content: '😄"'.repeat(500),
  }))
  const batches = [...regionBatches(rows)]
  assert.deepEqual(batches.flat(), rows)
  assert.ok(batches.every(batch => Buffer.byteLength(JSON.stringify(batch)) < 950000))
})

test('bounded workers maintain order and cap active tasks', async () => {
  let active = 0
  let peak = 0
  const result = await mapBounded([4, 3, 2, 1], 2, async value => {
    peak = Math.max(peak, ++active)
    await new Promise(resolve => setTimeout(resolve, value))
    active--
    return value
  })
  assert.deepEqual(result, [4, 3, 2, 1])
  assert.equal(peak, 2)
})

test('fresh site sync, hash skip and replacement reach the public page with scripts intact', async () => {
  const site: typeof import('../../site/[...slug]/route') = require('../../site/[...slug]/route')
  let page: Record<string, unknown> | undefined
  let rows: { region_key: string; content: string }[] = []
  const snapshots: unknown[] = []
  const calls = fixture(({ table, method, body, query }) => {
    if (table === 'sites') {
      const data = { id: 'site', slug: 'guide', owner_id: 'owner', name: 'Guide',
        folder_id: 'root', published_at: '2026-01-01', access: 'public', theme: { chrome: 'none' } }
      return query.has('slug') || query.has('id') ? [data] : []
    }
    if (table === 'documents') {
      if (method === 'POST') {
        page = { ...body, id: 'doc', content_revision: 1, editor_engine: 'regions' }
        return page
      }
      if (method === 'PATCH') {
        Object.assign(page!, body)
        return { id: 'doc' }
      }
      if (!page) return []
      return query.get('select')?.startsWith('title,editor_engine') ? page : [page]
    }
    if (table === 'editable_regions') {
      if (method === 'POST') {
        rows = body as unknown as typeof rows
        page!.content_revision = 2
        return null
      }
      return rows
    }
    if (table === 'document_versions') {
      if (method === 'POST') {
        snapshots.push(body.snapshot)
        return { id: 'v1' }
      }
      return []
    }
    if (table === 'initialize_region_yjs_document') return 'generation'
    if (table === 'replace_region_document') {
      page!.content_revision = 5
      page!.html_content = body.p_new_html
      rows = Object.entries(body.p_regions as Record<string, string>)
        .map(([region_key, content]) => ({ region_key, content }))
      return 5
    }
    throw new Error('Unexpected table ' + table)
  })
  async function send(hash: string) {
    const html = '<script>window.setTitle = function () { document.title = "A small interactive page with a long script" }</script>' +
      '<p data-hd-block-id="intro">' + hash + '</p>'
    const body = JSON.stringify({ pages: [{ path: 'intro.html', hash, html }] })
    const response = await sync.POST(new NextRequest(url, { method: 'POST', headers, body }), { params })
    return (await response.json()).counts
  }
  const render = (etag = '') => site.GET(
    new Request('https://example.invalid/site/guide/intro', { headers: { 'if-none-match': etag } }),
    { params: Promise.resolve({ slug: ['guide', 'intro'] }) },
  )
  assert.deepEqual(await send('First'), { created: 1 })
  const first = await render()
  assert.equal(first.status, 200)
  const original = await first.text()
  assert.match(original, /window.setTitle/)
  assert.match(original, />First<\/p>/)
  const etag = first.headers.get('etag')!
  const beforeSkip = calls.length
  assert.deepEqual(await send('First'), { skipped: 1 })
  assert.ok(calls.slice(beforeSkip).every(call => call.method === 'GET'))
  assert.equal((await render(etag)).status, 304)
  assert.deepEqual(await send('Second'), { updated: 1 })
  assert.equal(snapshots.length, 1)
  assert.match(JSON.stringify(snapshots), /First/)
  const second = await render(etag)
  assert.equal(second.status, 200)
  assert.notEqual(second.headers.get('etag'), etag)
  assert.match(await second.text(), />Second<\/p>/)
})

test('owner grant skips collaborator and folder reads but still enforces workspace SSO', async () => {
  const { resolveDocumentRealtimeAccess } = await import('@/lib/access/document-access')
  const calls = fixture(({ table }) => {
    if (table === 'documents') return [{ ...doc, workspace_id: 'workspace', folder_id: 'folder' }]
    if (table === 'workspaces') return [{
      owner_id: 'workspace-owner', require_sso: true, sso_status: 'active', sso_provider_id: 'sso',
    }]
    return [{ role: 'member' }]
  })
  const blocked = await resolveDocumentRealtimeAccess(createAdminClient(), 'doc', { userId: 'owner' })
  assert.equal(blocked.canEdit, false)
  assert.equal(blocked.canView, false)
  assert.deepEqual(calls.map(c => c.table), ['documents', 'workspaces'])
  calls.length = 0
  const allowed = await resolveDocumentRealtimeAccess(createAdminClient(), 'doc', {
    userId: 'owner', ssoProviderId: 'sso',
  })
  assert.equal(allowed.canEdit, true)
  assert.deepEqual(calls.map(c => c.table), ['documents', 'workspaces', 'workspace_members'])
})

test('failed second region page cannot produce a partial document', async () => {
  fixture(({ table, query }) => {
    if (table === 'documents') return [doc]
    if (Number(query.get('offset'))) return Response.json({ message: 'read failed' }, { status: 400 })
    return Array.from({ length: 1000 }, (_, i) => ({ region_key: String(i), content: 'ok' }))
  })
  const res = await docs.GET(new NextRequest(url, { headers }), { params })
  assert.equal(res.status, 500)
  assert.equal((await res.json()).regions, undefined)
})

test('stale PUT fails before preparation or snapshot writes', async () => {
  const calls = fixture(() => [doc])
  const res = await docs.PUT(new NextRequest(url, {
    method: 'PUT', headers: { ...headers, 'if-match': '"6"' }, body: '{"html":"<p>New</p>"}',
  }), { params })
  assert.equal(res.status, 412)
  assert.equal(res.headers.get('etag'), '"7"')
  assert.ok(calls.every(c => c.method === 'GET'))
})
