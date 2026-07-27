import assert from 'node:assert/strict'
import test from 'node:test'
import {
  normalizeDocsmithVisualSpec,
  renderDocsmithVisual,
} from './docsmith-visuals'

test('Docsmith visual renderer escapes model-authored flow content', () => {
    const html = renderDocsmithVisual({
      kind: 'flow',
      title: 'Request <script>alert(1)</script>',
      tone: 'forest',
      items: [
        { title: 'Draft', detail: '<img src=x onerror=alert(1)>' },
        { title: 'Review', status: 'human check' },
      ],
    })

  assert.match(html, /data-docsmith-visual="flow"/)
  assert.match(html, /Request &lt;script&gt;alert\(1\)&lt;\/script&gt;/)
  assert.doesNotMatch(html, /<script>/)
  assert.doesNotMatch(html, /<img/)
  assert.match(html, /human check/)
})

test('Docsmith visual renderer requires and bounds matrix data', () => {
  assert.throws(
    () => normalizeDocsmithVisualSpec({ kind: 'matrix', title: 'Decision' }),
    /requires columns and rows/,
  )

  const spec = normalizeDocsmithVisualSpec({
    kind: 'matrix',
    title: 'Decision',
    columns: ['A', 'B', 'C', 'D', 'E', 'F', 'G'],
    rows: [{ label: 'Fit', values: ['1', '2', '3', '4', '5', '6', '7'] }],
  })
  assert.equal(spec.columns?.length, 6)
  assert.equal(spec.rows?.[0].values.length, 6)
})
