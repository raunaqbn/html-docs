import 'server-only'
import { PNG } from 'pngjs'

// pdfjs-dist 4.x calls Promise.withResolvers, which only landed in Node 22.
// Vercel still provisions Node 20 on some runtimes — polyfill defensively
// before the library is imported.
if (typeof (Promise as { withResolvers?: unknown }).withResolvers !== 'function') {
  ;(Promise as unknown as { withResolvers: <T>() => unknown }).withResolvers = function withResolvers<T>() {
    let resolve!: (value: T | PromiseLike<T>) => void
    let reject!: (reason?: unknown) => void
    const promise = new Promise<T>((res, rej) => {
      resolve = res
      reject = rej
    })
    return { promise, resolve, reject }
  }
}

export interface ExtractedImage {
  /** Encoded PNG bytes, ready to upload. */
  png: Buffer
  width: number
  height: number
  /** 1-based page the image was found on. */
  page: number
}

export interface ExtractedPage {
  /** 1-based page number. */
  number: number
  /** Paragraph blocks of plain text, in reading order. */
  paragraphs: string[]
  /** Embedded raster images found on the page. */
  images: ExtractedImage[]
}

export interface ExtractedPdf {
  /** Title from the PDF metadata, when present. */
  title: string | null
  pages: ExtractedPage[]
  /** True when the PDF had more pages than MAX_PAGES and was clipped. */
  truncated: boolean
}

// These bounds keep a single import inside a serverless function's memory
// and time budget. A clipped import is still useful; an OOM is not.
const MAX_PAGES = 80
const MAX_IMAGES = 40
const MIN_IMAGE_DIM = 48 // below this it's almost certainly a bullet/rule/icon
const MAX_IMAGE_DIM = 1600 // downscale anything larger before encoding

// pdfjs ImageKind enum values (stable across 4.x). Avoids importing the
// enum, which has moved between builds.
const KIND_GRAYSCALE_1BPP = 1
const KIND_RGB_24BPP = 2
const KIND_RGBA_32BPP = 3

type PdfImageObject = {
  width?: number
  height?: number
  kind?: number
  data?: Uint8Array | Uint8ClampedArray
  bitmap?: unknown
}

/**
 * Parse a PDF into per-page text paragraphs and embedded raster images.
 *
 * Runs pdfjs worker-less on the server. Text extraction is the backbone and
 * always runs; image extraction is wrapped per-image and per-page so a PDF
 * with awkward image streams still yields a clean text import — it just
 * loses the figures rather than failing the whole import.
 */
export async function extractPdf(data: Uint8Array): Promise<ExtractedPdf> {
  // pdfjs internally does `import('./pdf.worker.mjs')` via a relative path.
  // On Vercel the file tracer doesn't include that file, so the import fails.
  // pdfjs checks `globalThis.pdfjsWorker` first — pre-load the worker here
  // using a bare specifier that the bundler *does* trace correctly.
  if (!(globalThis as Record<string, unknown>).pdfjsWorker) {
    try {
      ;(globalThis as Record<string, unknown>).pdfjsWorker = await import(
        'pdfjs-dist/legacy/build/pdf.worker.mjs'
      )
    } catch {
      // If this also fails, pdfjs will attempt its own import and throw
      // a more specific error — let it.
    }
  }

  // Imported lazily: pdfjs is heavy and only the PDF-import path needs it.
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')

  const loadingTask = pdfjs.getDocument({
    data,
    // Server-side, worker-less, font-render-free — we only read content.
    useSystemFonts: true,
    isEvalSupported: false,
    disableFontFace: true,
  })
  const doc = await loadingTask.promise

  let title: string | null = null
  try {
    const meta = await doc.getMetadata()
    const raw = (meta?.info as { Title?: unknown } | undefined)?.Title
    if (typeof raw === 'string' && raw.trim()) title = raw.trim()
  } catch {
    // Metadata is optional; ignore.
  }

  const pageCount = doc.numPages
  const pagesToRead = Math.min(pageCount, MAX_PAGES)
  const pages: ExtractedPage[] = []
  let imageBudget = MAX_IMAGES

  for (let pageNum = 1; pageNum <= pagesToRead; pageNum++) {
    const page = await doc.getPage(pageNum)
    let paragraphs: string[] = []
    let images: ExtractedImage[] = []

    try {
      const textContent = await page.getTextContent()
      paragraphs = groupParagraphs(textContent.items as unknown as TextItem[])
    } catch (error) {
      console.error(`[pdf-extract] text extraction failed on page ${pageNum}:`, error)
    }

    if (imageBudget > 0) {
      try {
        images = await extractPageImages(page, pageNum, imageBudget)
        imageBudget -= images.length
      } catch (error) {
        console.error(`[pdf-extract] image extraction failed on page ${pageNum}:`, error)
      }
    }

    page.cleanup()
    pages.push({ number: pageNum, paragraphs, images })
  }

  await doc.cleanup()
  await loadingTask.destroy()

  return { title, pages, truncated: pageCount > pagesToRead }
}

