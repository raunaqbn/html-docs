import assert from 'node:assert/strict'
import test from 'node:test'
import {
  boxFromRect,
  canCursorSourceTakeOver,
  createCursorSequence,
  cursorPhaseAccent,
  cursorPointForPhase,
  isBusyPhase,
  mapCollapsedRange,
  normalizeCursorRange,
  targetBoxFromRect,
  unionRects,
  visibleRects,
  type DocsmithCursorPhase,
} from './docsmith-cursor'

const WIDE = { x: 100, y: 200, width: 400, height: 24 }

test('cursor advances left to right as work progresses through the phases', () => {
  const order: DocsmithCursorPhase[] = [
    'navigating',
    'reading',
    'editing',
    'syncing',
    'complete',
  ]
  const xs = order.map((phase) => cursorPointForPhase(WIDE, phase).x)

  for (let i = 1; i < xs.length; i += 1) {
    assert.ok(
      xs[i] > xs[i - 1],
      `${order[i]} should sit right of ${order[i - 1]} (${xs[i]} vs ${xs[i - 1]})`,
    )
  }
  // The pointer must stay inside the block it is pointing at.
  for (const x of xs) {
    assert.ok(x >= WIDE.x && x <= WIDE.x + WIDE.width)
  }
})

test('cursor stays inside degenerate targets', () => {
  const sliver = { x: 0, y: 0, width: 1, height: 1 }
  for (const phase of [
    'navigating',
    'editing',
    'error',
  ] satisfies DocsmithCursorPhase[]) {
    const point = cursorPointForPhase(sliver, phase)
    assert.ok(Number.isFinite(point.x) && Number.isFinite(point.y))
    assert.ok(point.x >= sliver.x && point.x <= sliver.x + sliver.width)
    // A 1px-tall target still gets the 4px floor rather than a negative offset.
    assert.equal(point.y, 4)
  }
})

test('phase classification drives busy state and accent colour', () => {
  assert.equal(isBusyPhase('navigating'), true)
  assert.equal(isBusyPhase('reading'), true)
  assert.equal(isBusyPhase('editing'), true)
  assert.equal(isBusyPhase('syncing'), true)
  assert.equal(isBusyPhase('complete'), false)
  assert.equal(isBusyPhase('error'), false)

  assert.equal(cursorPhaseAccent('complete'), 'success')
  assert.equal(cursorPhaseAccent('error'), 'danger')
  assert.equal(cursorPhaseAccent('syncing'), 'progress')
})

test('viewport rects convert into scrolled container content space', () => {
  const rect = { left: 320, top: 500, width: 180, height: 22 }
  const bounds = { left: 300, top: 120, width: 900, height: 700 }

  const unscrolled = boxFromRect(rect, bounds, { left: 0, top: 0 })
  assert.deepEqual(unscrolled, { x: 20, y: 380, width: 180, height: 22 })

  // Scrolling down must push the content-space y further down by the same
  // amount, otherwise the overlay would drift off the text it is marking.
  const scrolled = boxFromRect(rect, bounds, { left: 15, top: 1000 })
  assert.deepEqual(scrolled, { x: 35, y: 1380, width: 180, height: 22 })
})

test('target boxes never collapse to zero size', () => {
  const box = targetBoxFromRect(
    { left: 10, top: 10, width: 0, height: 0 },
    { left: 0, top: 0, width: 100, height: 100 },
    { left: 0, top: 0 },
  )
  assert.equal(box.width, 1)
  assert.equal(box.height, 1)
})

test('empty rects are dropped and the rest are unioned', () => {
  const rects = [
    { left: 10, top: 10, width: 50, height: 20 },
    { left: 0, top: 0, width: 0, height: 0 },
    { left: 40, top: 30, width: 80, height: 20 },
  ]

  assert.equal(visibleRects(rects).length, 2)
  assert.deepEqual(unionRects(visibleRects(rects)), {
    left: 10,
    top: 10,
    width: 110,
    height: 40,
  })
  assert.equal(unionRects([]), null)
})

