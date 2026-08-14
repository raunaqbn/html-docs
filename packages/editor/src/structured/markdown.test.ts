import assert from 'node:assert/strict'
import test from 'node:test'
import {
  markdownDocumentTitle,
  markdownToStructuredContent,
  splitMarkdownFrontmatter,
  structuredContentToMarkdown,
} from './markdown'
import { compileStructuredDocument } from './serializer'

const SOURCE = `---
title: Demo
tags: [docs, markdown]
---

# Demo

Intro with **bold**, _emphasis_, and [a link](https://example.com).

1. First
2. Second

- [x] Shipped
- [ ] Follow up

\`\`\`ts
const answer = 42
\`\`\`

| Name | State |
| --- | --- |
| Markdown | Ready |
`

test('Markdown parses into valid structured content and serializes as GFM', () => {
  const content = markdownToStructuredContent(SOURCE)
  const output = structuredContentToMarkdown(content, SOURCE)

  assert.match(output, /^---\ntitle: Demo\ntags: \[docs, markdown\]\n---/)
  assert.match(output, /^# Demo$/m)
  assert.match(output, /\*\*bold\*\*/)
  assert.match(output, /1\. First\n2\. Second/)
  assert.match(output, /- \[x\] Shipped/)
  assert.match(output, /```ts\nconst answer = 42\n```/)
  assert.match(output, /\| Name\s+\| State\s+\|/)

  const html = compileStructuredDocument(content, undefined, 'Demo')
  assert.match(html, /data-type="taskList"/)
  assert.match(html, /type="checkbox" checked/)
})

test('frontmatter is excluded from editor content and retained on save', () => {
  const parts = splitMarkdownFrontmatter(SOURCE)
  assert.equal(parts.frontmatter, '---\ntitle: Demo\ntags: [docs, markdown]\n---')
  assert.match(parts.body, /^# Demo/m)

  const content = markdownToStructuredContent(SOURCE)
  assert.equal(content.content?.[0]?.type, 'heading')
  assert.equal(markdownDocumentTitle(SOURCE, 'fallback'), 'Demo')
})

test('title falls back to the first meaningful Markdown line', () => {
  assert.equal(markdownDocumentTitle('Plain **release** notes', 'notes'), 'Plain release notes')
  assert.equal(markdownDocumentTitle('', 'release-notes'), 'release-notes')
})
