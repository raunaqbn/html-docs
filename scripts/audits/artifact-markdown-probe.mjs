// Local, synthetic inspection only. No network, database, or user files.
// node --import tsx scripts/audits/artifact-markdown-probe.mjs [--large]
import { markdownToStructuredContent, structuredContentToMarkdown } from '../../packages/editor/src/structured/markdown.ts'
import { chunkText } from '../../lib/search/indexing.ts'

const examples = {
  reference: '# Reference\n\nSee [guide][g].\n\n[g]: ./guide.md "Guide"\n',
  comment: '# Notes\n\n<!-- preserve this author note -->\n\nVisible paragraph.\n',
  footnote: '# Notes\n\nClaim[^1].\n\n[^1]: Supporting evidence.\n',
  math: '# Formula\n\n$$\nx^2 + y^2 = z^2\n$$\n',
  html: '# Layout\n\n<details><summary>More</summary>Hidden detail</details>\n',
}
const results = []
for (const [name, source] of Object.entries(examples)) {
  const output = structuredContentToMarkdown(markdownToStructuredContent(source), source)
  results.push({ name, source, output, identical: source === output })
}

const sizes = process.argv.includes('--large') ? [100_000, 1_000_000] : [100_000]
const benchmark = []
for (const target of sizes) {
  const unit = 'Research paragraph with **evidence** and [source](./source.md).\n\n'
  const marker = 'FINALUNIQUEMARKER'
  const source = '# Large Markdown\n\n' + unit.repeat(Math.ceil(target / unit.length)) + '\n' + marker
  const started = performance.now()
  const content = markdownToStructuredContent(source)
  const output = structuredContentToMarkdown(content, source)
  const elapsedMs = Math.round(performance.now() - started)
  // Mirrors the current indexer's cap, applying its chunk helper to synthetic
  // source text. This is not a database or browser performance measurement.
  const chunks = chunkText(source)
  benchmark.push({ bytes: Buffer.byteLength(source), elapsedMs,
    blocks: content.content?.length, allChunks: chunks.length,
    retainedByCurrentCap: Math.min(200, chunks.length),
    tailInCappedChunks: chunks.slice(0, 200).some(chunk => chunk.includes(marker)),
    tailInSerializedSource: output.includes(marker) })
}
console.log(JSON.stringify({ runtime: process.version, results, benchmark }, null, 2))
