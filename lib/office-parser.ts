/**
 * Client-side Office document parser.
 *
 * Extracts content from .docx, .xlsx, and .pptx files entirely in the
 * browser — no files are uploaded to a server.
 *
 * - DOCX: mammoth.js → semantic HTML
 * - XLSX: JSZip + XML parsing → HTML table
 * - PPTX: JSZip + XML parsing → structured text
 */

export type OfficeFormat = 'docx' | 'xlsx' | 'pptx'

export interface ParseResult {
  format: OfficeFormat
  content: string          // extracted HTML or markdown
  inputFormat: 'html'      // always HTML since we convert to HTML
  title: string
  pageCount?: number
}

const ACCEPTED_EXTENSIONS = ['.docx', '.xlsx', '.pptx'] as const
const ACCEPTED_MIME_TYPES = [
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
] as const

export function getOfficeFormat(file: File): OfficeFormat | null {
  const ext = file.name.toLowerCase().match(/\.\w+$/)?.[0]
  if (ext === '.docx') return 'docx'
  if (ext === '.xlsx') return 'xlsx'
  if (ext === '.pptx') return 'pptx'
  // Fall back to MIME type
  if (file.type.includes('wordprocessingml')) return 'docx'
  if (file.type.includes('spreadsheetml')) return 'xlsx'
  if (file.type.includes('presentationml')) return 'pptx'
  return null
}

export function isOfficeFile(file: File): boolean {
  return getOfficeFormat(file) !== null
}

export function getAcceptString(): string {
  return [...ACCEPTED_EXTENSIONS, ...ACCEPTED_MIME_TYPES].join(',')
}

export async function parseOfficeFile(file: File): Promise<ParseResult> {
  const format = getOfficeFormat(file)
  if (!format) throw new Error(`Unsupported file type: ${file.name}`)

  const buffer = await file.arrayBuffer()
  const title = file.name.replace(/\.\w+$/, '')

  switch (format) {
    case 'docx':
      return parseDocx(buffer, title)
    case 'xlsx':
      return parseXlsx(buffer, title)
    case 'pptx':
      return parsePptx(buffer, title)
  }
}

// ── DOCX via mammoth ─────────────────────────────────────────────────

async function parseDocx(buffer: ArrayBuffer, title: string): Promise<ParseResult> {
  const mammoth = await import('mammoth')
  const result = await mammoth.convertToHtml(
    { arrayBuffer: buffer },
    {
      styleMap: [
        "p[style-name='Title'] => h1:fresh",
        "p[style-name='Heading 1'] => h1:fresh",
        "p[style-name='Heading 2'] => h2:fresh",
        "p[style-name='Heading 3'] => h3:fresh",
        "p[style-name='Heading 4'] => h4:fresh",
      ],
    },
  )
  return {
    format: 'docx',
    content: result.value,
    inputFormat: 'html',
    title,
  }
}

// ── XLSX via JSZip + XML parsing ─────────────────────────────────────

async function parseXlsx(buffer: ArrayBuffer, title: string): Promise<ParseResult> {
  const JSZip = (await import('jszip')).default
  const zip = await JSZip.loadAsync(buffer)

  // Parse shared strings
  const sharedStrings: string[] = []
  const ssXml = zip.file('xl/sharedStrings.xml')
  if (ssXml) {
    const ssText = await ssXml.async('text')
    const siMatches = ssText.matchAll(/<si>([\s\S]*?)<\/si>/g)
    for (const m of siMatches) {
      // Extract all <t> values within a <si> and concatenate (for rich text runs)
      const tMatches = m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)
      const parts: string[] = []
      for (const t of tMatches) {
        parts.push(decodeXmlEntities(t[1]))
      }
      sharedStrings.push(parts.join(''))
    }
  }

  // Find all sheet files
  const sheetFiles = Object.keys(zip.files)
    .filter(f => /^xl\/worksheets\/sheet\d+\.xml$/.test(f))
    .sort()

  // Parse workbook.xml for sheet names
  const sheetNames: string[] = []
  const wbXml = zip.file('xl/workbook.xml')
  if (wbXml) {
    const wbText = await wbXml.async('text')
    const nameMatches = wbText.matchAll(/name="([^"]+)"/g)
    for (const m of nameMatches) {
      sheetNames.push(m[1])
    }
  }

  const sheets: string[] = []

  for (let i = 0; i < sheetFiles.length; i++) {
    const sheetFile = zip.file(sheetFiles[i])
    if (!sheetFile) continue
    const xml = await sheetFile.async('text')
    const sheetName = sheetNames[i] || `Sheet ${i + 1}`
    const tableHtml = parseSheetXml(xml, sharedStrings)
    if (tableHtml) {
      sheets.push(`<h2>${escapeHtml(sheetName)}</h2>\n${tableHtml}`)
    }
  }

  return {
    format: 'xlsx',
    content: sheets.join('\n\n') || '<p>Empty spreadsheet</p>',
    inputFormat: 'html',
    title,
  }
}

