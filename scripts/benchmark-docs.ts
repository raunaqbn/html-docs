// node --conditions react-server --import tsx scripts/benchmark-docs.ts
// Run real route + Supabase client, with deterministic synthetic PostgREST I/O.
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import { NextRequest } from 'next/server'
import { GET } from '../app/api/v1/docs/[id]/route'
import { parseHtml } from '../lib/html-parser'

process.env.SUPABASE_URL = 'https://fixture.invalid'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'fixture'
const latency = 20
const id = 'fixture-doc'
const raw = Array.from({ length: 2501 }, (_, i) =>
  `<p data-hd-block-id="p${i}">${'Sample text '.repeat(12)}</p>`,
).join('')
const { shellHtml, regions } = parseHtml(raw, { allowInlineScripts: true })
const rows = Object.entries(regions).map(([region_key, content]) => ({ region_key, content }))
const doc = {
  id, title: 'Fixture', owner_id: 'owner', visibility: 'private', editor_engine: 'regions',
  content_revision: 42, html_content: shellHtml, source_artifact_html: raw,
  source_format: 'html', source_markdown: null, region_sync_engine: 'legacy',
  updated_at: '2026-01-01', share_can_edit: false,
}
let calls = 0
let bytes = 0
globalThis.fetch = async (input) => {
  const url = new URL(String(input))
  assert.equal(url.hostname, 'fixture.invalid')
  const offset = Number(url.searchParams.get('offset'))
  const select = url.searchParams.get('select')
  const table = url.pathname.split('/').pop()
  const data = table === 'agent_api_keys'
    ? [{ id: 'key', user_id: 'owner', agent_name: 'Fixture', revoked_at: null }]
    : table === 'documents'
      ? [select === '*' ? doc : Object.fromEntries(Object.entries(doc)
          .filter(([key]) => select?.split(',').includes(key)))]
      : rows.slice(offset, offset + Number(url.searchParams.get('limit')))
  const body = JSON.stringify(data)
  calls++
  bytes += Buffer.byteLength(body)
  await sleep(latency)
  return new Response(body, { headers: { 'content-type': 'application/json' } })
}

async function run() {
  const times = []
  for (let i = 0; i < 10; i++) {
    calls = bytes = 0
    const req = new NextRequest(`https://fixture.invalid/api/v1/docs/${id}`, {
      headers: { authorization: 'Bearer hdk_fixture' },
    })
    const start = performance.now()
    const response = await GET(req, { params: Promise.resolve({ id }) })
    const result = await response.json()
    assert.equal(response.status, 200)
    assert.equal(result.regions.length, rows.length)
    assert.equal(result.html_content, shellHtml)
    assert.equal(result.revision, 42)
    if (i) times.push(performance.now() - start)
  }
  console.log({ regions: rows.length, latency, calls, bytes, medianMs: times.sort((a, b) => a - b)[4].toFixed(1) })
}
void run()
