import assert from 'node:assert/strict'
import * as Y from 'yjs'
import { createClient } from '@supabase/supabase-js'

const baseUrl = process.env.HTML_DOCS_TEST_BASE_URL || 'http://localhost:3100'
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!supabaseUrl || !serviceKey) {
  throw new Error(
    'NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.',
  )
}

const admin = createClient(supabaseUrl, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
})
const createdDocumentIds = []

async function responseJson(response) {
  const value = await response.json().catch(() => null)
  if (!response.ok) {
    throw new Error(`${response.status} ${JSON.stringify(value)}`)
  }
  return value
}

async function createDocument(html, title) {
  const response = await fetch(
    `${baseUrl}/api/v1/docs?title=${encodeURIComponent(title)}`,
    {
      method: 'POST',
      headers: { 'content-type': 'text/html' },
      body: html,
    },
  )
  const body = await responseJson(response)
  createdDocumentIds.push(body.id)
  return { ...body, etag: response.headers.get('etag') }
}

function documentRequest(document, path = '', init = {}) {
  return fetch(`${baseUrl}/api/v1/docs/${document.id}${path}`, {
    ...init,
    headers: {
      'x-doc-token': document.token,
      ...(init.headers || {}),
    },
  })
}

function yjsRequest(document, init = {}) {
  return fetch(`${baseUrl}/api/region-documents/${document.id}/state`, {
    ...init,
    headers: {
      'x-doc-token': document.token,
      ...(init.headers || {}),
    },
  })
}

function assertRevisionEtag(response, revision) {
  // Vercel may weaken an origin ETag while preserving its validator value.
  // Both `"15"` and `W/"15"` identify the same application revision here.
  assert.match(response.headers.get('etag') ?? '', new RegExp(`^(?:W/)?"${revision}"$`))
}

async function removeTestDocument(documentId) {
  // Comment and region deletion triggers can emit document_events. Delete
  // those children while the parent still exists, then clear emitted events.
  const orderedChildren = [
    'document_comments',
    'editable_regions',
    'region_yjs_updates',
    'region_yjs_documents',
    'document_events',
  ]
  for (const table of orderedChildren) {
    const { error } = await admin
      .from(table)
      .delete()
      .eq('document_id', documentId)
    if (error && !/does not exist/i.test(error.message)) throw error
  }
  // editable_regions deletion updates the document and may emit an event.
  await admin.from('document_events').delete().eq('document_id', documentId)
  const { error } = await admin.from('documents').delete().eq('id', documentId)
  if (error) throw error
}

