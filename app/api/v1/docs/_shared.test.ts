import assert from 'node:assert/strict'
import test from 'node:test'
import { NextRequest } from 'next/server'
import { buildDocUrl, parseDocPayload } from './_shared'

test('Markdown API payload keeps its portable source alongside the HTML projection', async () => {
  const source = '---\ntitle: Notes\n---\n\n# Notes\n\n- one\n- two\n'
  const request = new NextRequest('http://localhost/api/v1/docs', {
    method: 'POST',
    headers: { 'Content-Type': 'text/markdown' },
    body: source,
  })

  const payload = await parseDocPayload(request)
  assert.equal(payload.ok, true)
  if (!payload.ok) return
  assert.equal(payload.sourceFormat, 'markdown')
  assert.equal(payload.sourceMarkdown, source)
  assert.equal(payload.title, 'Notes')
  assert.match(payload.html, /<h1>Notes<\/h1>/)
})

test('HTML API payload remains an HTML source document', async () => {
  const request = new NextRequest('http://localhost/api/v1/docs', {
    method: 'POST',
    headers: { 'Content-Type': 'text/html' },
    body: '<!doctype html><title>Page</title><p>Hello</p>',
  })

  const payload = await parseDocPayload(request)
  assert.equal(payload.ok, true)
  if (!payload.ok) return
  assert.equal(payload.sourceFormat, 'html')
  assert.equal(payload.sourceMarkdown, null)
})

test('owned document handoffs open the stable editor even with a share code', () => {
  const req = new NextRequest('https://www.html-docs.com/api/v1/docs')
  const url = new URL(buildDocUrl(req, 'doc-123', 'real-code', 'secret', 'owner'))
  assert.equal(url.pathname, '/documents/doc-123')
  assert.equal(url.search, '')
})

test('anonymous document links preserve access without opening presentation mode', () => {
  const req = new NextRequest('https://www.html-docs.com/api/v1/docs')
  const short = new URL(buildDocUrl(req, 'doc-123', 'real-code', 'secret'))
  assert.equal(short.pathname, '/s/real-code')
  assert.equal(short.search, '')
  const long = new URL(buildDocUrl(req, 'doc-123', null, 'a+b&c'))
  assert.equal(long.pathname, '/d/doc-123')
  assert.equal(long.searchParams.get('token'), 'a+b&c')
  assert.equal(long.searchParams.has('present'), false)
  assert.equal(new URL(buildDocUrl(req, 'doc-123', null, null)).search, '')
})
