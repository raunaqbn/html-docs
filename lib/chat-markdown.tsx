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
 * Limitations: no nested lists, no images, no blockquote. If we hit a
 * case the renderer can't handle, the raw markdown text still renders
 * readably as a plain paragraph — never a hard error.
 *
 * GFM pipe tables ARE supported. They were originally left out on the
 * theory that the chat prompt discouraged them, but it only discourages
 * headers and bullets "unless the user asks for a structured comparison
 * or plan" — which is exactly when the model reaches for a table. An
 * unsupported table degrades badly (every pipe and dash renders
 * literally in one pre-wrapped paragraph), so it earns its ~60 LOC.
 */

import { Fragment, type ReactNode } from 'react'

type CellAlign = 'left' | 'center' | 'right' | null

type Block =
  | { type: 'h'; level: 1 | 2 | 3; text: string }
  | { type: 'p'; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[]; start?: number }
  | { type: 'code'; lang: string; body: string }
  | { type: 'table'; head: string[]; rows: string[][]; align: CellAlign[] }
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
    case 'table': {
      // The chat panel is narrow and a model-authored table can be wide,
      // so the table scrolls inside its own box rather than forcing the
      // whole message column to scroll.
      const alignCls = (a: CellAlign) =>
        a === 'right' ? 'text-right' : a === 'center' ? 'text-center' : 'text-left'
      return (
        <div className="my-1.5 overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr>
                {block.head.map((cell, i) => (
                  <th
                    key={i}
                    className={`border border-border bg-muted/50 px-2 py-1 font-semibold align-top ${alignCls(block.align[i] ?? null)}`}
                  >
                    {renderInline(cell)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, c) => (
                    <td
                      key={c}
                      className={`border border-border px-2 py-1 align-top ${alignCls(block.align[c] ?? null)}`}
                    >
                      {renderInline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    }
    case 'hr':
      return <hr className="border-border my-2" />
  }
}

/**
 * Split one table row into cells on unescaped pipes, dropping the
 * optional leading/trailing pipe. Hand-rolled rather than a lookbehind
 * regex: a lookbehind is a *parse*-time SyntaxError on older Safari,
 * which would take the whole chat renderer down at module load.
 */
function splitRow(line: string): string[] {
  let s = line.trim()
  if (s.startsWith('|')) s = s.slice(1)
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1)

  const cells: string[] = []
  let cur = ''
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && s[i + 1] === '|') {
      cur += '|'
      i++
    } else if (s[i] === '|') {
      cells.push(cur.trim())
      cur = ''
    } else {
      cur += s[i]
    }
  }
  cells.push(cur.trim())
  return cells
}

/**
 * The `|---|:--:|` row under a table header. Requiring a pipe is what
 * keeps a bare `---` reading as a horizontal rule instead.
 */
function isTableDelimiter(line: string): boolean {
  if (!line.includes('|')) return false
  const cells = splitRow(line)
  return cells.length > 0 && cells.every((c) => /^:?-+:?$/.test(c))
}

/** A table starts where a pipe row is followed by a delimiter row. */
function startsTable(lines: string[], i: number): boolean {
  return (
    i + 1 < lines.length &&
    lines[i].includes('|') &&
    isTableDelimiter(lines[i + 1]) &&
    !isTableDelimiter(lines[i])
  )
}

function alignOf(cell: string): CellAlign {
  const left = cell.startsWith(':')
  const right = cell.endsWith(':')
  if (left && right) return 'center'
  if (right) return 'right'
  if (left) return 'left'
  return null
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

    // GFM pipe table. Checked before the hr/list branches because a
    // delimiter row is dashes too, and before the paragraph fallback
    // because otherwise the whole table is swallowed as one <p>.
    if (startsTable(lines, i)) {
      const head = splitRow(line)
      const align = splitRow(lines[i + 1]).map(alignOf)
      const rows: string[][] = []
      i += 2
      while (
        i < lines.length &&
        lines[i].trim() &&
        lines[i].includes('|') &&
        !isTableDelimiter(lines[i])
      ) {
        const cells = splitRow(lines[i])
        // Ragged rows are common in model output; pad or trim to the
        // header width so every row lines up under its column.
        while (cells.length < head.length) cells.push('')
        rows.push(cells.slice(0, head.length))
        i++
      }
      blocks.push({ type: 'table', head, rows, align })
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
      !/^\s*(?:---|\*\*\*|___)\s*$/.test(lines[i]) &&
      // A table introduced by a lead-in sentence with no blank line
      // between them must break the paragraph, not join it.
      !startsTable(lines, i)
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
