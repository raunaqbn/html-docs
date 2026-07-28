import assert from 'node:assert/strict'
import test from 'node:test'

import { validateRegionSplit } from './region-split-safety'

test('allows splitting at the start of a non-empty bullet', () => {
  assert.deepEqual(
    validateRegionSplit('A place where I feel valued, respected.', {
      headHtml: '',
      tailHtml: 'A place where I feel valued, respected.',
    }),
    { ok: true },
  )
})

test('allows splitting between inline-formatted content', () => {
  assert.deepEqual(
    validateRegionSplit('Hello <strong>valued</strong> teammate', {
      headHtml: 'Hello ',
      tailHtml: '<strong>valued</strong> teammate',
    }),
    { ok: true },
  )
})

test('rejects an empty extraction from a short non-empty block', () => {
  assert.deepEqual(validateRegionSplit('Hello', {
    headHtml: '',
    tailHtml: '',
  }), {
    ok: false,
    reason: 'empty-extraction',
    originalLength: 5,
    splitLength: 0,
  })
})

test('rejects a split that would lose most of the original text', () => {
  assert.deepEqual(
    validateRegionSplit('This content must not disappear', {
      headHtml: 'This',
      tailHtml: '',
    }),
    {
      ok: false,
      reason: 'would-lose-text',
      originalLength: 31,
      splitLength: 4,
    },
  )
})
