/**
 * Tiny markdown → React renderer for Docsmith chat messages.
 *
 * Why hand-rolled instead of `react-markdown`: avoiding a new
 * dependency means we don't have to touch pnpm-lock.yaml again
 * (which was painful to regenerate). Docsmith only ever produces
 * a small subset of markdown — headings, bold/italic, inline +
 * fenced code, ordered + unordered lists, links, hr, paragraphs —
 * so a focused renderer in ~150 LOC covers 100% of the surface.
 *
 * Limitations: no nested lists, no tables, no images, no blockquote
 * (the model is told not to produce these in the chat panel anyway).
 * If we hit a case the renderer can't handle, the raw markdown text
 * still renders readably as a plain paragraph — never a hard error.
 */

import { Fragment, type ReactNode } from 'react'

type Block =
  | { type: 'h'; level: 1 | 2 | 3; text: string }
  | { type: 'p'; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[]; start?: number }
  | { type: 'code'; lang: string; body: string }
  | { type: 'hr' }

export function renderChatMarkdown(src: string): ReactNode {
  const blocks = fixOrderedListNumbering(parseBlocks(src))
  return blocks.map((b, i) => <RenderBlock key={i} block={b} />)
}

function RenderBlock({ block }: { block: Block }) {
  switch (block.type) {
    case 'h': {
      const cls =
        block.level === 1
          ? 'text-base font-semibold mt-2 mb-1'
          : block.level === 2
            ? 'text-sm font-semibold mt-2 mb-1'
            : 'text-sm font-medium mt-2 mb-1'
      const Tag = (`h${block.level}`) as 'h1' | 'h2' | 'h3'
      return <Tag className={cls}>{renderInline(block.text)}</Tag>
    }
    case 'p':
      return (
        <p className="text-sm leading-relaxed whitespace-pre-wrap">
          {renderInline(block.text)}
        </p>
      )
    case 'ul':
      return (
        <ul className="list-disc pl-5 text-sm space-y-0.5 my-1">
          {block.items.map((it, i) => (
            <li key={i}>{renderInline(it)}</li>
          ))}
        </ul>
      )
    case 'ol':
      return (
        <ol className="list-decimal pl-5 text-sm space-y-0.5 my-1" start={block.start}>
          {block.items.map((it, i) => (
            <li key={i}>{renderInline(it)}</li>
          ))}
        </ol>
      )
    case 'code':
      return (
        <pre className="text-[11px] bg-muted/60 border border-border rounded p-2 overflow-x-auto my-1">
          <code className="font-mono whitespace-pre">{block.body}</code>
        </pre>
      )
    case 'hr':
      return <hr className="border-border my-2" />
  }
}

