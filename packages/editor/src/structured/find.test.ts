import assert from 'node:assert/strict'
import test from 'node:test'
import { structuredSchema } from './schema'
import { findStructuredTextMatches } from './find'

test('finds case-insensitive matches at ProseMirror selection positions', () => {
  const document = structuredSchema.nodeFromJSON({
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        attrs: { id: 'one', textAlign: null, indent: 0 },
        content: [{ type: 'text', text: 'Alpha beta alpha' }],
      },
      {
        type: 'paragraph',
        attrs: { id: 'two', textAlign: null, indent: 0 },
        content: [{ type: 'text', text: 'ALPHA' }],
      },
    ],
  })

  assert.deepEqual(findStructuredTextMatches(document, 'alpha'), [
    { from: 1, to: 6 },
    { from: 12, to: 17 },
    { from: 19, to: 24 },
  ])
  assert.deepEqual(findStructuredTextMatches(document, '  '), [])
})
