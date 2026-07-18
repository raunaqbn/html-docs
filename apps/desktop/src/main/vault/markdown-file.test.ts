import assert from 'node:assert/strict'
import test from 'node:test'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { parseHtml, reconstructHtml } from '@html-docs/editor/parser'
import { VaultManager } from './vault-manager'
import {
  extractMarkdownId,
  markdownTitle,
  markdownToVaultHtml,
  vaultHtmlToMarkdown,
} from './markdown-file'

const ID = '123e4567-e89b-12d3-a456-426614174000'

test('Markdown survives the vault HTML region round trip', () => {
  const source = `<!-- htmldocs-id: ${ID} -->
# Sample

Intro with **bold** and [link](https://example.com).

- [x] Done
- Next

\`\`\`ts
const x = 1
\`\`\`

| A | B |
| --- | --- |
| 1 | 2 |
`
  const adapted = markdownToVaultHtml(source, 'fallback')
  const parsed = parseHtml(adapted, {
    allowInlineScripts: true,
    recollectExistingRegions: true,
  })
  const result = vaultHtmlToMarkdown(
    reconstructHtml(parsed.shellHtml, parsed.regions),
    'Sample',
    ID,
  )

  assert.equal(extractMarkdownId(result), ID)
  assert.match(result, /^<!-- htmldocs-id: .+ -->\n# Sample/m)
  assert.match(result, /\*\*bold\*\*/)
  assert.match(result, /\[link\]\(https:\/\/example\.com\)/)
  assert.match(result, /- \[x\] Done/)
  assert.match(result, /```ts\nconst x = 1\n```/)
  assert.match(result, /\| A \| B \|/)
})

test('title uses the first Markdown heading with a filename fallback', () => {
  assert.equal(markdownTitle('## Project *Atlas*', 'notes'), 'Project Atlas')
  assert.equal(markdownTitle('Plain body', 'release-notes'), 'release-notes')
})

test('VaultManager indexes, edits, and writes a Markdown file as Markdown', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'html-docs-md-'))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  await fs.writeFile(path.join(root, 'notes.md'), '# Notes\n\nOriginal paragraph.\n')

  const vault = new VaultManager()
  const info = await vault.open(root)
  assert.equal(info.docCount, 1)
  const meta = vault.listDocs()[0]
  assert.equal(meta.relPath, 'notes.md')
  assert.equal(meta.title, 'Notes')

  const loaded = await vault.readDoc(meta.docId)
  const paragraph = Object.entries(loaded.regions).find(([, value]) =>
    value.includes('Original paragraph.'),
  )
  assert.ok(paragraph)
  vault.saveRegion(meta.docId, paragraph[0], 'Edited with <strong>Markdown</strong>.')
  await vault.flushWrite(meta.docId)

  const saved = await fs.readFile(path.join(root, 'notes.md'), 'utf8')
  assert.match(saved, /^<!-- htmldocs-id: [a-f0-9-]+ -->/)
  assert.match(saved, /Edited with \*\*Markdown\*\*\./)
  assert.doesNotMatch(saved, /<!doctype|<html|<body/i)
})
