import assert from 'node:assert/strict'
import test from 'node:test'
import {
  flattenClipboardHtmlForRegion,
  isSafeClipboardUrl,
  sanitizeClipboardHtml,
} from './clipboard-sanitize'

test('removes executable elements and every attribute outside the allowlist', () => {
  const result = sanitizeClipboardHtml(
    `<p onclick='steal()' style=color:red>Hello<script>alert(1)</script>` +
      `<a href="javascript:alert(1)" onmouseover=x>bad</a></p>`,
  )
  assert.equal(result.html, '<p>Hello<a>bad</a></p>')
})

test('rejects entity-obfuscated javascript URLs and preserves safe links', () => {
  assert.equal(isSafeClipboardUrl('jav&#x61;script:alert(1)'), false)
  const result = sanitizeClipboardHtml(
    `<a href='https://example.com?q=1' data-track=x>safe</a>`,
  )
  assert.match(result.html, /href="https:\/\/example\.com\?q=1"/)
  assert.match(result.html, /rel="noopener noreferrer"/)
  assert.doesNotMatch(result.html, /data-track/)
})

test('flattens multi-block content without nesting paragraphs in a region', () => {
  const sanitized = sanitizeClipboardHtml(
    '<h2>Title</h2><p>Hello <strong>world</strong></p><ul><li>One</li></ul>',
  )
  assert.equal(
    flattenClipboardHtmlForRegion(sanitized.html),
    'Title<br>Hello <strong>world</strong><br>• One',
  )
})
