import assert from 'node:assert/strict'
import test from 'node:test'
import { JSDOM } from 'jsdom'
import { BLOCK_TYPES } from '../blocks/block-types'
import { applyStructuralOp } from '../mutations/engine'
import {
  normalizeShellHtml,
  optimisticConvertShell,
  shellHtmlEquivalent,
} from './shell-html'

// The client half of a structural edit runs in the browser. Give the module a
// real DOMParser so the round-trip under test is the one that ships.
const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>')
;(globalThis as unknown as { DOMParser: typeof dom.window.DOMParser }).DOMParser =
  dom.window.DOMParser

const SHELL =
  '<!DOCTYPE html><html><head><style>.a{color:red}</style></head><body>' +
  '<div class="sheet">' +
  '<p data-editable-region="region-aaaaaaaa">{{region-aaaaaaaa}}</p>' +
  '<p data-editable-region="region-bbbbbbbb">{{region-bbbbbbbb}}</p>' +
  '</div></body></html>'

/** Mirrors the optimistic split in document-viewer's handleEnterSplit. */
function clientSplit(shell: string, regionKey: string, newKey: string): string {
  const parsed = new DOMParser().parseFromString(shell, 'text/html')
  const target = parsed.querySelector(`[data-editable-region="${regionKey}"]`)
  assert.ok(target, 'client could not find the region to split')
  const newEl = parsed.createElement(target.tagName.toLowerCase())
  newEl.setAttribute('data-editable-region', newKey)
  newEl.innerHTML = `{{${newKey}}}`
  target.after(newEl)
  return parsed.documentElement.outerHTML
}

test('client and server shells differ only by serialization after a split', () => {
  const regionKey = 'region-aaaaaaaa'
  const newKey = 'region-cccccccc'

  const server = applyStructuralOp(SHELL, {
    kind: 'split',
    regionKey,
    headHtml: 'Head',
    tailHtml: 'Tail',
    newKey,
  })
  assert.equal(server.ok, true)
  if (!server.ok) return

  const client = clientSplit(SHELL, regionKey, newKey)

  // The defect: raw strings never match, so assigning the server's shell into
  // state always looks like a change and always rebuilds the shadow tree.
  assert.notEqual(
    client,
    server.newHtml,
    'expected the raw serializations to differ (that is the bug being fixed)',
  )
  assert.equal(
    /^<!DOCTYPE/i.test(server.newHtml),
    true,
    'cheerio should emit a doctype',
  )
  assert.equal(
    /^<!DOCTYPE/i.test(client),
    false,
    'documentElement.outerHTML cannot emit a doctype',
  )

  // The fix: through one serializer they are identical, so the redundant
  // re-render (and shadow-tree teardown) can be skipped.
  assert.equal(normalizeShellHtml(server.newHtml), client)
  assert.equal(shellHtmlEquivalent(server.newHtml, client), true)
})

test('normalizeShellHtml is idempotent', () => {
  const once = normalizeShellHtml(SHELL)
  assert.equal(normalizeShellHtml(once), once)
})

test('shellHtmlEquivalent still detects a real structural difference', () => {
  const a = normalizeShellHtml(SHELL)
  const b = applyStructuralOp(SHELL, {
    kind: 'split',
    regionKey: 'region-aaaaaaaa',
    headHtml: 'Head',
    tailHtml: 'Tail',
    newKey: 'region-dddddddd',
  })
  assert.equal(b.ok, true)
  if (!b.ok) return
  assert.equal(shellHtmlEquivalent(a, b.newHtml), false)
})

test('normalizeShellHtml returns the input unchanged when it cannot parse', () => {
  assert.equal(normalizeShellHtml(''), '')
})

test('optimistic markdown bullet conversion is synchronous and matches the server shell', () => {
  const blockType = BLOCK_TYPES.find((candidate) => candidate.id === 'bullet')
  assert.ok(blockType)

  const client = optimisticConvertShell(SHELL, 'region-aaaaaaaa', blockType)
  assert.ok(client)
  assert.equal(client instanceof Promise, false)
  assert.match(
    client.newHtml,
    /<ul><li data-editable-region="region-aaaaaaaa">\{\{region-aaaaaaaa\}\}<\/li><\/ul>/,
  )

  const server = applyStructuralOp(SHELL, {
    kind: 'convertType',
    regionKey: 'region-aaaaaaaa',
    blockTypeId: 'bullet',
    sourceContent: '',
  })
  assert.equal(server.ok, true)
  if (!server.ok) return
  assert.equal(shellHtmlEquivalent(client.newHtml, server.newHtml), true)
})
