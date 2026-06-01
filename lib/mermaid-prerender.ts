/**
 * Server-side Mermaid pre-rendering for imported HTML.
 *
 * Why this exists: imported HTML often includes Mermaid diagrams via
 * `<script src="cdn.jsdelivr.net/npm/mermaid/...">` + `<div class="mermaid">`.
 * The external Mermaid script is stripped by our sanitizer (not on the
 * allowlist), leaving raw flowchart/sequence/etc. syntax visible as text.
 *
 * This module detects Mermaid blocks at import time, renders them to
 * inline SVG via Kroki.io's free rendering API, and replaces both the
 * script tag and the raw-syntax divs. End result: diagrams render as
 * static SVGs with no runtime JS dependency.
 *
 * Mirrors the pattern of `tailwind-compile.ts` — runs before `parseHtml`
 * in the import pipeline.
 *
 * Graceful degradation: if the Kroki API is unreachable or returns an
 * error for a specific diagram, the block is left as-is (wrapped in a
 * styled <pre> so the syntax is at least readable). Import never fails
 * because of a diagram rendering issue.
 */

import * as cheerio from 'cheerio'

const KROKI_ENDPOINT = 'https://kroki.io/mermaid/svg'

/** Timeout for each diagram render request (ms). */
const RENDER_TIMEOUT_MS = 15_000

/** Max diagrams to render per document — safety valve against abuse. */
const MAX_DIAGRAMS = 20

/**
 * Detect whether an HTML string contains Mermaid content worth
 * pre-rendering. Cheap check to avoid loading cheerio for docs that
 * have no diagrams.
 */
function hasMermaidContent(html: string): boolean {
  return /class\s*=\s*["'][^"']*\bmermaid\b/i.test(html)
}

/**
 * Render a single Mermaid diagram definition to SVG via Kroki.io POST API.
 * Returns the SVG string, or null on failure.
 */
async function renderDiagramToSvg(definition: string): Promise<string | null> {
  try {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), RENDER_TIMEOUT_MS)

    const response = await fetch(KROKI_ENDPOINT, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        Accept: 'image/svg+xml',
      },
      body: definition,
    })
    clearTimeout(timeout)

    if (!response.ok) {
      console.warn(
        `[mermaid-prerender] Kroki returned ${response.status} for diagram (${definition.slice(0, 60)}…)`,
      )
      return null
    }

    const svg = await response.text()

    // Sanity check — Kroki should return an SVG
    if (!svg.includes('<svg')) {
      console.warn('[mermaid-prerender] Kroki response did not contain SVG')
      return null
    }

    return svg
  } catch (err) {
    console.warn('[mermaid-prerender] Failed to render diagram:', err)
    return null
  }
}

/**
 * Pre-render Mermaid diagrams in an HTML string to inline SVGs.
 *
 * 1. Finds all `<div class="mermaid">`, `<pre class="mermaid">`, or
 *    elements with `class="mermaid"` — extracts their text content as
 *    the diagram definition.
 * 2. Renders each to SVG via Kroki.io.
 * 3. Replaces the element with the inline SVG wrapped in a container div.
 * 4. Strips Mermaid `<script src="...mermaid...">` tags (no longer needed).
 *
 * Returns the transformed HTML, or the original if no Mermaid content
 * was found or all renders failed.
 */
export async function preRenderMermaidForHtml(html: string): Promise<string> {
  if (!hasMermaidContent(html)) return html

  const $ = cheerio.load(html, { xml: false })
  const mermaidElements = $('.mermaid').toArray()

  if (mermaidElements.length === 0) return html

  // Filter out elements that have already been pre-rendered (contain SVG)
  const unrendered = mermaidElements.filter((el) => {
    const $el = $(el)
    return $el.find('svg').length === 0 && $el.text().trim().length > 0
  })

  if (unrendered.length === 0) return html

  // Cap the number of diagrams we'll render
  const toRender = unrendered.slice(0, MAX_DIAGRAMS)

  // Render all diagrams in parallel
  const results = await Promise.allSettled(
    toRender.map(async (el) => {
      const $el = $(el)
      const definition = $el.text().trim()
      if (!definition) return { el, svg: null, definition }

      const svg = await renderDiagramToSvg(definition)
      return { el, svg, definition }
    }),
  )

  let replacedAny = false

  for (const result of results) {
    if (result.status === 'rejected') continue
    const { el, svg, definition } = result.value

    const $el = $(el)

    if (svg) {
      // Replace with inline SVG in a container that preserves the
      // original styling context (centered, with some padding).
      $el.replaceWith(
        `<div class="mermaid-rendered" style="text-align:center;margin:1rem 0;overflow-x:auto;">${svg}</div>`,
      )
      replacedAny = true
    } else if (definition) {
      // Fallback: wrap the raw syntax in a styled <pre> so it's at
      // least readable instead of looking like broken body text.
      $el.replaceWith(
        `<pre class="mermaid-fallback" style="background:#f8f9fa;border:1px solid #dce0e5;border-radius:8px;padding:1rem;overflow-x:auto;font-size:0.85rem;color:#555;"><code>${escapeHtml(definition)}</code></pre>`,
      )
      replacedAny = true
    }
  }

  if (!replacedAny) return html

  // Strip Mermaid <script> tags — they're no longer needed since
  // diagrams are now inline SVGs.
  $('script').each((_, el) => {
    const $script = $(el)
    const src = $script.attr('src') ?? ''
    if (/mermaid/i.test(src)) {
      $script.remove()
    }
  })

  // Also strip mermaid.initialize() inline scripts if present
  $('script').each((_, el) => {
    const $script = $(el)
    const src = $script.attr('src')
    if (!src) {
      const content = $script.html() ?? ''
      if (/mermaid\.initialize/i.test(content) && content.length < 500) {
        $script.remove()
      }
    }
  })

  // Return the modified HTML. Use the same full-doc detection logic
  // as html-parser.ts.
  const looksLikeFullDoc = /<html[\s>]/i.test(html) || /<!doctype/i.test(html)
  return looksLikeFullDoc ? $.html() : ($('body').html() ?? $.html())
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}
