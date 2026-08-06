import assert from 'node:assert/strict'
import test from 'node:test'

import { JSDOM } from 'jsdom'

import {
  normalizeRangeToRegion,
  textFromHtmlFragment,
} from './use-block-keymap'

test('normalizes an ancestor boundary caret to the end of its list item', () => {
  const dom = new JSDOM(
    '<ul><li data-editable-region="region-a">Alpha</li><li data-editable-region="region-b">Beta</li></ul>',
  )
  const document = dom.window.document
  const list = document.querySelector('ul')!
  const firstItem = document.querySelector('li') as HTMLElement
  const boundary = document.createRange()
  boundary.setStart(list, 1)
  boundary.collapse(true)

  const normalized = normalizeRangeToRegion(boundary, firstItem)

  assert.equal(normalized.startContainer, firstItem)
  assert.equal(normalized.startOffset, firstItem.childNodes.length)
  assert.equal(normalized.collapsed, true)
})

test('normalizes an ancestor boundary caret to the start of its list item', () => {
  const dom = new JSDOM(
    '<ul><li data-editable-region="region-a">Alpha</li></ul>',
  )
  const document = dom.window.document
  const list = document.querySelector('ul')!
  const item = document.querySelector('li') as HTMLElement
  const boundary = document.createRange()
  boundary.setStart(list, 0)
  boundary.collapse(true)

  const normalized = normalizeRangeToRegion(boundary, item)

  assert.equal(normalized.startContainer, item)
  assert.equal(normalized.startOffset, 0)
  assert.equal(normalized.collapsed, true)
})

test('keeps a caret that is already inside the list item unchanged', () => {
  const dom = new JSDOM(
    '<ul><li data-editable-region="region-a">Alpha</li></ul>',
  )
  const document = dom.window.document
  const item = document.querySelector('li') as HTMLElement
  const text = item.firstChild!
  const caret = document.createRange()
  caret.setStart(text, 3)
  caret.collapse(true)

  assert.equal(normalizeRangeToRegion(caret, item), caret)
})

test('decodes HTML entities before validating an Enter split', () => {
  const dom = new JSDOM('')

  assert.equal(
    textFromHtmlFragment('Alpha&nbsp;&amp;&nbsp;Beta', dom.window.document),
    'Alpha\u00a0&\u00a0Beta',
  )
})
