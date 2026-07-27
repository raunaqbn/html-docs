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

test('set_marks changes only the requested range and preserves existing marks', async () => {
  const markedContent: JSONContent = {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        attrs: { id: 'a' },
        content: [
          {
            type: 'text',
            text: 'Alpha Bravo Charlie',
            marks: [{ type: 'italic' }],
          },
        ],
      },
    ],
  }
  const result = await applyStructuredCommands(
    markedContent,
    DEFAULT_STRUCTURED_THEME,
    [
      {
        type: 'set_marks',
        nodeId: 'a',
        from: 6,
        to: 11,
        add: [{ type: 'bold' }],
      },
    ],
  )

  assert.deepEqual(result.content.content?.[0].content, [
    {
      type: 'text',
      text: 'Alpha ',
      marks: [{ type: 'italic' }],
    },
    {
      type: 'text',
      text: 'Bravo',
      marks: [{ type: 'italic' }, { type: 'bold' }],
    },
    {
      type: 'text',
      text: ' Charlie',
      marks: [{ type: 'italic' }],
    },
  ])
})

test('set_marks supports the complete safe inline formatting vocabulary', async () => {
  const result = await applyStructuredCommands(
    {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          attrs: { id: 'a' },
          content: [{ type: 'text', text: 'Format this phrase' }],
        },
      ],
    },
    DEFAULT_STRUCTURED_THEME,
    [
      {
        type: 'set_marks',
        nodeId: 'a',
        from: 0,
        to: 6,
        add: [
          { type: 'bold' },
          { type: 'italic' },
          { type: 'underline' },
          { type: 'strike' },
          { type: 'code' },
          {
            type: 'link',
            attrs: { href: 'https://example.com', target: '_blank' },
          },
          { type: 'highlight', attrs: { color: '#fef08a' } },
          {
            type: 'textStyle',
            attrs: {
              color: '#1d4ed8',
              backgroundColor: 'rgb(254, 240, 138)',
              fontFamily: 'Inter',
              fontSize: '18px',
              lineHeight: '1.5',
            },
          },
        ],
      },
    ],
  )

  assert.deepEqual(result.conflicts, [])
  assert.deepEqual(
    result.content.content?.[0].content?.[0].marks?.map((mark) => mark.type),
    [
      'bold',
      'italic',
      'underline',
      'strike',
      'code',
      'link',
      'highlight',
      'textStyle',
    ],
  )
  assert.equal(
    result.content.content?.[0].content?.[0].marks?.at(-1)?.attrs?.fontSize,
    '18px',
  )
})

test('set_marks rejects unsafe links, invalid styles, and empty ranges', async () => {
  const badCommands = [
    {
      type: 'set_marks' as const,
      nodeId: 'a',
      from: 0,
      to: 5,
      add: [{ type: 'link' as const, attrs: { href: 'javascript:alert(1)' } }],
    },
    {
      type: 'set_marks' as const,
      nodeId: 'a',
      from: 0,
      to: 5,
      add: [{ type: 'textStyle' as const, attrs: { fontSize: '1000px' } }],
    },
    {
      type: 'set_marks' as const,
      nodeId: 'a',
      from: 2,
      to: 2,
      add: [{ type: 'bold' as const }],
    },
  ]
  const result = await applyStructuredCommands(
    content,
    DEFAULT_STRUCTURED_THEME,
    badCommands,
  )
  assert.equal(result.appliedCommandIndexes.length, 0)
  assert.deepEqual(
    result.conflicts.map((conflict) => conflict.reason),
    ['invalid', 'invalid', 'invalid'],
  )
})

