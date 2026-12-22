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

test('a fragment carrying head styles keeps its stylesheet in the shell', () => {
  // A doc authored without <!doctype>/<html> but starting with <meta>/<style>
  // gets those hoisted into a synthesized <head> by the parser. Dropping the
  // head would discard the document's entire stylesheet — the doc renders
  // structurally correct and completely unstyled, with no error.
  const parsed = parseHtml(
    '<meta charset="utf-8">' +
      '<title>Report</title>' +
      '<style>:root{--ink:#123}.sheet{max-width:1060px}</style>' +
      '<div class="sheet"><p>Body copy</p></div>',
  )

  assert.match(parsed.shellHtml, /<style>/)
  assert.match(parsed.shellHtml, /--ink:#123/)
  assert.match(parsed.shellHtml, /max-width:1060px/)
  assert.match(parsed.shellHtml, /class="sheet"/)
  // The <style> body must not be turned into an editable region.
  assert.equal(
    Object.values(parsed.regions).some((c) => c.includes('--ink')),
    false,
  )
})

test('a fragment carrying a head stylesheet link keeps it in the shell', () => {
  const parsed = parseHtml(
    '<link rel="stylesheet" href="/theme.css"><div><p>Hi</p></div>',
  )
  assert.match(parsed.shellHtml, /rel="stylesheet"/)
  assert.match(parsed.shellHtml, /theme\.css/)
})

test('a plain fragment with no head assets is unchanged', () => {
  const parsed = parseHtml('<div><p>Just body</p></div>')
  assert.equal(parsed.shellHtml.includes('<style'), false)
  assert.equal(parsed.shellHtml.includes('<head'), false)
  assert.match(parsed.shellHtml, /Just body|\{\{region-/)
})

test('a full document still round-trips its head untouched', () => {
  const parsed = parseHtml(
    '<!DOCTYPE html><html><head><style>.a{color:red}</style></head>' +
      '<body><p>Text</p></body></html>',
  )
  assert.match(parsed.shellHtml, /<head>/)
  assert.match(parsed.shellHtml, /color:red/)
})

test('fragment head scripts survive the trusted path and untrusted inline scripts stay stripped', () => {
  const html = '<script>window.init = true</script><p>Dashboard</p>'
  const trusted = parseHtml(html, { allowInlineScripts: true })
  assert.match(trusted.shellHtml, /^<script>window.init = true<\/script>/)
  assert.doesNotMatch(parseHtml(html).shellHtml, /window.init/)
})