async function verifyStaticDocument() {
  const source =
    '<!doctype html><html><head><title>Yjs P0 static</title></head>' +
    '<body><main>' +
    '<h1 data-hd-block-id="p0-title">Static review</h1>' +
    '<p data-hd-block-id="p0-plain">Plain baseline</p>' +
    '<p data-hd-block-id="p0-rich">Rich <strong>baseline</strong></p>' +
    '<script>window.__p0AgentScriptPreserved = true;</script>' +
    '</main></body></html>'
  const document = await createDocument(source, 'Yjs P0 static')
  assert.equal(document.region_sync_engine, 'yjs')
  assert.ok(document.revision > 1)
  assert.match(document.etag ?? '', new RegExp(`^(?:W/)?"${document.revision}"$`))

  let getResponse = await documentRequest(document)
  let current = await responseJson(getResponse)
  assert.equal(current.region_sync_engine, 'yjs')
  assert.match(current.html_content, /__p0AgentScriptPreserved/)

  const plain = current.regions.find(
    (region) => region.content === 'Plain baseline',
  )
  const rich = current.regions.find((region) =>
    /<strong>baseline<\/strong>/.test(region.content),
  )
  assert.ok(plain)
  assert.ok(rich)

  const comment = await responseJson(
    await documentRequest(document, '/comments', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        content: 'P0 review anchor',
        region_key: plain.region_key,
        selected_text: 'Plain',
      }),
    }),
  )
  assert.equal(comment.comment.region_key, plain.region_key)

  let state = await responseJson(await yjsRequest(document))
  assert.equal(state.enabled, true)
  assert.ok(state.managedRegionKeys.includes(plain.region_key))
  assert.ok(!state.managedRegionKeys.includes(rich.region_key))
  const oldGeneration = state.generation

  const ydoc = new Y.Doc()
  Y.applyUpdate(ydoc, Buffer.from(state.update, 'base64'))
  const beforeVector = Y.encodeStateVector(ydoc)
  const plainText = ydoc.getMap('regions').get(plain.region_key)
  assert.ok(plainText instanceof Y.Text)
  plainText.insert(plainText.length, ' + collaborative')
  const oldGenerationUpdate = Buffer.from(
    Y.encodeStateAsUpdate(ydoc, beforeVector),
  ).toString('base64')

  await responseJson(
    await yjsRequest(document, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        generation: oldGeneration,
        update: oldGenerationUpdate,
      }),
    }),
  )

  current = await responseJson(await documentRequest(document))
  assert.equal(
    current.regions.find(
      (region) => region.region_key === plain.region_key,
    ).content,
    'Plain baseline + collaborative',
  )

  // Two peers may race from the same server state. Both durable updates must
  // be accepted and merged instead of stranding one in an offline outbox.
  state = await responseJson(await yjsRequest(document))
  const peerA = new Y.Doc()
  const peerB = new Y.Doc()
  Y.applyUpdate(peerA, Buffer.from(state.update, 'base64'))
  Y.applyUpdate(peerB, Buffer.from(state.update, 'base64'))
  const peerAVector = Y.encodeStateVector(peerA)
  const peerBVector = Y.encodeStateVector(peerB)
  peerA.getMap('regions').get(plain.region_key).insert(
    peerA.getMap('regions').get(plain.region_key).length,
    ' + peer A',
  )
  peerB.getMap('regions').get(plain.region_key).insert(
    peerB.getMap('regions').get(plain.region_key).length,
    ' + peer B',
  )
  const peerAUpdate = Buffer.from(
    Y.encodeStateAsUpdate(peerA, peerAVector),
  ).toString('base64')
  const peerBUpdate = Buffer.from(
    Y.encodeStateAsUpdate(peerB, peerBVector),
  ).toString('base64')
  await Promise.all(
    [peerAUpdate, peerBUpdate].map(async (update) => {
      await responseJson(
        await yjsRequest(document, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            generation: state.generation,
            update,
          }),
        }),
      )
    }),
  )
  peerA.destroy()
  peerB.destroy()
  current = await responseJson(await documentRequest(document))
  const concurrentlyEdited = current.regions.find(
    (region) => region.region_key === plain.region_key,
  ).content
  assert.match(concurrentlyEdited, /\+ peer A/)
  assert.match(concurrentlyEdited, /\+ peer B/)

  await responseJson(
    await documentRequest(document, `/regions/${rich.region_key}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ content: 'Rich <em>edited safely</em>' }),
    }),
  )
  state = await responseJson(await yjsRequest(document))
  assert.ok(!state.managedRegionKeys.includes(rich.region_key))

  getResponse = await documentRequest(document)
  current = await responseJson(getResponse)
  const staleEtag = getResponse.headers.get('etag')
  await responseJson(
    await documentRequest(document, `/regions/${plain.region_key}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ content: 'Human review won' }),
    }),
  )

  const replacement =
    '<!doctype html><html><head><title>Yjs P0 replaced</title></head>' +
    '<body><main>' +
    '<h1 data-hd-block-id="p0-title">Static review v2</h1>' +
    '<p data-hd-block-id="p0-plain">Agent replacement</p>' +
    '<p data-hd-block-id="p0-rich">Rich <strong>replacement</strong></p>' +
    '</main></body></html>'
  const staleReplace = await documentRequest(document, '', {
    method: 'PUT',
    headers: { 'content-type': 'text/html', 'if-match': staleEtag },
    body: replacement,
  })
  assert.equal(staleReplace.status, 412)
  assert.equal((await staleReplace.json()).code, 'revision_conflict')

  getResponse = await documentRequest(document)
  current = await responseJson(getResponse)
  assert.equal(
    current.regions.find(
      (region) => region.region_key === plain.region_key,
    ).content,
    'Human review won',
  )

  const replaceResponse = await documentRequest(document, '', {
    method: 'PUT',
    headers: {
      'content-type': 'text/html',
      'if-match': getResponse.headers.get('etag'),
    },
    body: replacement,
  })
  const replaced = await responseJson(replaceResponse)
  assert.equal(replaced.region_sync_engine, 'yjs')
  assertRevisionEtag(replaceResponse, replaced.revision)

  const staleGenerationResponse = await yjsRequest(document, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      generation: oldGeneration,
      update: oldGenerationUpdate,
    }),
  })
  assert.equal(staleGenerationResponse.status, 409)
  assert.equal(
    (await staleGenerationResponse.json()).code,
    'stale_generation',
  )

  current = await responseJson(await documentRequest(document))
  assert.ok(
    current.regions.some(
      (region) => region.region_key === plain.region_key,
    ),
  )
  const comments = await responseJson(
    await documentRequest(document, '/comments'),
  )
  const anchored = comments.comments.find(
    (entry) => entry.id === comment.comment.id,
  )
  assert.equal(anchored.region_key, plain.region_key)

  const { data: sourceRow, error: sourceError } = await admin
    .from('documents')
    .select('source_artifact_html, source_html_sha256')
    .eq('id', document.id)
    .single()
  if (sourceError) throw sourceError
  assert.equal(sourceRow.source_artifact_html, replacement)
  assert.match(sourceRow.source_html_sha256, /^[0-9a-f]{64}$/)
}

