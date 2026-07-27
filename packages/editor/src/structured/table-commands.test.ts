import assert from 'node:assert/strict'
import test from 'node:test'
import { JSDOM } from 'jsdom'
import { Editor, type JSONContent } from '@tiptap/core'
import { createStructuredExtensions } from './schema'
import {
  canRunStructuredTableCommand,
  runStructuredTableCommand,
} from './table-commands'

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

const tableContent: JSONContent = {
  type: 'doc',
  content: [
    {
      type: 'table',
      content: [
        {
          type: 'tableRow',
          content: [
            {
              type: 'tableCell',
              content: [
                {
                  type: 'paragraph',
                  content: [{ type: 'text', text: 'A1' }],
                },
              ],
            },
            {
              type: 'tableCell',
              content: [
                {
                  type: 'paragraph',
                  content: [{ type: 'text', text: 'B1' }],
                },
              ],
            },
          ],
        },
        {
          type: 'tableRow',
          content: [
            {
              type: 'tableCell',
              content: [
                {
                  type: 'paragraph',
                  content: [{ type: 'text', text: 'A2' }],
                },
              ],
            },
            {
              type: 'tableCell',
              content: [
                {
                  type: 'paragraph',
                  content: [{ type: 'text', text: 'B2' }],
                },
              ],
            },
          ],
        },
      ],
    },
  ],
}

function makeEditor() {
  const editor = new Editor({
    element: dom.window.document.createElement('div'),
    extensions: createStructuredExtensions({ updateNodeIds: false }),
    content: tableContent,
  })
  let firstTextPosition = 0
  editor.state.doc.descendants((node, position) => {
    if (firstTextPosition || !node.isText) return
    firstTextPosition = position
  })
  editor.commands.setTextSelection(firstTextPosition)
  return editor
}

function table(editor: Editor): JSONContent {
  const result = editor.getJSON().content?.[0]
  assert.equal(result?.type, 'table')
  return result
}

test('structured table commands add and delete rows and columns at the active cell', () => {
  const editor = makeEditor()

  assert.equal(canRunStructuredTableCommand(editor, 'addRowAfter'), true)
  assert.equal(runStructuredTableCommand(editor, 'addRowAfter'), true)
  assert.equal(table(editor).content?.length, 3)

  assert.equal(runStructuredTableCommand(editor, 'addColumnAfter'), true)
  assert.equal(table(editor).content?.[0].content?.length, 3)

  assert.equal(runStructuredTableCommand(editor, 'deleteColumn'), true)
  assert.equal(table(editor).content?.[0].content?.length, 2)

  assert.equal(runStructuredTableCommand(editor, 'deleteRow'), true)
  assert.equal(table(editor).content?.length, 2)
  editor.destroy()
})

test('structured table commands toggle headers and delete the whole table', () => {
  const editor = makeEditor()

  assert.equal(runStructuredTableCommand(editor, 'toggleHeaderRow'), true)
  assert.deepEqual(
    table(editor).content?.[0].content?.map((cell) => cell.type),
    ['tableHeader', 'tableHeader'],
  )

  assert.equal(runStructuredTableCommand(editor, 'toggleHeaderColumn'), true)
  assert.equal(table(editor).content?.[1].content?.[0].type, 'tableHeader')

  assert.equal(runStructuredTableCommand(editor, 'deleteTable'), true)
  assert.equal(
    editor.getJSON().content?.some((node) => node.type === 'table'),
    false,
  )
  editor.destroy()
})
