import assert from 'node:assert/strict'
import test from 'node:test'
import type { JSONContent } from '@tiptap/core'
import {
  applyStructuredCommands,
  hashStructuredText,
} from './commands'
import { DEFAULT_STRUCTURED_THEME } from './types'

const content: JSONContent = {
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      attrs: { id: 'a', textAlign: null },
      content: [{ type: 'text', text: 'Alpha' }],
    },
    {
      type: 'paragraph',
      attrs: { id: 'b', textAlign: null },
      content: [{ type: 'text', text: 'Beta' }],
    },
  ],
}

test('applies accepted commands and a theme change to an in-memory clone', async () => {
  const hash = await hashStructuredText('Alpha')
  const result = await applyStructuredCommands(
    content,
    DEFAULT_STRUCTURED_THEME,
    [
      { type: 'replace_text', nodeId: 'a', text: 'Updated' },
      {
        type: 'set_document_theme',
        theme: { accentColor: '#2563eb' },
      },
    ],
    [{ nodeId: 'a', expectedTextHash: hash }],
  )
  assert.deepEqual(result.appliedCommandIndexes, [0, 1])
  assert.equal(result.content.content?.[0].content?.[0].text, 'Updated')
  assert.equal(result.theme.accentColor, '#2563eb')
  assert.equal(content.content?.[0].content?.[0].text, 'Alpha')
})

test('conflicts a changed target while allowing an independent insert', async () => {
  const staleHash = await hashStructuredText('Earlier Alpha')
  const result = await applyStructuredCommands(
    content,
    DEFAULT_STRUCTURED_THEME,
    [
      { type: 'replace_text', nodeId: 'a', text: 'Should not land' },
      {
        type: 'insert_nodes',
        anchorNodeId: 'b',
        position: 'after',
        nodes: [
          {
            type: 'paragraph',
            attrs: { id: 'c', textAlign: null },
            content: [{ type: 'text', text: 'Gamma' }],
          },
        ],
      },
    ],
    [{ nodeId: 'a', expectedTextHash: staleHash }],
  )
  assert.deepEqual(result.appliedCommandIndexes, [1])
  assert.equal(result.conflicts[0].reason, 'changed_content')
  assert.equal(result.content.content?.[0].content?.[0].text, 'Alpha')
  assert.equal(result.content.content?.[2].attrs?.id, 'c')
})

test('missing and deleted targets conflict instead of guessing', async () => {
  const result = await applyStructuredCommands(
    content,
    DEFAULT_STRUCTURED_THEME,
    [
      { type: 'delete_nodes', nodeIds: ['missing'] },
      {
        type: 'set_node_attributes',
        nodeId: 'missing',
        attributes: { tone: 'warning' },
      },
    ],
    [{ nodeId: 'missing' }],
  )
  assert.equal(result.appliedCommandIndexes.length, 0)
  assert.equal(result.conflicts.length, 2)
  assert.ok(result.conflicts.every((conflict) => conflict.reason === 'missing_target'))
})