function parseBlocks(src: string): Block[] {
  const lines = src.replace(/\r\n/g, '\n').split('\n')
  const blocks: Block[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]

    // Fenced code block
    if (/^```/.test(line)) {
      const lang = line.slice(3).trim()
      const body: string[] = []
      i++
      while (i < lines.length && !/^```/.test(lines[i])) {
        body.push(lines[i])
        i++
      }
      // Skip closing fence (or EOF if missing)
      if (i < lines.length) i++
      blocks.push({ type: 'code', lang, body: body.join('\n') })
      continue
    }

    // Horizontal rule
    if (/^\s*(?:---|\*\*\*|___)\s*$/.test(line)) {
      blocks.push({ type: 'hr' })
      i++
      continue
    }

    // Headings (#, ##, ###)
    const hMatch = line.match(/^(#{1,3})\s+(.*)$/)
    if (hMatch) {
      const level = hMatch[1].length as 1 | 2 | 3
      blocks.push({ type: 'h', level, text: hMatch[2].trim() })
      i++
      continue
    }

    // Unordered list (-, *, +)
    if (/^\s*[-*+]\s+/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*+]\s+/, ''))
        i++
      }
      blocks.push({ type: 'ul', items })
      continue
    }

    // Ordered list (1. 2. ...)
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+[.)]\s+/, ''))
        i++
      }
      blocks.push({ type: 'ol', items })
      continue
    }

    // Blank line — skip; paragraphs are split on blank lines.
    if (!line.trim()) {
      i++
      continue
    }

    // Paragraph: gather consecutive non-blank, non-special lines.
    const para: string[] = [line]
    i++
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,3})\s+/.test(lines[i]) &&
      !/^```/.test(lines[i]) &&
      !/^\s*[-*+]\s+/.test(lines[i]) &&
      !/^\s*\d+[.)]\s+/.test(lines[i]) &&
      !/^\s*(?:---|\*\*\*|___)\s*$/.test(lines[i])
    ) {
      para.push(lines[i])
      i++
    }
    blocks.push({ type: 'p', text: para.join('\n') })
  }
  return blocks
}

/**
 * Fix ordered list numbering when a single logical list is split across
 * multiple `ol` blocks by intervening content (code blocks, paragraphs).
 *
 * LLMs often emit markdown like:
 *   1. First step
 *      ```bash
 *      some code
 *      ```
 *   1. Second step
 *
 * The parser sees each `1.` as a separate list, so they all render as
 * "1." This pass detects the pattern and sets `start` on subsequent
 * `ol` blocks so they continue numbering (2, 3, 4, ...).
 *
 * A heading or `<hr>` resets the counter — those are strong signals of
 * a new section, not a continuation.
 */
function fixOrderedListNumbering(blocks: Block[]): Block[] {
  let runningCount = 0

  for (const b of blocks) {
    if (b.type === 'ol') {
      if (runningCount > 0) {
        b.start = runningCount + 1
      }
      runningCount = (b.start || 1) + b.items.length - 1
    } else if (b.type === 'h' || b.type === 'hr') {
      // Hard section break — reset numbering
      runningCount = 0
    }
    // Code blocks, paragraphs, unordered lists between ol items
    // are treated as sub-content and don't reset the counter.
  }

  return blocks
}

/**
 * Inline-mark renderer: bold (**text**, __text__), italic (*text*,
 * _text_), inline code (`text`), links ([label](href)). Order
 * matters — code first so we don't try to bold inside it.
 */
function renderInline(text: string): ReactNode {
  // Pattern alternation: code | bold | italic | link
  const pattern =
    /(`[^`]+`)|(\*\*[^*]+\*\*|__[^_]+__)|(\*[^*]+\*|_[^_]+_)|(\[[^\]]+\]\([^)]+\))/g
  const parts: ReactNode[] = []
  let last = 0
  let m: RegExpExecArray | null
  let key = 0
  while ((m = pattern.exec(text)) !== null) {
    if (m.index > last) parts.push(text.slice(last, m.index))
    const token = m[0]
    if (m[1]) {
      parts.push(
        <code
          key={key++}
          className="font-mono text-[0.85em] bg-muted/60 px-1 py-0.5 rounded"
        >
          {token.slice(1, -1)}
        </code>,
      )
    } else if (m[2]) {
      parts.push(
        <strong key={key++} className="font-semibold">
          {token.slice(2, -2)}
        </strong>,
      )
    } else if (m[3]) {
      parts.push(
        <em key={key++} className="italic">
          {token.slice(1, -1)}
        </em>,
      )
    } else if (m[4]) {
      const linkMatch = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/)
      if (linkMatch) {
        parts.push(
          <a
            key={key++}
            href={linkMatch[2]}
            target="_blank"
            rel="noreferrer"
            className="text-accent underline underline-offset-2 hover:text-accent-deep"
          >
            {linkMatch[1]}
          </a>,
        )
      }
    }
    last = m.index + token.length
  }
  if (last < text.length) parts.push(text.slice(last))
  return parts.map((p, i) =>
    typeof p === 'string' ? <Fragment key={`t-${i}`}>{p}</Fragment> : p,
  )
}
