import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canShowReviewFooter } from './review-footer'

const doc = { visibility: 'public', workspace_id: null, owner_id: 'owner' } as const

test('private, editing, and workspace contexts never even check billing', async () => {
  let calls = 0
  const check = async () => { calls++; return true }
  assert.equal(await canShowReviewFooter({ ...doc, visibility: 'private' }, false, check), false)
  assert.equal(await canShowReviewFooter(doc, true, check), false)
  for (const workspace_id of ['org', undefined]) {
    assert.equal(await canShowReviewFooter({ ...doc, workspace_id }, false, check), false)
  }
  assert.equal(calls, 0)
})

test('subscription and billing failures suppress the footer', async () => {
  assert.equal(await canShowReviewFooter(doc, false, async () => false), false)
  assert.equal(await canShowReviewFooter(doc, false, async () => { throw Error('timeout') }), false)
})

test('free personal review links and guest documents can show the footer', async () => {
  for (const visibility of ['public', 'unlisted'] as const) {
    assert.equal(await canShowReviewFooter({ ...doc, visibility }, false, async id => id === 'owner'), true)
    assert.equal(await canShowReviewFooter({ ...doc, visibility, owner_id: null }, false, async () => false), true)
  }
})