async function verifySpaFallback() {
  const source =
    '<!doctype html><html><head><title>SPA P0 fallback</title></head>' +
    '<body><div id="app"></div><script>' +
    "document.getElementById('app').innerHTML=" +
    '\'<main><h1 data-hd-block-id="spa-title">Runtime heading</h1>' +
    '<p data-hd-block-id="spa-copy">Runtime editable copy</p></main>\';' +
    '</script></body></html>'
  const document = await createDocument(source, 'SPA P0 fallback')
  assert.equal(document.region_sync_engine, 'legacy')

  const current = await responseJson(await documentRequest(document))
  assert.ok(current.regions.length >= 2)
  const region = current.regions.find((candidate) =>
    candidate.content.includes('Runtime editable copy'),
  )
  assert.ok(region)

  await responseJson(
    await documentRequest(document, `/regions/${region.region_key}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ content: 'Runtime review edit' }),
    }),
  )
  const comment = await responseJson(
    await documentRequest(document, '/comments', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        content: 'Runtime comment',
        region_key: region.region_key,
      }),
    }),
  )
  const after = await responseJson(await documentRequest(document))
  assert.equal(
    after.regions.find(
      (candidate) => candidate.region_key === region.region_key,
    ).content,
    'Runtime review edit',
  )
  assert.equal(comment.comment.region_key, region.region_key)
}

try {
  await verifyStaticDocument()
  await verifySpaFallback()
  console.log(
    JSON.stringify(
      {
        static_yjs_engine: true,
        comment_anchor_preserved: true,
        plain_text_crdt_projection: true,
        concurrent_crdt_updates_merged: true,
        rich_html_legacy_fallback: true,
        stale_replace_rejected: true,
        stale_generation_rejected: true,
        source_artifact_preserved: true,
        spa_legacy_edit_and_comment: true,
      },
      null,
      2,
    ),
  )
} finally {
  for (const documentId of createdDocumentIds.reverse()) {
    await removeTestDocument(documentId).catch((error) => {
      console.error(`cleanup failed for ${documentId}:`, error.message)
    })
  }
}
