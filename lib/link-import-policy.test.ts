import assert from 'node:assert/strict'
import test from 'node:test'
import { shouldPreserveFullLinkedHtml } from './link-import-policy'

test('preserves complete HTML for first-party published document artifacts', () => {
  assert.equal(
    shouldPreserveFullLinkedHtml('https://www.html-docs.com/site/anima-kiwi-foundations'),
    true,
  )
  assert.equal(
    shouldPreserveFullLinkedHtml('https://html-docs.com/site/course/page?theme=dark'),
    true,
  )
})

test('keeps article extraction for editor pages and third-party lookalikes', () => {
  assert.equal(
    shouldPreserveFullLinkedHtml('https://www.html-docs.com/documents/document-id'),
    false,
  )
  assert.equal(
    shouldPreserveFullLinkedHtml('https://html-docs.com.evil.example/site/page'),
    false,
  )
  assert.equal(
    shouldPreserveFullLinkedHtml('https://example.com/site/article'),
    false,
  )
})
