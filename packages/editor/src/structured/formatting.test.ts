import assert from 'node:assert/strict'
import test from 'node:test'
import { JSDOM } from 'jsdom'
import { Editor, type JSONContent } from '@tiptap/core'
import { createStructuredExtensions } from './schema'
import {
  captureStructuredSelection,
  changeStructuredBlockIndent,
  clearStructuredFormatting,
  repairLegacyStructuredLineBreaks,
  restoreStructuredSelection,
  setStructuredBlockLineHeight,
} from './formatting'

const dom = new JSDOM('<!doctype html><html><body></body></html>')
const globals = globalThis as unknown as Record<string, unknown>
globals.window = dom.window
globals.document = dom.window.document
Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: dom.window.navigator,
})
globals.Node = dom.window.Node
globals.HTMLElement = dom.window.HTMLElement
globals.Element = dom.window.Element
globals.MutationObserver = dom.window.MutationObserver
globals.DOMParser = dom.window.DOMParser
globals.getComputedStyle = dom.window.getComputedStyle.bind(dom.window)
globals.requestAnimationFrame = (callback: FrameRequestCallback) =>
  setTimeout(callback, 0)
globals.cancelAnimationFrame = (handle: number) => clearTimeout(handle)

function makeEditor(content: JSONContent) {
  return new Editor({
    element: dom.window.document.createElement('div'),
    extensions: createStructuredExtensions({ updateNodeIds: false }),
    content,
  })
}

function textValue(node: unknown): string | undefined {
  return (node as { text?: string } | undefined)?.text
}

test('restores a partial selection before applying inline formatting', () => {
  const editor = makeEditor({
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        attrs: { id: 'paragraph' },
        content: [{ type: 'text', text: 'Alpha Bravo Charlie' }],
      },
    ],
  })

  editor.commands.setTextSelection({ from: 7, to: 12 })
  const bookmark = captureStructuredSelection(editor)
  editor.commands.setTextSelection({ from: 1, to: 6 })
  assert.equal(restoreStructuredSelection(editor, bookmark), true)
  editor
    .chain()
    .setBold()
    .setItalic()
    .setUnderline()
    .setStrike()
    .setFontFamily('Georgia')
    .setFontSize('18px')
    .setColor('#1d4ed8')
    .setBackgroundColor('#fef08a')
    .setLink({ href: 'https://example.com' })
    .run()

  const content = editor.getJSON().content?.[0].content
  assert.equal(textValue(content?.[0]), 'Alpha ')
  assert.equal(content?.[0].marks, undefined)
  assert.equal(textValue(content?.[1]), 'Bravo')
  assert.deepEqual(
    new Set(content?.[1].marks?.map((mark) => mark.type)),
    new Set(['bold', 'italic', 'underline', 'strike', 'textStyle', 'link']),
  )
  assert.equal(textValue(content?.[2]), ' Charlie')
  assert.equal(content?.[2].marks, undefined)
  editor.destroy()
})

test('a collapsed selection changes typing state without restyling earlier text', () => {
  const editor = makeEditor({
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        attrs: { id: 'paragraph' },
        content: [{ type: 'text', text: 'Alpha Bravo' }],
      },
    ],
  })

  editor.commands.setTextSelection(7)
  editor.commands.toggleBold()
  editor.commands.insertContent('X')

  const content = editor.getJSON().content?.[0].content
  assert.equal(textValue(content?.[0]), 'Alpha ')
  assert.equal(content?.[0].marks, undefined)
  assert.equal(textValue(content?.[1]), 'X')
  assert.deepEqual(content?.[1].marks?.map((mark) => mark.type), ['bold'])
  assert.equal(textValue(content?.[2]), 'Bravo')
  editor.destroy()
})

