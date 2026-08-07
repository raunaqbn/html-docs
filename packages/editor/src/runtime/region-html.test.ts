import assert from 'node:assert/strict'
import test from 'node:test'
import { reconstructRegionHtml } from './region-html'

const TABLE_CONTENT =
  '<thead><tr><th>Column 1</th><th>Column 2</th></tr></thead>' +
  '<tbody><tr><td>A</td><td>B</td></tr></tbody>'

test('restores structured table content inside its table wrapper', () => {
  const html =
    '<article data-blank-doc><table data-editable-region="region-table1"></table></article>'

  assert.equal(
    reconstructRegionHtml(html, { 'region-table1': TABLE_CONTENT }),
    `<article data-blank-doc><table data-editable-region="region-table1">${TABLE_CONTENT}</table></article>`,
  )
})

test('repairs old shells with a foster-parented table placeholder', () => {
  const brokenShell =
    '{{region-table1}}<table data-editable-region="region-table1"></table>' +
    '<p data-editable-region="region-after1">{{region-after1}}</p>'

  const restored = reconstructRegionHtml(brokenShell, {
    'region-table1': TABLE_CONTENT,
    'region-after1': 'After',
  })

  assert.equal(
    restored,
    `<table data-editable-region="region-table1">${TABLE_CONTENT}</table>` +
      '<p data-editable-region="region-after1">After</p>',
  )
  assert.doesNotMatch(restored, /\{\{region-table1\}\}/)
})

test('pending table edits win over synchronized region content', () => {
  const html =
    '<table data-editable-region="region-table1"></table>'

  assert.match(
    reconstructRegionHtml(
      html,
      { 'region-table1': TABLE_CONTENT },
      { 'region-table1': '<tbody><tr><td>Draft</td></tr></tbody>' },
    ),
    />Draft</,
  )
})

test('never renders an orphan region placeholder as document text', () => {
  const html =
    '<h3 data-editable-region="region-heading1">{{region-heading1}}</h3>' +
    '<p data-editable-region="region-missing1">{{region-missing1}}</p>'
  const orphans: string[] = []

  const restored = reconstructRegionHtml(
    html,
    { 'region-heading1': 'Heading' },
    {},
    (key) => orphans.push(key),
  )

  assert.equal(
    restored,
    '<h3 data-editable-region="region-heading1">Heading</h3>' +
      '<p data-editable-region="region-missing1"></p>',
  )
  assert.deepEqual(orphans, ['region-missing1'])
  assert.doesNotMatch(restored, /\{\{region-/)
})
