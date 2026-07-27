import assert from 'node:assert/strict'
import test from 'node:test'
import {
  RegionFormattingConflictError,
  applyRegionMarks,
  regionPlainText,
  replaceRegionText,
} from './formatting'

test('formats only the requested inline range while preserving surrounding HTML', () => {
  const html = 'A <em>calm Maui morning</em> by the beach.'
  const text = regionPlainText(html)
  const from = text.indexOf('Maui')
  const result = applyRegionMarks(html, {
    type: 'set_marks',
    regionKey: 'region-1',
    from,
    to: from + 4,
    expectedText: 'Maui',
    add: [{ type: 'bold' }],
  })

  assert.equal(regionPlainText(result), text)
  assert.match(result, /<strong><em>Maui<\/em><\/strong>/)
  assert.match(result, /<em>calm <\/em>/)
  assert.match(result, /<em> morning<\/em>/)
})

test('removes one mark from the range without stripping it from siblings', () => {
  const html = '<strong>Book reservations early</strong>'
  const result = applyRegionMarks(html, {
    type: 'set_marks',
    regionKey: 'region-1',
    from: 5,
    to: 17,
    expectedText: 'reservations',
    remove: ['bold'],
  })

  assert.equal(
    result,
    '<strong>Book </strong>reservations<strong> early</strong>',
  )
})

test('supports links, highlighting, and bounded text styles', () => {
  const result = applyRegionMarks('Read the guide', {
    type: 'set_marks',
    regionKey: 'region-1',
    from: 9,
    to: 14,
    expectedText: 'guide',
    add: [
      { type: 'link', attrs: { href: 'https://example.com/guide' } },
      { type: 'highlight', attrs: { color: '#fef08a' } },
      {
        type: 'textStyle',
        attrs: { color: '#1d4ed8', fontFamily: 'Inter', fontSize: '18px' },
      },
    ],
  })

  assert.equal(regionPlainText(result), 'Read the guide')
  assert.match(result, /href="https:\/\/example.com\/guide"/)
  assert.match(result, /background-color:#fef08a/)
  assert.match(result, /color:#1d4ed8/)
  assert.match(result, /font-size:18px/)
})

test('replaces exactly one selected passage without replacing the block', () => {
  const result = replaceRegionText('Vibe: <em>busy</em>. Ideas: beach.', {
    type: 'replace_text',
    regionKey: 'region-1',
    from: 6,
    to: 10,
    text: 'relaxed',
    expectedText: 'busy',
  })
  assert.equal(regionPlainText(result), 'Vibe: relaxed. Ideas: beach.')
  assert.match(result, /Vibe: relaxed/)
  assert.match(result, /Ideas: beach/)
})

test('inserts at an exact collapsed range and preserves surrounding marks', () => {
  const result = replaceRegionText('Read <em>carefully</em> today', {
    type: 'replace_text',
    regionKey: 'region-1',
    from: 10,
    to: 10,
    text: 'very ',
    expectedText: '',
  })
  assert.equal(regionPlainText(result), 'Read carefvery ully today')
  assert.match(result, /<em>carefvery ully<\/em>/)
})

test('supports every semantic inline mark and removes them by exact range', () => {
  const marks = [
    { type: 'bold' as const },
    { type: 'italic' as const },
    { type: 'underline' as const },
    { type: 'strike' as const },
    { type: 'code' as const },
  ]
  let result = 'Format me'
  for (const mark of marks) {
    result = applyRegionMarks(result, {
      type: 'set_marks',
      regionKey: 'region-1',
      from: 0,
      to: 6,
      expectedText: 'Format',
      add: [mark],
    })
  }
  assert.match(result, /<strong>/)
  assert.match(result, /<em>/)
  assert.match(result, /<u>/)
  assert.match(result, /<s>/)
  assert.match(result, /<code>/)

  result = applyRegionMarks(result, {
    type: 'set_marks',
    regionKey: 'region-1',
    from: 0,
    to: 6,
    expectedText: 'Format',
    remove: marks.map((mark) => mark.type),
  })
  assert.equal(result, 'Format me')
})

test('rejects stale expected text and unsafe styling', () => {
  assert.throws(
    () =>
      applyRegionMarks('Day 1', {
        type: 'set_marks',
        regionKey: 'region-1',
        from: 0,
        to: 5,
        expectedText: 'Day 2',
        add: [{ type: 'bold' }],
      }),
    (error) =>
      error instanceof RegionFormattingConflictError &&
      error.reason === 'changed_content',
  )
  assert.throws(() =>
    applyRegionMarks('Day 1', {
      type: 'set_marks',
      regionKey: 'region-1',
      from: 0,
      to: 5,
      add: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }],
    }),
  )
})
