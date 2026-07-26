import assert from 'node:assert/strict'
import test from 'node:test'
import * as Y from 'yjs'
import {
  createRegionYDoc,
  isRegionYjsSafeContent,
  readRegionYjsContents,
  removeRegionFromYjs,
  setRegionYjsContent,
} from './region-yjs-model'

function cloneYDoc(source: Y.Doc): Y.Doc {
  const clone = new Y.Doc()
  Y.applyUpdate(clone, Y.encodeStateAsUpdate(source))
  return clone
}

test('plain regions merge concurrent character edits without replacing the HTML shell', () => {
  const initial = createRegionYDoc({
    'region-intro': 'Hello world',
    'region-rich': 'Read <strong>carefully</strong>',
  })
  const left = cloneYDoc(initial)
  const right = cloneYDoc(initial)

  const leftUpdates: Uint8Array[] = []
  const rightUpdates: Uint8Array[] = []
  left.on('update', (update, origin) => {
    if (origin === 'left') leftUpdates.push(update)
  })
  right.on('update', (update, origin) => {
    if (origin === 'right') rightUpdates.push(update)
  })

  assert.equal(
    setRegionYjsContent(left, 'region-intro', 'Hello brave world', 'left'),
    'updated',
  )
  assert.equal(
    setRegionYjsContent(right, 'region-intro', 'Hello world!', 'right'),
    'updated',
  )

  leftUpdates.forEach((update) => Y.applyUpdate(right, update, 'remote'))
  rightUpdates.forEach((update) => Y.applyUpdate(left, update, 'remote'))

  assert.equal(
    readRegionYjsContents(left)['region-intro'],
    'Hello brave world!',
  )
  assert.equal(
    readRegionYjsContents(right)['region-intro'],
    'Hello brave world!',
  )
  assert.equal(readRegionYjsContents(left)['region-rich'], undefined)
})

test('rich markup is never placed in the compatibility-safe Yjs map', () => {
  assert.equal(isRegionYjsSafeContent('Plain text'), true)
  assert.equal(isRegionYjsSafeContent('Plain &amp; stable'), false)
  assert.equal(isRegionYjsSafeContent('A<br>B'), false)
  assert.equal(isRegionYjsSafeContent('<em>formatted</em>'), false)

  const ydoc = createRegionYDoc({ 'region-a': 'plain' })
  assert.equal(
    setRegionYjsContent(ydoc, 'region-a', '<strong>plain</strong>'),
    'ineligible',
  )
  assert.equal(readRegionYjsContents(ydoc)['region-a'], 'plain')
  assert.equal(removeRegionFromYjs(ydoc, 'region-a'), true)
  assert.deepEqual(readRegionYjsContents(ydoc), {})
})

test('Yjs region updates are idempotent after an acknowledgement retry', () => {
  const source = createRegionYDoc({ 'region-a': 'draft' })
  const replica = cloneYDoc(source)
  const updates: Uint8Array[] = []
  source.on('update', (update, origin) => {
    if (origin === 'local') updates.push(update)
  })
  setRegionYjsContent(source, 'region-a', 'draft recovered', 'local')
  const merged = Y.mergeUpdates(updates)
  Y.applyUpdate(replica, merged, 'first')
  Y.applyUpdate(replica, merged, 'retry')
  assert.equal(readRegionYjsContents(replica)['region-a'], 'draft recovered')
})
