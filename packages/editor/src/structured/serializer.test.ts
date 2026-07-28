import assert from 'node:assert/strict'
import test from 'node:test'
import type { JSONContent } from '@tiptap/core'
import {
  compileStructuredDocument,
  createStructuredHtmlPreviewDocument,
  renderStructuredDocumentBody,
  sanitizeStructuredHtml,
  structuredDocumentToMarkdown,
  structuredDocumentToPlainText,
} from './serializer'
import {
  migrateStructuredContent,
  validateStructuredContent,
} from './schema'
import { DEFAULT_STRUCTURED_THEME } from './types'

const fixture: JSONContent = {
  type: 'doc',
  content: [
    {
      type: 'heading',
      attrs: { id: 'heading-1', level: 1, textAlign: null },
      content: [{ type: 'text', text: 'Structured docs' }],
    },
    {
      type: 'paragraph',
      attrs: { id: 'paragraph-1', textAlign: null },
      content: [
        { type: 'text', text: 'Safe ', marks: [{ type: 'bold' }] },
        { type: 'text', text: 'and editable.' },
      ],
    },
  ],
}

test('serializer output is deterministic and carries stable node IDs', () => {
  const first = compileStructuredDocument(
    fixture,
    DEFAULT_STRUCTURED_THEME,
    'Test',
  )
  const second = compileStructuredDocument(
    fixture,
    DEFAULT_STRUCTURED_THEME,
    'Test',
  )
  assert.equal(first, second)
  assert.match(first, /data-node-id="heading-1"/)
  assert.match(first, /<strong>Safe <\/strong>/)
  assert.equal(
    structuredDocumentToPlainText(fixture),
    'Structured docs\nSafe and editable.',
  )
  assert.match(structuredDocumentToMarkdown(fixture), /^# Structured docs/m)
})

test('serializes Google Docs text styles, justification, and paragraph indentation', () => {
  const document: JSONContent = {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        attrs: {
          id: 'formatted-paragraph',
          textAlign: 'justify',
          indent: 80,
          lineHeight: '1.5',
        },
        content: [
          {
            type: 'text',
            text: 'Formatted text',
            marks: [
              {
                type: 'textStyle',
                attrs: {
                  color: '#1d4ed8',
                  backgroundColor: '#fef08a',
                  fontFamily: 'Georgia',
                  fontSize: '18px',
                },
              },
            ],
          },
        ],
      },
    ],
  }

  const rendered = renderStructuredDocumentBody(document)
  assert.match(rendered, /text-align:justify;margin-left:80px;line-height:1.5/)
  assert.match(rendered, /color:#1d4ed8/)
  assert.match(rendered, /background-color:#fef08a/)
  assert.match(rendered, /font-family:Georgia/)
  assert.match(rendered, /font-size:18px/)
})

test('compiles distinct paged and pageless standalone layouts', () => {
  const paged = compileStructuredDocument(fixture, DEFAULT_STRUCTURED_THEME, 'Paged')
  const pageless = compileStructuredDocument(
    fixture,
    { ...DEFAULT_STRUCTURED_THEME, pageMode: 'pageless' },
    'Pageless',
  )

  assert.match(paged, /width:min\(100%,var\(--width\)\)/)
  assert.match(paged, /box-shadow:0 1px 2px/)
  assert.match(pageless, /width:min\(100%,1280px\)/)
  assert.match(pageless, /box-shadow:none/)
})

test('HTML/SVG atoms remove scripts, event handlers and script URLs', () => {
  const dirty =
    '<svg onload="alert(1)"><a href="javascript:alert(2)">x</a><script>alert(3)</script><rect fill="red"/></svg>'
  const clean = sanitizeStructuredHtml(dirty)
  assert.doesNotMatch(clean, /script/i)
  assert.doesNotMatch(clean, /onload/i)
  assert.doesNotMatch(clean, /javascript:/i)
  assert.match(clean, /<rect fill="red"\/>/)

  const document: JSONContent = {
    type: 'doc',
    content: [
      {
        type: 'htmlBlock',
        attrs: {
          id: 'html-1',
          source: dirty,
          mode: 'preview',
          width: 520,
          height: 320,
        },
      },
    ],
  }
  const rendered = renderStructuredDocumentBody(document)
  assert.doesNotMatch(rendered, /alert/)
  assert.match(rendered, /<iframe[^>]* sandbox/)
  assert.match(rendered, /width:min\(100%,520px\)/)
  assert.match(rendered, /height:320px/)
  assert.match(rendered, /srcdoc="&lt;!doctype html&gt;/)

  const preview = createStructuredHtmlPreviewDocument(dirty)
  assert.match(preview, /overflow:hidden/)
  assert.match(preview, /body>svg/)
  assert.doesNotMatch(preview, /alert/)
})

test('schema migration preserves unique IDs and repairs missing or duplicate IDs', () => {
  const migrated = migrateStructuredContent({
    type: 'doc',
    content: [
      { type: 'paragraph', attrs: { id: 'stable' } },
      { type: 'paragraph', attrs: { id: 'stable' } },
      { type: 'paragraph' },
    ],
  })
  const ids = migrated.content!.map((node) => node.attrs!.id as string)
  assert.equal(ids[0], 'stable')
  assert.equal(new Set(ids).size, 3)
  validateStructuredContent(migrated)
})

test('first-load content remains exactly one empty paragraph', () => {
  const validated = validateStructuredContent({
    type: 'doc',
    content: [{ type: 'paragraph', attrs: { id: 'only-paragraph' } }],
  })
  assert.equal(validated.content?.length, 1)
  assert.equal(validated.content?.[0].attrs?.id, 'only-paragraph')
})

for (const blockCount of [100, 1_000, 5_000]) {
  test(`serializes ${blockCount.toLocaleString()} blocks`, () => {
    const large: JSONContent = {
      type: 'doc',
      content: Array.from({ length: blockCount }, (_, index) => ({
        type: 'paragraph',
        attrs: { id: `block-${index}`, textAlign: null },
        content: [{ type: 'text', text: `Block ${index}` }],
      })),
    }
    const started = performance.now()
    const html = renderStructuredDocumentBody(large)
    assert.match(html, new RegExp(`data-node-id="block-${blockCount - 1}"`))
    assert.ok(
      performance.now() - started < 10_000,
      `${blockCount} blocks should serialize within 10 seconds`,
    )
  })
}
