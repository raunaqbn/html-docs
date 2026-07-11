import 'server-only'
import { promisify } from 'util'
import { execFile as execFileCb } from 'child_process'
import { writeFile, readFile, mkdtemp, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { randomUUID } from 'crypto'
import { renderPdfPaged, isChromeEnvBlocked, type PdfFormat } from './render-pdf'
import { verifyPdf, type PdfVerification } from './verify-pdf'

const execFile = promisify(execFileCb)

/**
 * Fidelity-ordered PDF rendering cascade with graceful fallback.
 *
 * The document's page layout is already *identified* by the print-edition
 * builder (cover, TOC, section breaks, running header/footer via CSS Paged
 * Media). This module only decides *which engine* turns that print-edition HTML
 * into PDF bytes, trying converters best-first and falling through when one is
 * unavailable or produces incomplete output:
 *
 *   1. Chromium + Paged.js  — exact fidelity (Paged.js paginates, Chrome writes)
 *   2. wkhtmltopdf          — adapted (webkit, limited-CSS copy)
 *   3. LibreOffice/soffice  — adapted
 *   4. xhtml2pdf            — adapted (pure Python, no native deps; most reliable)
 *   5. html-fallback        — return the self-paginating HTML for browser print
 *
 * Every produced PDF is read back and verified before it's accepted.
 */

export type PdfTier =
  | 'chromium-pagedjs'
  | 'wkhtmltopdf'
  | 'libreoffice'
  | 'xhtml2pdf'
  | 'html-fallback'

export type PdfFidelity = 'exact' | 'adapted' | 'html-only'

export interface RenderResult {
  /** PDF bytes, or null when only the html fallback is available. */
  pdf: Buffer | null
  /** Self-paginating print-edition HTML (always set; the html-only fallback). */
  html: string
  tier: PdfTier
  fidelity: PdfFidelity
  notes: string[]
  verification?: PdfVerification
}

export interface CascadeInput {
  /** Self-paginating print edition (Paged.js embedded) — Tier 1 + html fallback. */
  printHtml: string
  /** Limited-CSS adaptation — fed to Tiers 2-4. */
  adaptedHtml: string
  /** Plain-text snippets that must survive into the PDF (title + a few headings). */
  expectSnippets: string[]
  format: PdfFormat
  landscape: boolean
}

/** Is a command available on PATH? */
async function have(cmd: string): Promise<boolean> {
  try {
    await execFile('/bin/sh', ['-c', `command -v ${cmd}`])
    return true
  } catch {
    return false
  }
}

/** Locate a Python with xhtml2pdf importable (env override or common venv). */
async function findXhtml2pdfPython(): Promise<string | null> {
  const candidates = [
    process.env.HTMLDOCS_PDF_PYTHON,
    '/tmp/pdfvenv/bin/python',
    'python3',
  ].filter(Boolean) as string[]
  for (const py of candidates) {
    try {
      await execFile(py, ['-c', 'import xhtml2pdf'])
      return py
    } catch {
      // not importable with this interpreter
    }
  }
  return null
}

async function inTmp<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'htmldocs-pdf-'))
  try {
    return await fn(dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

/** Run wkhtmltopdf on the adapted HTML. */
async function tryWkhtmltopdf(adaptedHtml: string): Promise<Buffer | null> {
  if (!(await have('wkhtmltopdf'))) return null
  return inTmp(async (dir) => {
    const input = join(dir, 'in.html')
    const output = join(dir, `${randomUUID()}.pdf`)
    await writeFile(input, adaptedHtml, 'utf8')
    await execFile('wkhtmltopdf', ['--enable-local-file-access', input, output])
    return readFile(output)
  })
}

/** Run LibreOffice headless conversion on the adapted HTML. */
async function tryLibreOffice(adaptedHtml: string): Promise<Buffer | null> {
  const bin = (await have('soffice')) ? 'soffice' : (await have('libreoffice')) ? 'libreoffice' : null
  if (!bin) return null
  return inTmp(async (dir) => {
    const input = join(dir, 'in.html')
    await writeFile(input, adaptedHtml, 'utf8')
    await execFile(bin, ['--headless', '--convert-to', 'pdf', '--outdir', dir, input])
    return readFile(join(dir, 'in.pdf'))
  })
}

/** Run the pure-Python xhtml2pdf fallback on the adapted HTML. */
async function tryXhtml2pdf(adaptedHtml: string): Promise<Buffer | null> {
  const py = await findXhtml2pdfPython()
  if (!py) return null
  return inTmp(async (dir) => {
    const input = join(dir, 'in.html')
    const output = join(dir, 'out.pdf')
    await writeFile(input, adaptedHtml, 'utf8')
    const script = `from xhtml2pdf import pisa\nwith open(${JSON.stringify(input)}) as s, open(${JSON.stringify(output)}, 'wb') as o:\n    r = pisa.CreatePDF(s.read(), dest=o)\nimport sys; sys.exit(1 if r.err else 0)`
    await execFile(py, ['-c', script])
    return readFile(output)
  })
}

/**
 * Render a document to PDF through the cascade, verifying each result.
 */
export async function renderToPdf(input: CascadeInput): Promise<RenderResult> {
  const notes: string[] = []
  const { printHtml, adaptedHtml, expectSnippets } = input

  type Attempt = { tier: PdfTier; fidelity: PdfFidelity; run: () => Promise<Buffer | null> }
  const attempts: Attempt[] = [
    {
      tier: 'chromium-pagedjs',
      fidelity: 'exact',
      run: async () => {
        try {
          return await renderPdfPaged(printHtml)
        } catch (err) {
          if (isChromeEnvBlocked(err)) {
            notes.push('Chrome/Chromium is unavailable in this environment — falling back.')
          } else {
            notes.push(`Chromium render failed: ${err instanceof Error ? err.message : String(err)}`)
          }
          return null
        }
      },
    },
    { tier: 'wkhtmltopdf', fidelity: 'adapted', run: () => tryWkhtmltopdf(adaptedHtml) },
    { tier: 'libreoffice', fidelity: 'adapted', run: () => tryLibreOffice(adaptedHtml) },
    { tier: 'xhtml2pdf', fidelity: 'adapted', run: () => tryXhtml2pdf(adaptedHtml) },
  ]

  for (const attempt of attempts) {
    let pdf: Buffer | null = null
    try {
      pdf = await attempt.run()
    } catch (err) {
      notes.push(`${attempt.tier} failed: ${err instanceof Error ? err.message : String(err)}`)
      continue
    }
    if (!pdf) continue

    const verification = await verifyPdf(pdf, expectSnippets)
    if (!verification.ok) {
      notes.push(
        `${attempt.tier} produced an incomplete PDF (${verification.pages} pages, missing ${verification.missing.length} snippet(s)) — falling back.`,
      )
      continue
    }
    if (attempt.fidelity === 'adapted') {
      notes.push(
        `Rendered with ${attempt.tier}: a fidelity-preserved adaptation, not pixel-perfect. For exact output, enable Chrome/Chromium or download the print-edition HTML and Print → Save as PDF.`,
      )
    }
    return { pdf, html: printHtml, tier: attempt.tier, fidelity: attempt.fidelity, notes, verification }
  }

  // Tier 5: no engine available — hand back the self-paginating HTML.
  notes.push(
    'No PDF engine available. Returning the self-paginating print-edition HTML — open it in any browser and Print → Save as PDF (it paginates identically via the embedded Paged.js).',
  )
  return { pdf: null, html: printHtml, tier: 'html-fallback', fidelity: 'html-only', notes }
}