test('partial replacement preserves formatting outside the edited range', async () => {
  const markedContent: JSONContent = {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        attrs: { id: 'a' },
        content: [
          { type: 'text', text: 'Alpha ', marks: [{ type: 'bold' }] },
          { type: 'text', text: 'Bravo' },
          { type: 'text', text: ' Charlie', marks: [{ type: 'italic' }] },
        ],
      },
    ],
  }
  const result = await applyStructuredCommands(
    markedContent,
    DEFAULT_STRUCTURED_THEME,
    [{ type: 'replace_text', nodeId: 'a', from: 6, to: 11, text: 'Beta' }],
  )

  const inline = result.content.content?.[0].content || []
  assert.deepEqual(inline[0], {
    type: 'text',
    text: 'Alpha ',
    marks: [{ type: 'bold' }],
  })
  assert.equal(inline[1].text, 'Beta')
  assert.equal(inline[1].marks, undefined)
  assert.deepEqual(inline[2], {
    type: 'text',
    text: ' Charlie',
    marks: [{ type: 'italic' }],
  })
})

test('multiline whole-block replacement creates real paragraphs', async () => {
  const result = await applyStructuredCommands(
    {
      type: 'doc',
      content: [
        {
          type: 'heading',
          attrs: { id: 'title', level: 1 },
          content: [{ type: 'text', text: 'Draft' }],
        },
      ],
    },
    DEFAULT_STRUCTURED_THEME,
    [
      {
        type: 'replace_text',
        nodeId: 'title',
        text: 'Trip plan\nFirst day\nSecond day',
      },
    ],
  )

  assert.equal(result.content.content?.length, 3)
  assert.equal(result.content.content?.[0].type, 'heading')
  assert.equal(result.content.content?.[0].content?.[0].text, 'Trip plan')
  assert.equal(result.content.content?.[1].type, 'paragraph')
  assert.equal(result.content.content?.[1].content?.[0].text, 'First day')
  assert.notEqual(
    result.content.content?.[1].attrs?.id,
    result.content.content?.[2].attrs?.id,
  )
})

test('insert_nodes converts AI hard breaks into independently editable blocks', async () => {
  const result = await applyStructuredCommands(
    content,
    DEFAULT_STRUCTURED_THEME,
    [
      {
        type: 'insert_nodes',
        anchorNodeId: 'a',
        position: 'after',
        nodes: [
          {
            type: 'heading',
            attrs: { id: 'inserted-title', level: 2 },
            content: [
              { type: 'text', text: 'Section' },
              { type: 'hardBreak' },
              { type: 'text', text: 'First paragraph' },
              { type: 'hardBreak' },
              { type: 'text', text: 'Second paragraph' },
            ],
          },
        ],
      },
    ],
  )

  assert.deepEqual(
    result.content.content?.map((node) => node.type),
    ['paragraph', 'heading', 'paragraph', 'paragraph', 'paragraph'],
  )
  assert.equal(result.content.content?.[1].content?.[0].text, 'Section')
  assert.equal(
    result.content.content?.[2].content?.[0].text,
    'First paragraph',
  )
})

test('replace_document swaps the full document as one command', async () => {
  const result = await applyStructuredCommands(
    content,
    DEFAULT_STRUCTURED_THEME,
    [
      {
        type: 'replace_document',
        content: {
          type: 'doc',
          content: [
            {
              type: 'heading',
              attrs: { id: 'new-title', level: 1 },
              content: [{ type: 'text', text: 'A new document' }],
            },
            {
              type: 'paragraph',
              attrs: { id: 'new-body' },
              content: [{ type: 'text', text: 'Rebuilt safely.' }],
            },
          ],
        },
        theme: { accentColor: '#8a55a8' },
      },
    ],
  )

  assert.deepEqual(
    result.content.content?.map((node) => node.attrs?.id),
    ['new-title', 'new-body'],
  )
  assert.equal(result.theme.accentColor, '#8a55a8')
  assert.deepEqual(result.appliedCommandIndexes, [0])
})

test('replace_document cannot be mixed with targeted commands', async () => {
  const result = await applyStructuredCommands(
    content,
    DEFAULT_STRUCTURED_THEME,
    [
      {
        type: 'replace_document',
        content: { type: 'doc', content: [] },
      },
      { type: 'replace_text', nodeId: 'a', text: 'unsafe mix' },
    ],
  )

  assert.equal(result.appliedCommandIndexes.length, 0)
  assert.match(result.conflicts[0]?.message || '', /only command/)
  assert.equal(result.content.content?.[0].attrs?.id, 'a')
})