// --- text -----------------------------------------------------------------

interface TextItem {
  str: string
  hasEOL?: boolean
  transform?: number[]
  height?: number
}

/**
 * Turn pdfjs text items into paragraph blocks.
 *
 * pdfjs emits one item per styled run with a transform matrix carrying the
 * baseline position. We bucket runs into visual lines by their y-coordinate,
 * order lines top-to-bottom, then split into paragraphs wherever the vertical
 * gap between two lines is noticeably larger than the typical line spacing.
 * The AI redesign step handles the finer structure (headings, abstract); this
 * just needs to avoid one-paragraph-per-wrapped-line noise.
 */
function groupParagraphs(items: TextItem[]): string[] {
  const lines: { y: number; text: string }[] = []
  let current: { y: number; parts: string[] } | null = null

  for (const item of items) {
    const y = item.transform?.[5] ?? 0
    const text = item.str ?? ''
    if (current && Math.abs(current.y - y) <= 2.5) {
      current.parts.push(text)
    } else {
      if (current) lines.push({ y: current.y, text: current.parts.join('') })
      current = { y, parts: [text] }
    }
    if (item.hasEOL) {
      lines.push({ y: current.y, text: current.parts.join('') })
      current = null
    }
  }
  if (current) lines.push({ y: current.y, text: current.parts.join('') })

  const clean = lines
    .map((line) => ({ y: line.y, text: line.text.replace(/\s+/g, ' ').trim() }))
    .filter((line) => line.text.length > 0)
  if (clean.length === 0) return []

  // Typical line-to-line gap, used as the paragraph-break threshold.
  const gaps: number[] = []
  for (let i = 1; i < clean.length; i++) {
    const gap = Math.abs(clean[i - 1].y - clean[i].y)
    if (gap > 0) gaps.push(gap)
  }
  gaps.sort((a, b) => a - b)
  const medianGap = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 0
  const breakAt = medianGap * 1.7

  const paragraphs: string[] = []
  let buffer: string[] = []
  const flush = () => {
    if (buffer.length) {
      paragraphs.push(buffer.join(' ').replace(/\s+/g, ' ').trim())
      buffer = []
    }
  }
  for (let i = 0; i < clean.length; i++) {
    buffer.push(clean[i].text)
    const next = clean[i + 1]
    if (!next) break
    const gap = Math.abs(clean[i].y - next.y)
    if (breakAt > 0 && gap > breakAt) flush()
  }
  flush()
  return paragraphs.filter(Boolean)
}

// --- images ----------------------------------------------------------------

async function extractPageImages(
  page: {
    getOperatorList: () => Promise<{ fnArray: number[]; argsArray: unknown[] }>
    objs: { get: (id: string, cb: (value: unknown) => void) => void }
  },
  pageNum: number,
  budget: number,
): Promise<ExtractedImage[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const opList = await page.getOperatorList()
  const paintImageXObject = pdfjs.OPS.paintImageXObject

  // Each image XObject can be painted several times (e.g. a repeated logo);
  // extract each distinct object once.
  const seen = new Set<string>()
  const objIds: string[] = []
  for (let i = 0; i < opList.fnArray.length; i++) {
    if (opList.fnArray[i] !== paintImageXObject) continue
    const args = opList.argsArray[i] as unknown[] | undefined
    const id = args?.[0]
    if (typeof id === 'string' && !seen.has(id)) {
      seen.add(id)
      objIds.push(id)
    }
  }

  const out: ExtractedImage[] = []
  for (const id of objIds) {
    if (out.length >= budget) break
    try {
      const obj = await getPageObject(page.objs, id)
      const encoded = obj ? encodeImage(obj) : null
      if (encoded && encoded.width >= MIN_IMAGE_DIM && encoded.height >= MIN_IMAGE_DIM) {
        out.push({ ...encoded, page: pageNum })
      }
    } catch (error) {
      console.error(`[pdf-extract] could not decode image ${id} on page ${pageNum}:`, error)
    }
  }
  return out
}

