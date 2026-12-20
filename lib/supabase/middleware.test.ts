import assert from 'node:assert/strict'
import test from 'node:test'
import { NextRequest } from 'next/server'
import { updateSession } from './middleware'

test('without Supabase only public previews can skip the auth check', async (t) => {
  const original = process.env
  t.after(() => { process.env = original })
  process.env = { ...original }
  delete process.env.NEXT_PUBLIC_SUPABASE_URL
  delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  for (const path of ['/', '/create', '/learn']) {
    const response = await updateSession(new NextRequest('http://localhost' + path))
    assert.equal(response.headers.get('x-middleware-next'), '1', path)
  }
  for (const path of ['/documents', '/settings', '/chat', '/create/private']) {
    const response = await updateSession(new NextRequest('http://localhost' + path))
    assert.equal(response.status, 503, path)
    assert.equal(response.headers.get('cache-control'), 'no-store')
  }
})
