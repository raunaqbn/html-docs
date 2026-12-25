import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'
import { recordCreation, recordReviewView } from './review-events'

test('second-document metric runs after the response and contains only fixed labels', async t => {
  const pending: (() => Promise<void>)[] = []
  const server = createRequire(import.meta.url)('next/server')
  t.mock.method(server, 'after', (callback: () => Promise<void>) => pending.push(callback))
  const info = t.mock.method(console, 'info', () => {})
  const query = {
    from() { return query },
    select() { return query },
    eq() { return query },
    order() { return query },
    range() { return query },
    abortSignal() { return { data: [{ id: 'second' }], error: null } },
  }
  const admin = query as unknown as Parameters<typeof recordCreation>[0]
  recordCreation(admin, null, 'anonymous')
  recordCreation(admin, 'private-owner', 'second')
  recordCreation(admin, 'private-owner', 'third')
  assert.equal(pending.length, 2)
  assert.equal(info.mock.calls.length, 3)
  for (const callback of pending) await callback()
  assert.deepEqual(info.mock.calls.map(call => call.arguments), [
    ...Array(3).fill(['{"metric":"review","event":"document_created"}']),
    ['{"metric":"review","event":"second_document"}'],
  ])
})

test('comments and speculative loads do not count as additional views', t => {
  const info = t.mock.method(console, 'info', () => {})
  recordReviewView(new Headers({ 'next-action': 'comment' }))
  recordReviewView(new Headers({ 'next-router-prefetch': '1' }))
  recordReviewView(new Headers({ purpose: 'prefetch' }))
  recordReviewView(new Headers())
  assert.deepEqual(info.mock.calls.map(call => call.arguments), [
    ['{"metric":"review","event":"document_viewed"}'],
  ])
})
