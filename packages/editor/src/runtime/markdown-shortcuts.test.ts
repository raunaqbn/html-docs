import assert from 'node:assert/strict'
import test from 'node:test'
import { matchMarkdownBlockShortcut } from './markdown-shortcuts'

test('matches the supported opening block markers', () => {
  assert.equal(matchMarkdownBlockShortcut('#'), 'h1')
  assert.equal(matchMarkdownBlockShortcut('##'), 'h2')
  assert.equal(matchMarkdownBlockShortcut('-'), 'bullet')
  assert.equal(matchMarkdownBlockShortcut('1.'), 'numbered')
  assert.equal(matchMarkdownBlockShortcut('[ ]'), 'todo')
  assert.equal(matchMarkdownBlockShortcut('"'), 'quote')
  assert.equal(matchMarkdownBlockShortcut('```'), 'code')
  assert.equal(matchMarkdownBlockShortcut('---'), 'divider')
})

test('does not transform prose or markers with leading whitespace', () => {
  assert.equal(matchMarkdownBlockShortcut('hello #'), null)
  assert.equal(matchMarkdownBlockShortcut(' #'), null)
  assert.equal(matchMarkdownBlockShortcut('1'), null)
})
