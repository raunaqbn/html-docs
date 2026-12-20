import assert from 'node:assert/strict'
import test from 'node:test'
import { extractBodyText } from './body-text'

test('fallback cards share readable body text and omit controls and navigation', () => {
  const html = `<nav><p>Navigation links</p></nav>
    <form><p>Form instructions</p></form>
    <p>Intro</p><p>Fish &amp; <strong>chips</strong><br>for lunch</p>
    <p>Another paragraph.</p>`
  assert.equal(extractBodyText(html), 'Fish & chips for lunch Another paragraph.')
  assert.equal(extractBodyText(html, 16), 'Fish & chips…')
})
