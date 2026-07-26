import assert from 'node:assert/strict'
import test from 'node:test'
import { parseHtml, reconstructHtml } from './html-parser'

test('agent-provided block ids produce stable region identities', () => {
  const first = parseHtml(
    '<article><h1 data-hd-block-id="hero-title">Launch</h1><p data-hd-block-id="summary">Ready</p></article>',
  )
  const second = parseHtml(
    '<article><h1 data-hd-block-id="hero-title">Launch now</h1><p data-hd-block-id="summary">Ready</p></article>',
  )

  assert.deepEqual(Object.keys(first.regions), Object.keys(second.regions))
  assert.match(first.shellHtml, /data-hd-block-id="hero-title"/)
  assert.equal(
    reconstructHtml(first.shellHtml, first.regions).includes('Launch'),
    true,
  )
})

test('existing editable region keys are recollected without changing comment anchors', () => {
  const parsed = parseHtml(
    '<p data-editable-region="region-agent_intro">Edited text</p>',
    { recollectExistingRegions: true },
  )
  assert.equal(parsed.regions['region-agent_intro'], 'Edited text')
  assert.match(
    parsed.shellHtml,
    /data-editable-region="region-agent_intro">\{\{region-agent_intro\}\}/,
  )
})

test('duplicate supplied ids are made unique instead of sharing one region row', () => {
  const parsed = parseHtml(
    '<p data-hd-block-id="item">One</p><p data-hd-block-id="item">Two</p>',
  )
  const keys = Object.keys(parsed.regions)
  assert.equal(keys.length, 2)
  assert.notEqual(keys[0], keys[1])
  assert.equal(new Set(keys).size, 2)
})
