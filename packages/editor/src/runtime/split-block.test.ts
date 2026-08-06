import assert from 'node:assert/strict'
import test from 'node:test'

import { resolveSplitBlockTags } from './split-block'

test('keeps moved heading text as a heading when split at offset zero', () => {
  assert.deepEqual(resolveSplitBlockTags('h2', '', 'Hash Maps'), {
    headTag: 'p',
    tailTag: 'h2',
  })
})

test('treats empty inline wrappers as an offset-zero heading split', () => {
  assert.deepEqual(
    resolveSplitBlockTags('H3', '<span></span><br>', '<strong>Title</strong>'),
    { headTag: 'p', tailTag: 'h3' },
  )
})

test('continues a heading as a paragraph after visible heading content', () => {
  assert.deepEqual(resolveSplitBlockTags('h2', 'Hash', ' Maps'), {
    headTag: 'h2',
    tailTag: 'p',
  })
  assert.deepEqual(resolveSplitBlockTags('h2', 'Hash Maps', ''), {
    headTag: 'h2',
    tailTag: 'p',
  })
})
