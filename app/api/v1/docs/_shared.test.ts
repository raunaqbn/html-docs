import assert from 'node:assert/strict'
import test from 'node:test'
import { NextRequest } from 'next/server'
import { parseDocPayload } from './_shared'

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