test('ranges are clamped to the live text and rejected when unusable', () => {
  assert.deepEqual(normalizeCursorRange({ from: 5, to: 12 }, 40), {
    from: 5,
    to: 12,
  })
  // The block shrank since Docsmith read it — clamp rather than throw.
  assert.deepEqual(normalizeCursorRange({ from: 5, to: 900 }, 40), {
    from: 5,
    to: 40,
  })
  // Reversed offsets still describe a real span.
  assert.deepEqual(normalizeCursorRange({ from: 12, to: 5 }, 40), {
    from: 5,
    to: 12,
  })

  // Nothing addressable -> null, so callers outline the whole block instead.
  assert.equal(normalizeCursorRange({ from: 7, to: 7 }, 40), null)
  assert.equal(normalizeCursorRange({ from: 80, to: 90 }, 40), null)
  assert.equal(normalizeCursorRange({ from: 0, to: 10 }, 0), null)
  assert.equal(normalizeCursorRange(null, 40), null)
  assert.equal(normalizeCursorRange({ from: 1 }, 40), null)
  assert.equal(normalizeCursorRange({ from: NaN, to: 4 }, 40), null)
})

test('voice keeps the cursor while working and hands it back when settled', () => {
  // Nobody holding it — either surface may move it.
  assert.equal(canCursorSourceTakeOver(null, 'chat'), true)
  assert.equal(canCursorSourceTakeOver(null, 'voice'), true)

  // Voice mid-edit defends its hold against typed chat...
  assert.equal(
    canCursorSourceTakeOver({ source: 'voice', phase: 'editing' }, 'chat'),
    false,
  )
  // ...but keeps control of its own follow-up moves.
  assert.equal(
    canCursorSourceTakeOver({ source: 'voice', phase: 'editing' }, 'voice'),
    true,
  )
  // Once voice finishes, typed chat resumes control.
  assert.equal(
    canCursorSourceTakeOver({ source: 'voice', phase: 'complete' }, 'chat'),
    true,
  )
  assert.equal(
    canCursorSourceTakeOver({ source: 'voice', phase: 'error' }, 'chat'),
    true,
  )
  // Chat never outranks voice.
  assert.equal(
    canCursorSourceTakeOver({ source: 'chat', phase: 'editing' }, 'voice'),
    true,
  )
})

test('a newer move invalidates the token held by an in-flight move', () => {
  const sequence = createCursorSequence()

  const first = sequence.claim()
  assert.equal(sequence.isCurrent(first), true)

  // A second move starts while the first is still awaiting its smooth scroll.
  const second = sequence.claim()
  assert.equal(sequence.isCurrent(first), false)
  assert.equal(sequence.isCurrent(second), true)

  // Teardown invalidates everything so a late resume writes nothing.
  sequence.cancel()
  assert.equal(sequence.isCurrent(second), false)
})

test('collapsed offsets map back onto the raw text they came from', () => {
  // The DOM keeps the source whitespace; Docsmith counts it collapsed and
  // trimmed. "\n  Hello   world\n" is 10 raw chars before "world", but 6
  // collapsed chars.
  const chunks = ['\n  Hello   world\n']
  const mapped = mapCollapsedRange(chunks, 6, 11) // "world"
  assert.ok(mapped)
  assert.deepEqual(mapped, {
    start: { chunk: 0, offset: 11 },
    end: { chunk: 0, offset: 16 },
  })
  assert.equal(chunks[0].slice(11, 16), 'world')
})

test('a range spanning several text nodes resolves across them', () => {
  // <p>\n  The <strong>heap</strong> grows up.\n</p>
  const chunks = ['\n  The ', 'heap', ' grows up.\n']
  // Collapsed: "The heap grows up." — "heap grows" is 4..14.
  const mapped = mapCollapsedRange(chunks, 4, 14)
  assert.ok(mapped)
  assert.equal(mapped.start.chunk, 1)
  assert.equal(chunks[1].slice(mapped.start.offset), 'heap')
  assert.equal(mapped.end.chunk, 2)
  assert.equal(chunks[2].slice(0, mapped.end.offset), ' grows')
})

test('unusable and overshooting ranges degrade rather than mislead', () => {
  const chunks = ['Short text']
  // Past the end entirely — better to outline the block than guess.
  assert.equal(mapCollapsedRange(chunks, 500, 520), null)
  assert.equal(mapCollapsedRange(chunks, 3, 3), null)
  assert.equal(mapCollapsedRange(chunks, -1, 4), null)
  assert.equal(mapCollapsedRange([], 0, 4), null)
  // An end past the last character clamps to it.
  const clamped = mapCollapsedRange(chunks, 6, 9_999)
  assert.deepEqual(clamped, {
    start: { chunk: 0, offset: 6 },
    end: { chunk: 0, offset: 10 },
  })
})
