import assert from 'node:assert/strict'
import test from 'node:test'
import { layoutCommentRail, type CommentRailItem } from './comment-rail-layout'

const item = (id: string, anchorTop: number | null, height = 128): CommentRailItem => ({ id, anchorTop, height })

test('threads below the document viewport are discoverable at the top', () => {
  const result = layoutCommentRail([item('a', 5000), item('b', 5200)], 700)
  assert.deepEqual(result.map(({ top }) => top), [0, 140])
})

test('visible anchors align when there is room and stick after passing the top', () => {
  assert.equal(layoutCommentRail([item('a', 200)], 700)[0].top, 200)
  assert.equal(layoutCommentRail([item('a', -200)], 700)[0].top, 0)
})

test('nearby anchors preserve document order with a gap, including tall threads', () => {
  const result = layoutCommentRail([item('c', 340), item('b', 260, 480), item('a', 250)], 700)
  assert.deepEqual(result.map(({ id }) => id), ['a', 'b', 'c'])
  for (let i = 1; i < result.length; i++) {
    assert.ok(result[i].top >= result[i - 1].top + result[i - 1].height + 12)
  }
})

test('reserve space to keep a cluster inside the viewport when it fits', () => {
  const result = layoutCommentRail([item('a', 650), item('b', 660), item('c', 680)], 700)
  assert.equal(result.at(-1)!.top + result.at(-1)!.height, 700)
  assert.ok(result.every(({ top }) => top >= 0))
})

test('oversized lists pack without anchor gaps and retain every thread', () => {
  const result = layoutCommentRail(Array.from({ length: 20 }, (_, i) => item(String(i), i * 100)), 500)
  assert.equal(result.length, 20)
  assert.ok(result.every(({ spaceBefore }) => spaceBefore === 0))
  assert.equal(result.at(-1)!.top, 19 * 140)
})

test('detached threads and unmeasured viewports remain reachable', () => {
  const result = layoutCommentRail([item('detached', null), item('anchored', 100)], 0)
  assert.deepEqual(result.map(({ id }) => id), ['anchored', 'detached'])
  assert.deepEqual(result.map(({ top }) => top), [0, 140])
})
