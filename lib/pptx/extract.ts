import JSZip from "jszip"

export interface PptxSlide {
  index: number
  title?: string
  body: string[]
}

export interface ExtractedPptx {
  slides: PptxSlide[]
  title?: string
}

/**
 * Extract text from a .pptx (PowerPoint) file.
 *
 * A .pptx is a zip of OOXML parts. Slide text lives in `<a:t>` runs inside
 * `ppt/slides/slideN.xml`. We read each slide (ordered numerically) and pull
 * its text runs; the first run is treated as the slide title, the rest as
 * body lines.
 *
 * v1 is text-only: images, charts, tables, speaker notes, and exact layout
 * are NOT extracted — the downstream LLM redesign reconstructs prettified
 * slides from the text outline. Image extraction is a feasible follow-up
 * (ppt/media/* + per-slide rels).
 */
export async function extractPptx(data: Uint8Array): Promise<ExtractedPptx> {
  const zip = await JSZip.loadAsync(data)

  const slidePaths = Object.keys(zip.files)
    .filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p))
    .sort((a, b) => slideNumber(a) - slideNumber(b))

  const slides: PptxSlide[] = []
  for (let i = 0; i < slidePaths.length; i++) {
    const xml = await zip.files[slidePaths[i]].async("string")
    const runs = extractTextRuns(xml)
    slides.push({
      index: i + 1,
      title: runs[0],
      body: runs.slice(1),
    })
  }

  let title: string | undefined
  const core = zip.files["docProps/core.xml"]
  if (core) {
    const xml = await core.async("string")
    const m = xml.match(/<dc:title>([\s\S]*?)<\/dc:title>/)
    if (m) title = decodeXmlEntities(m[1]).trim() || undefined
  }

  return { slides, title }
}

function slideNumber(path: string): number {
  const m = path.match(/slide(\d+)\.xml$/)
  return m ? parseInt(m[1], 10) : 0
}

function extractTextRuns(xml: string): string[] {
  const runs: string[] = []
  const re = /<a:t>([\s\S]*?)<\/a:t>/g
  let m: RegExpExecArray | null
  while ((m = re.exec(xml))) {
    const t = decodeXmlEntities(m[1]).trim()
    if (t) runs.push(t)
  }
  return runs
}

function decodeXmlEntities(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, "&")
}