function parseSheetXml(xml: string, sharedStrings: string[]): string {
  const rows: Map<number, Map<number, string>> = new Map()
  let maxCol = 0

  const rowMatches = xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)
  for (const rowMatch of rowMatches) {
    const rowContent = rowMatch[1]
    const cellMatches = rowContent.matchAll(/<c\s+r="([A-Z]+)(\d+)"[^>]*(?:t="([^"]*)")?[^>]*>([\s\S]*?)<\/c>/g)

    for (const cm of cellMatches) {
      const colStr = cm[1]
      const rowNum = parseInt(cm[2], 10)
      const cellType = cm[3] || ''
      const cellContent = cm[4]

      const col = colLetterToIndex(colStr)
      if (col > maxCol) maxCol = col

      // Extract value
      const vMatch = cellContent.match(/<v>([\s\S]*?)<\/v>/)
      if (!vMatch) continue
      const rawValue = vMatch[1]

      let value: string
      if (cellType === 's') {
        // Shared string reference
        const idx = parseInt(rawValue, 10)
        value = sharedStrings[idx] ?? rawValue
      } else if (cellType === 'b') {
        value = rawValue === '1' ? 'TRUE' : 'FALSE'
      } else {
        value = decodeXmlEntities(rawValue)
      }

      if (!rows.has(rowNum)) rows.set(rowNum, new Map())
      rows.get(rowNum)!.set(col, value)
    }
  }

  if (rows.size === 0) return ''

  // Build HTML table
  const sortedRows = [...rows.keys()].sort((a, b) => a - b)
  const lines: string[] = ['<table>']

  for (let ri = 0; ri < sortedRows.length; ri++) {
    const rowNum = sortedRows[ri]
    const rowData = rows.get(rowNum)!
    const tag = ri === 0 ? 'th' : 'td'
    const rowTag = ri === 0 ? 'thead' : (ri === 1 ? 'tbody' : '')

    if (rowTag === 'thead') lines.push('<thead>')
    if (rowTag === 'tbody') lines.push('<tbody>')

    lines.push('  <tr>')
    for (let c = 0; c <= maxCol; c++) {
      const val = rowData.get(c) ?? ''
      lines.push(`    <${tag}>${escapeHtml(val)}</${tag}>`)
    }
    lines.push('  </tr>')

    if (ri === 0) lines.push('</thead>')
  }

  if (sortedRows.length > 1) lines.push('</tbody>')
  lines.push('</table>')
  return lines.join('\n')
}

function colLetterToIndex(col: string): number {
  let idx = 0
  for (let i = 0; i < col.length; i++) {
    idx = idx * 26 + (col.charCodeAt(i) - 64)
  }
  return idx - 1 // 0-indexed
}

// ── PPTX via JSZip + XML parsing ─────────────────────────────────────

async function parsePptx(buffer: ArrayBuffer, title: string): Promise<ParseResult> {
  const JSZip = (await import('jszip')).default
  const zip = await JSZip.loadAsync(buffer)

  // Find all slide files
  const slideFiles = Object.keys(zip.files)
    .filter(f => /^ppt\/slides\/slide\d+\.xml$/.test(f))
    .sort((a, b) => {
      const na = parseInt(a.match(/\d+/)?.[0] || '0', 10)
      const nb = parseInt(b.match(/\d+/)?.[0] || '0', 10)
      return na - nb
    })

  const slides: string[] = []

  for (let i = 0; i < slideFiles.length; i++) {
    const slideFile = zip.file(slideFiles[i])
    if (!slideFile) continue
    const xml = await slideFile.async('text')
    const slideContent = extractPptxSlideText(xml)
    if (slideContent.trim()) {
      slides.push(`<h2>Slide ${i + 1}</h2>\n${slideContent}`)
    }
  }

  return {
    format: 'pptx',
    content: slides.join('\n\n') || '<p>Empty presentation</p>',
    inputFormat: 'html',
    title,
    pageCount: slideFiles.length,
  }
}

function extractPptxSlideText(xml: string): string {
  const blocks: string[] = []

  // Extract text from <a:p> (paragraph) elements
  const pMatches = xml.matchAll(/<a:p\b[^>]*>([\s\S]*?)<\/a:p>/g)
  for (const pm of pMatches) {
    const pContent = pm[1]
    // Extract text runs <a:r> → <a:t>
    const texts: string[] = []
    const tMatches = pContent.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)
    for (const tm of tMatches) {
      texts.push(decodeXmlEntities(tm[1]))
    }
    const line = texts.join('')
    if (line.trim()) {
      // Check if this looks like a title (first text block, or has large font)
      const isBold = pContent.includes('b="1"') || pContent.includes('<a:b')
      const fontSize = pContent.match(/sz="(\d+)"/)
      const isLargeFont = fontSize && parseInt(fontSize[1], 10) >= 2400 // 24pt+

      if (isLargeFont || (blocks.length === 0 && isBold)) {
        blocks.push(`<h3>${escapeHtml(line)}</h3>`)
      } else if (pContent.includes('<a:buChar') || pContent.includes('<a:buAutoNum')) {
        blocks.push(`<li>${escapeHtml(line)}</li>`)
      } else {
        blocks.push(`<p>${escapeHtml(line)}</p>`)
      }
    }
  }

  // Wrap consecutive <li> in <ul>
  const result: string[] = []
  let inList = false
  for (const block of blocks) {
    if (block.startsWith('<li>')) {
      if (!inList) { result.push('<ul>'); inList = true }
      result.push(block)
    } else {
      if (inList) { result.push('</ul>'); inList = false }
      result.push(block)
    }
  }
  if (inList) result.push('</ul>')

  return result.join('\n')
}

// ── Utilities ────────────────────────────────────────────────────────

function decodeXmlEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}