test('paragraph layout touches every selected block and no others', () => {
  const editor = makeEditor({
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        attrs: { id: 'one', indent: 0 },
        content: [{ type: 'text', text: 'One' }],
      },
      {
        type: 'paragraph',
        attrs: { id: 'two', indent: 40 },
        content: [{ type: 'text', text: 'Two' }],
      },
      {
        type: 'heading',
        attrs: { id: 'three', level: 2, indent: 0 },
        content: [{ type: 'text', text: 'Three' }],
      },
    ],
  })

  editor.commands.setTextSelection({ from: 2, to: 8 })
  assert.equal(changeStructuredBlockIndent(editor, 40), true)
  assert.equal(setStructuredBlockLineHeight(editor, '1.5'), true)
  editor.chain().setTextAlign('justify').run()

  const blocks = editor.getJSON().content || []
  assert.deepEqual(
    blocks.slice(0, 2).map((node) => [
      node.attrs?.indent,
      node.attrs?.lineHeight,
      node.attrs?.textAlign,
    ]),
    [
      [40, '1.5', 'justify'],
      [80, '1.5', 'justify'],
    ],
  )
  assert.equal(blocks[2].attrs?.indent, 0)
  assert.equal(blocks[2].attrs?.lineHeight, null)
  assert.equal(blocks[2].attrs?.textAlign, null)
  editor.destroy()
})

test('clear formatting removes only selected character marks', () => {
  const editor = makeEditor({
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        attrs: {
          id: 'one',
          indent: 80,
          lineHeight: '2',
          textAlign: 'right',
        },
        content: [
          {
            type: 'text',
            text: 'Alpha Bravo Charlie',
            marks: [{ type: 'bold' }],
          },
        ],
      },
      {
        type: 'paragraph',
        attrs: {
          id: 'two',
          indent: 40,
          lineHeight: '1.5',
          textAlign: 'center',
        },
        content: [{ type: 'text', text: 'Untouched' }],
      },
    ],
  })

  editor.commands.setTextSelection({ from: 7, to: 12 })
  assert.equal(clearStructuredFormatting(editor), true)

  const blocks = editor.getJSON().content || []
  assert.deepEqual(
    blocks[0].content?.map((node) => [
      textValue(node),
      node.marks?.map((mark) => mark.type) || [],
    ]),
    [
      ['Alpha ', ['bold']],
      ['Bravo', []],
      [' Charlie', ['bold']],
    ],
  )
  assert.equal(blocks[0].attrs?.indent, 0)
  assert.equal(blocks[0].attrs?.lineHeight, null)
  assert.equal(blocks[0].attrs?.textAlign, null)
  assert.equal(blocks[1].attrs?.indent, 40)
  assert.equal(blocks[1].attrs?.lineHeight, '1.5')
  assert.equal(blocks[1].attrs?.textAlign, 'center')
  editor.destroy()
})

test('repairs oversized AI hard-break blocks into independently formatted paragraphs', () => {
  const editor = makeEditor({
    type: 'doc',
    content: [
      {
        type: 'heading',
        attrs: { id: 'title', level: 2 },
        content: [
          { type: 'text', text: 'Trip plan' },
          { type: 'hardBreak' },
          { type: 'hardBreak' },
          { type: 'text', text: 'Base' },
        ],
      },
      {
        type: 'paragraph',
        attrs: { id: 'body' },
        content: [
          { type: 'text', text: 'A'.repeat(70) },
          { type: 'hardBreak' },
          { type: 'text', text: 'B'.repeat(70) },
          { type: 'hardBreak' },
          { type: 'text', text: 'C'.repeat(70) },
          { type: 'hardBreak' },
          { type: 'text', text: 'D'.repeat(70) },
        ],
      },
    ],
  })

  assert.equal(repairLegacyStructuredLineBreaks(editor), true)
  const blocks = editor.getJSON().content || []
  assert.deepEqual(
    blocks.map((node) => node.type),
    ['heading', 'paragraph', 'paragraph', 'paragraph', 'paragraph', 'paragraph', 'paragraph'],
  )
  assert.equal(textValue(blocks[0].content?.[0]), 'Trip plan')
  assert.equal(textValue(blocks[2].content?.[0]), 'Base')
  assert.equal(new Set(blocks.map((node) => node.attrs?.id)).size, blocks.length)
  editor.destroy()
})

test('keeps short intentional line-break content unchanged', () => {
  const editor = makeEditor({
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        attrs: { id: 'poem' },
        content: [
          { type: 'text', text: 'Line one' },
          { type: 'hardBreak' },
          { type: 'text', text: 'Line two' },
          { type: 'hardBreak' },
          { type: 'text', text: 'Line three' },
        ],
      },
    ],
  })

  assert.equal(repairLegacyStructuredLineBreaks(editor), false)
  assert.equal(editor.getJSON().content?.length, 1)
  editor.destroy()
})