/** Resolve a pdfjs page object by id, with a timeout so a never-resolved
 *  object can't hang the import. */
function getPageObject(
  objs: { get: (id: string, cb: (value: unknown) => void) => void },
  id: string,
): Promise<PdfImageObject | null> {
  return new Promise((resolve) => {
    let settled = false
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true
        resolve(null)
      }
    }, 5000)
    try {
      objs.get(id, (value) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolve((value as PdfImageObject) ?? null)
      })
    } catch {
      if (!settled) {
        settled = true
        clearTimeout(timer)
        resolve(null)
      }
    }
  })
}

/** Normalise a pdfjs image object to RGBA and encode it as PNG. */
function encodeImage(obj: PdfImageObject): { png: Buffer; width: number; height: number } | null {
  const width = obj.width ?? 0
  const height = obj.height ?? 0
  const data = obj.data
  if (!width || !height || !data) return null // e.g. ImageBitmap-only objects

  const pixelCount = width * height
  const rgba = new Uint8Array(pixelCount * 4)

  if (obj.kind === KIND_RGBA_32BPP) {
    if (data.length < pixelCount * 4) return null
    rgba.set(data.subarray(0, pixelCount * 4))
  } else if (obj.kind === KIND_RGB_24BPP) {
    if (data.length < pixelCount * 3) return null
    for (let i = 0; i < pixelCount; i++) {
      rgba[i * 4] = data[i * 3]
      rgba[i * 4 + 1] = data[i * 3 + 1]
      rgba[i * 4 + 2] = data[i * 3 + 2]
      rgba[i * 4 + 3] = 255
    }
  } else if (obj.kind === KIND_GRAYSCALE_1BPP) {
    const rowBytes = Math.ceil(width / 8)
    if (data.length < rowBytes * height) return null
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const bit = (data[y * rowBytes + (x >> 3)] >> (7 - (x & 7))) & 1
        const v = bit ? 255 : 0
        const o = (y * width + x) * 4
        rgba[o] = rgba[o + 1] = rgba[o + 2] = v
        rgba[o + 3] = 255
      }
    }
  } else {
    return null // unknown kind — skip rather than emit garbage
  }

  const scaled = downscaleRgba(rgba, width, height)
  const png = new PNG({ width: scaled.width, height: scaled.height })
  png.data = Buffer.from(scaled.rgba)
  return { png: PNG.sync.write(png), width: scaled.width, height: scaled.height }
}

/** Nearest-neighbour downscale so an oversized scan doesn't blow the
 *  5MB image cap or the function's memory. No-op when already in range. */
function downscaleRgba(
  rgba: Uint8Array,
  width: number,
  height: number,
): { rgba: Uint8Array; width: number; height: number } {
  const longest = Math.max(width, height)
  if (longest <= MAX_IMAGE_DIM) return { rgba, width, height }

  const scale = MAX_IMAGE_DIM / longest
  const dw = Math.max(1, Math.round(width * scale))
  const dh = Math.max(1, Math.round(height * scale))
  const out = new Uint8Array(dw * dh * 4)
  for (let y = 0; y < dh; y++) {
    const sy = Math.min(height - 1, Math.floor(y / scale))
    for (let x = 0; x < dw; x++) {
      const sx = Math.min(width - 1, Math.floor(x / scale))
      const s = (sy * width + sx) * 4
      const d = (y * dw + x) * 4
      out[d] = rgba[s]
      out[d + 1] = rgba[s + 1]
      out[d + 2] = rgba[s + 2]
      out[d + 3] = rgba[s + 3]
    }
  }
  return { rgba: out, width: dw, height: dh }
}
