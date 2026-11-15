'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCachedUser } from '@/lib/supabase/current-user'
import { parseHtml, extractTitle, reconstructHtml } from '@/lib/html-parser'
import { shouldPreserveFullLinkedHtml } from '@/lib/link-import-policy'
import { precompileTailwindForHtml } from '@/lib/tailwind-compile'
import { isSpaCandidate, snapshotSpaHtml } from '@/lib/spa-snapshot'
// Mermaid diagrams render client-side via the allowlisted CDN script.
// The server-side Kroki pre-render (preRenderMermaidForHtml) was removed
// because Kroki silently fails on many valid diagrams, leaving raw syntax
// as text. The mermaid CDN is on SCRIPT_SRC_ALLOWLIST so the <script>
// survives sanitization and renders in the shadow DOM / iframe viewer.
import { isAdmin } from '@/lib/auth/admin'
import {
  bustDocumentCache as invalidateDocumentCache,
  docCacheTag,
} from '@/lib/document-cache'
import { canPublishNewPage, checkAndDebitCredits } from '@/lib/billing-ops'
import { type BlockTypeId } from '@/components/blocks/block-types'
import {
  applyStructuralOp,
  findPreviousRegionKey,
  stripCommentHighlights,
  type MutationEffects,
} from '@html-docs/editor/mutations'
import { BLANK_DOC_STYLESHEET } from '@/components/blocks/blank-doc-styles'
import {
  blankDocumentEditorEngine,
  type CanvasStyle,
} from '@/lib/canvas-style'
import type { Document, EditableRegion, DocumentWithRegions, GenerateAppendixFile, GenerateAiOptions, RefineQuestion, SharedDocument } from '@/lib/types'
import {
  BEAUTIFY_TEMPLATES,
  getBeautifyTemplate,
  type BeautifyTemplateId,
} from '@/lib/beautify-templates'
import {
  DEFAULT_BEAUTIFY_PROVIDER,
  type BeautifyProviderId,
} from '@/lib/beautify-providers'
import {
  OPENROUTER_CHAT_URL,
  openrouterHeaders,
  toOpenRouterModel,
} from '@/lib/ai/openrouter'
import { DESIGN_SYSTEM } from '@/lib/design-system'
import { redirect } from 'next/navigation'
import { unstable_cache, revalidatePath } from 'next/cache'
import * as cheerio from 'cheerio'
import { randomUUID } from 'crypto'
import { persistGenerationAppendix } from '@/lib/actions/appendix'
import { uploadImportImage } from '@/lib/actions/images'
import {
  extractAndReplaceImages,
  restoreImages,
  ensureAllImagesPresent,
} from '@/lib/image-preservation'
import { extractPdf, type ExtractedImage, type ExtractedPage } from '@/lib/pdf/extract'
import { extractPptx } from '@/lib/pptx/extract'
import { visionPdfPipeline } from '@/lib/pdf/pipeline'
import {
  canCreateStructuredBlankDocument,
  createInitialStructuredProjection,
  getStructuredProjection,
  refreshStructuredProjection,
} from '@/lib/structured-documents'
import {
  markdownDocumentTitle,
  markdownToStructuredContent,
  structuredContentToMarkdown,
} from '@html-docs/editor/structured/markdown'
import { STRUCTURED_PAGE_WIDTH } from '@html-docs/editor/structured/types'
import {
  hashSourceHtml,
  initializeRegionYjsDocument,
  persistRegionContentThroughYjs,
  reconcileRegionYjsOrDowngrade,
} from '@/lib/region-yjs'
import { insertRowWithFallback } from '@/lib/db-insert-fallback'
import { assertWorkspaceDocumentTarget } from '@/lib/access/workspace-access'
import { resolveServerActionDocumentAccess } from '@/lib/access/server-action-document-access'
import {
  DOCUMENT_FILES_BUCKET,
  MAX_NATIVE_DOCUMENT_BYTES,
  detectNativeDocumentType,
  nativeDocumentLabel,
  type NativeDocumentType,
} from '@/lib/document-files'

/**
 * Cache tag for a single document's data. Used by `getDocumentCached`
 * (read path) and `bustDocumentCache` (mutation cleanup) so callers
 * don't have to remember the prefix shape.
 */
type ImportSource = 'url' | 'upload' | 'paste' | 'google-doc' | 'google-slides' | 'pdf'
export type DocumentSourceFormat = 'html' | 'markdown'
type GoogleDocImportResult =
  | { ok: true; document: Document }
  | { ok: false; error: string }
type GoogleDocTitleResult =
  | { ok: true; title: string }
  | { ok: false; error: string }
type GoogleSlidesImportResult =
  | { ok: true; document: Document }
  | { ok: false; error: string }
type GoogleSlidesTitleResult =
  | { ok: true; title: string }
  | { ok: false; error: string }
type LinkImportResult =
  | { ok: true; document: Document; detectedType: 'google-doc' | 'google-slides' | 'web-page' }
  | { ok: false; error: string }
export type BeautifyDocumentResult =
  | {
      ok: true
      document: DocumentWithRegions
      rollbackVersionNumber: number | null
      rollbackDocumentId: string | null
    }
  | { ok: false; error: string }

function newRegionKey(): string {
  return `region-${randomUUID().slice(0, 8)}`
}

function looksLikeHtmlMarkup(value: string): boolean {
  return /<!doctype\s+html/i.test(value) ||
    /<(html|head|body|style|script|main|section|article|div|p|h[1-6]|ul|ol|li|table|blockquote|pre|br|span|strong|em|a|img)\b[^>]*>/i
      .test(value)
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function plainTextTitle(value: string): string {
  const firstLine = value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean)

  if (!firstLine) return 'Untitled Document'
  return firstLine
    .replace(/^#{1,6}\s+/, '')
    .replace(/[*_`]/g, '')
    .slice(0, 120)
}

function plainTextToHtml(value: string, title: string): string {
  const blocks = value
    .replace(/\r\n?/g, '\n')
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)

  const body = blocks.map((block, index) => {
    const lines = block.split('\n').map((line) => line.trim()).filter(Boolean)
    const heading = block.match(/^(#{1,6})\s+(.+)$/)
    if (heading) {
      const level = Math.min(heading[1].length, 3)
      return `<h${level}>${escapeHtml(heading[2])}</h${level}>`
    }

    if (index === 0 && lines.length === 1 && lines[0].length <= 120) {
      return `<h1>${escapeHtml(lines[0].replace(/^#{1,6}\s+/, ''))}</h1>`
    }

    const unordered = lines.every((line) => /^[-*]\s+/.test(line))
    if (unordered) {
      return `<ul>${lines.map((line) => `<li>${escapeHtml(line.replace(/^[-*]\s+/, ''))}</li>`).join('')}</ul>`
    }

    const ordered = lines.every((line) => /^\d+[.)]\s+/.test(line))
    if (ordered) {
      return `<ol>${lines.map((line) => `<li>${escapeHtml(line.replace(/^\d+[.)]\s+/, ''))}</li>`).join('')}</ol>`
    }

    return `<p>${lines.map(escapeHtml).join('<br>')}</p>`
  }).join('\n')

  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <title>${escapeHtml(title)}</title>
</head>
<body>
  <article data-blank-doc="true">
${body}
  </article>
</body>
</html>`
}

// Supabase's PostgREST caps a single response at 1000 rows by default. Big
// documents (the Voice AI brain dump has ~1500 paragraphs) silently lose
// every region past that boundary, which then renders as raw `{{region-…}}`
// text because the substitution map has no entry for them. Page through the
// full set in 1000-row chunks instead.
const REGIONS_PAGE_SIZE = 1000

async function fetchAllRegions<T extends Pick<EditableRegion, 'region_key' | 'content'>>(
  client: { from: (t: string) => any },
  documentId: string,
  columns: string,
): Promise<T[]> {
  const all: T[] = []
  let from = 0
  while (true) {
    const { data, error } = await client
      .from('editable_regions')
      .select(columns)
      .eq('document_id', documentId)
      .order('region_key', { ascending: true })
      .range(from, from + REGIONS_PAGE_SIZE - 1)
    if (error) throw error
    if (!data || data.length === 0) break
    all.push(...(data as T[]))
    if (data.length < REGIONS_PAGE_SIZE) break
    from += REGIONS_PAGE_SIZE
  }
  return all
}

// Supabase will accept thousands of rows in one INSERT, but the request body
// has a hard limit (~1MB on the default plan) and individual region content
// can be a few KB. Batch in conservative chunks to stay safely under it.
const REGIONS_INSERT_BATCH = 500

async function insertRegionsBatched(
  client: { from: (t: string) => any },
  rows: Array<{ document_id: string; region_key: string; content: string }>,
) {
  for (let i = 0; i < rows.length; i += REGIONS_INSERT_BATCH) {
    const chunk = rows.slice(i, i + REGIONS_INSERT_BATCH)
    const { error } = await client.from('editable_regions').insert(chunk)
    if (error) throw error
  }
}

const GOOGLE_DOC_PERMISSION_ERROR =
  'Make sure the Google Doc is shared with Anyone with link can view.'
const GOOGLE_SLIDES_PERMISSION_ERROR =
  'Make sure the Google Slides deck is shared with Anyone with link can view.'
const AI_IMPORT_AUTH_ERROR = 'Sign in to convert documents with AI.'
const GOOGLE_DOC_MAX_SOURCE_CHARS = 120_000
const GOOGLE_SLIDES_MAX_SOURCE_CHARS = 120_000
const PASTED_DOCUMENT_MAX_SOURCE_CHARS = 80_000
// ~75k tokens of source. Generous for today's 200k–1M context models while
// still bounding cost/latency. Must stay in sync with the copy in
// lib/beautify-core.ts (used by the streaming preview route).
const BEAUTIFY_DOCUMENT_MAX_SOURCE_CHARS = 300_000
const GOOGLE_DOC_EXPORT_TIMEOUT_MS = 60_000
const GOOGLE_SLIDES_EXPORT_TIMEOUT_MS = 60_000
const GOOGLE_SLIDES_MAX_IMAGES = 40
const LINK_FETCH_TIMEOUT_MS = 30_000
const LINK_MAX_HTML_BYTES = 1024 * 1024
const OPENAI_TIMEOUT_MS = 300_000

function extractGoogleDocId(url: string): string {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    throw new Error('Paste a valid Google Docs link.')
  }

  if (parsed.hostname !== 'docs.google.com') {
    throw new Error('Paste a Google Docs link.')
  }

  const match = parsed.pathname.match(/^\/document\/d\/([^/]+)/)
  if (!match?.[1]) {
    throw new Error('Paste a Google Docs link in the format docs.google.com/document/d/{id}/...')
  }

  return match[1]
}

function extractGoogleSlidesId(url: string): string {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    throw new Error('Paste a valid Google Slides link.')
  }

  if (parsed.hostname !== 'docs.google.com') {
    throw new Error('Paste a Google Slides link.')
  }

  const match = parsed.pathname.match(/^\/presentation\/d\/([^/]+)/)
  if (!match?.[1]) {
    throw new Error('Paste a Google Slides link in the format docs.google.com/presentation/d/{id}/...')
  }

  return match[1]
}

function detectLinkImportType(url: string): 'google-doc' | 'google-slides' | 'web-page' {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    throw new Error('Paste a valid link.')
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Paste an http or https link.')
  }

  if (parsed.hostname === 'docs.google.com' && /^\/document\/d\/[^/]+/.test(parsed.pathname)) {
    return 'google-doc'
  }
  if (parsed.hostname === 'docs.google.com' && /^\/presentation\/d\/[^/]+/.test(parsed.pathname)) {
    return 'google-slides'
  }
  return 'web-page'
}

function looksLikeGoogleAccessFailure(html: string): boolean {
  return [
    'accounts.google.com',
    'ServiceLogin',
    'Request access',
    'You need access',
    'Access denied',
    'Sign in',
  ].some((needle) => html.toLowerCase().includes(needle.toLowerCase()))
}

async function fetchGoogleDocExport(url: string): Promise<{ exportUrl: string; html: string }> {
  const docId = extractGoogleDocId(url)
  const exportUrl = `https://docs.google.com/document/d/${encodeURIComponent(docId)}/export?format=html`

  const response = await fetch(exportUrl, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; HTMLDocs/1.0)',
      'Accept': 'text/html,application/xhtml+xml',
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(GOOGLE_DOC_EXPORT_TIMEOUT_MS),
  })

  const html = await response.text().catch(() => '')
  if (!response.ok || looksLikeGoogleAccessFailure(html)) {
    throw new Error(GOOGLE_DOC_PERMISSION_ERROR)
  }

  return { exportUrl, html }
}

async function fetchGoogleSlidesExport(url: string): Promise<{ exportUrl: string; text: string }> {
  const presentationId = extractGoogleSlidesId(url)
  const exportUrl = `https://docs.google.com/presentation/d/${encodeURIComponent(presentationId)}/export/txt`

  const response = await fetch(exportUrl, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; HTMLDocs/1.0)',
      'Accept': 'text/plain,text/html',
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(GOOGLE_SLIDES_EXPORT_TIMEOUT_MS),
  })

  const text = await response.text().catch(() => '')
  if (!response.ok || looksLikeGoogleAccessFailure(text)) {
    throw new Error(GOOGLE_SLIDES_PERMISSION_ERROR)
  }

  return { exportUrl, text }
}

async function fetchWebPageHtml(url: string): Promise<{ html: string; title: string }> {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    throw new Error('Paste a valid link.')
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Paste an http or https link.')
  }

  const response = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; HTMLDocs/1.0)',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(LINK_FETCH_TIMEOUT_MS),
  })

  if (!response.ok) {
    throw new Error(`Unable to fetch this URL (HTTP ${response.status}).`)
  }

  const contentType = response.headers.get('content-type') || ''
  if (contentType && !contentType.toLowerCase().includes('text/html')) {
    throw new Error('This link did not return an HTML page.')
  }

  const html = await response.text()
  if (!html.trim()) {
    throw new Error('This link did not return readable HTML.')
  }
  if (html.length > LINK_MAX_HTML_BYTES) {
    throw new Error('This web page is too large to import.')
  }

  return {
    html,
    title: extractTitle(html) || parsed.hostname.replace(/^www\./, ''),
  }
}

/**
 * Extract just the readable main article from a fetched web page,
 * dropping site chrome — menus, search tools, language selectors,
 * footers, categories, navigation/sidebars. Headings, links, images and
 * references inside the main content are preserved.
 *
 * Fixes the "Wiki-to-HTML-Docs" import bug where converting a
 * Wikipedia/wiki page pulled in the entire page structure. Prefers the
 * most specific known content container (Wikipedia's #mw-content-text,
 * then <main>/<article>/[role=main], then #content), and only falls back
 * to the original HTML when no recognizable article container is found —
 * so a page we don't understand is never reduced to an empty import.
 */
function extractReadableArticleHtml(html: string, title: string): string {
  try {
    const $ = cheerio.load(html)

    // Strip non-content chrome everywhere first.
    $(
      [
        'script', 'style', 'noscript', 'template', 'svg', 'form', 'button',
        'header', 'footer', 'nav', 'aside',
        '[role="banner"]', '[role="navigation"]', '[role="complementary"]',
        '[role="search"]', '[role="contentinfo"]', '[aria-hidden="true"]',
        // Wikipedia / MediaWiki chrome
        '#mw-navigation', '#mw-head', '#mw-panel', '#footer', '#siteNotice',
        '#contentSub', '.mw-jump-link', '.mw-editsection', '.navbox',
        '.vector-header', '.vector-menu', '.vector-page-toolbar',
        '.mw-portlet', '.languagelinks', '.interlanguage-link',
        '.catlinks', '.printfooter', '.noprint', '.sidebar', '.sistersitebox',
        '.hatnote', '.ambox', '.metadata',
        // Generic site chrome class/id hooks
        '.navbar', '.nav', '.menu', '.sidebar', '.site-header', '.site-footer',
        '.cookie', '.cookie-banner', '.newsletter', '.subscribe',
        '#sidebar', '#navigation', '#menu', '#comments',
      ].join(', '),
    ).remove()

    // Pick the most specific content container available.
    const candidates = [
      '#mw-content-text .mw-parser-output',
      '#mw-content-text',
      'main',
      'article',
      '[role="main"]',
      '#content',
      '#main',
      '.post-content',
      '.article-content',
    ]
    let container: ReturnType<typeof $> | null = null
    for (const sel of candidates) {
      const found = $(sel).first()
      if (found.length && (found.text() || '').trim().length > 200) {
        container = found
        break
      }
    }

    const inner = container ? container.html() : null
    if (!inner || !inner.trim()) {
      // Couldn't confidently isolate the article — keep original HTML so
      // the import never silently empties out.
      return html
    }

    return [
      '<!doctype html>',
      '<html><head><meta charset="utf-8">',
      `<title>${escapeHtml(title)}</title>`,
      '</head><body>',
      `<h1>${escapeHtml(title)}</h1>`,
      inner,
      '</body></html>',
    ].join('\n')
  } catch (err) {
    console.error('[v0] extractReadableArticleHtml failed:', err)
    return html
  }
}

function normalizeGoogleSerializedHtml(html: string): string {
  return html
    .replace(/\\u003d/g, '=')
    .replace(/\\u0026/g, '&')
    .replace(/\\u003c/g, '<')
    .replace(/\\u003e/g, '>')
    .replace(/\\u002f/g, '/')
    .replace(/\\\//g, '/')
}

function extractGoogleSlidesPageIds(html: string): string[] {
  const ids = new Set<string>()
  const normalized = normalizeGoogleSerializedHtml(html)
  const patterns = [
    /slide=id\.([A-Za-z0-9_-]+)/g,
    /[?&]pageid=([A-Za-z0-9_-]+)/g,
    /["']pageid["']\s*[:,]\s*["']([A-Za-z0-9_-]+)["']/g,
    /\\?["']pageid\\?["']\s*,\s*\\?["']([A-Za-z0-9_-]+)\\?["']/g,
    /(?:pageid|slide)\s*[=:]\s*["']?([A-Za-z0-9_-]+)/g,
    /\bid\.([A-Za-z0-9_-]+)/g,
  ]

  for (const pattern of patterns) {
    let match: RegExpExecArray | null
    while ((match = pattern.exec(normalized)) !== null) {
      if (match[1]) ids.add(match[1])
    }
  }

  return [...ids].slice(0, GOOGLE_SLIDES_MAX_IMAGES)
}

function extractGoogleSlidesDirectImageUrls(html: string): string[] {
  const urls = new Set<string>()
  const normalized = normalizeGoogleSerializedHtml(html)
  const pattern = /https:\/\/[^"'\\\s<>]*(?:googleusercontent\.com|ggpht\.com|google\.com\/images)[^"'\\\s<>]*/g
  let match: RegExpExecArray | null

  while ((match = pattern.exec(normalized)) !== null) {
    const url = match[0]
      .replace(/&amp;/g, '&')
      .replace(/[),.;]+$/g, '')
    if (!/\.(?:js|css)(?:$|[?#])/i.test(url)) {
      urls.add(url)
    }
  }

  return [...urls].slice(0, GOOGLE_SLIDES_MAX_IMAGES)
}

async function fetchGoogleSlidesPageMetadata(url: string): Promise<{ title: string | null; slideImageUrls: string[] }> {
  const presentationId = extractGoogleSlidesId(url)
  const pageUrls = [
    `https://docs.google.com/presentation/d/${encodeURIComponent(presentationId)}/edit`,
    `https://docs.google.com/presentation/d/${encodeURIComponent(presentationId)}/preview`,
    `https://docs.google.com/presentation/d/${encodeURIComponent(presentationId)}/embed?start=false&loop=false&delayms=3000`,
  ]

  try {
    const responses = await Promise.all(
      pageUrls.map(async (pageUrl) => {
        try {
          const response = await fetch(pageUrl, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (compatible; HTMLDocs/1.0)',
              'Accept': 'text/html,application/xhtml+xml',
            },
            redirect: 'follow',
            signal: AbortSignal.timeout(GOOGLE_SLIDES_EXPORT_TIMEOUT_MS),
          })
          const html = await response.text().catch(() => '')
          if (!response.ok || looksLikeGoogleAccessFailure(html)) return ''
          return html
        } catch {
          return ''
        }
      }),
    )
    const html = responses.filter(Boolean).join('\n')
    if (!html) {
      return { title: null, slideImageUrls: [] }
    }

    const $ = cheerio.load(html)
    const title = $('title').first().text().replace(/\s*-\s*Google Slides\s*$/i, '').trim()
    const exportImageUrls = extractGoogleSlidesPageIds(html).map(
      (pageId) =>
        `https://docs.google.com/presentation/d/${encodeURIComponent(presentationId)}/export/png?id=${encodeURIComponent(presentationId)}&pageid=${encodeURIComponent(pageId)}`,
    )
    const slideImageUrls = [
      ...exportImageUrls,
      ...extractGoogleSlidesDirectImageUrls(html),
    ].filter((imageUrl, index, all) => all.indexOf(imageUrl) === index)
      .slice(0, GOOGLE_SLIDES_MAX_IMAGES)

    console.log(
      `[v0] Google Slides metadata → ${exportImageUrls.length} page images, ${slideImageUrls.length} total image candidates`,
    )

    return { title: title || null, slideImageUrls }
  } catch {
    return { title: null, slideImageUrls: [] }
  }
}

function extractGoogleDocExportTitle(html: string): string {
  const $ = cheerio.load(html)
  return ($('title').first().text() || $('h1').first().text() || 'Google Doc').trim()
}

function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function resolveGoogleDocAssetUrl(value: string, baseUrl: string): string {
  if (!value || /^(data:|https?:|mailto:|tel:|#)/i.test(value)) return value
  try {
    return new URL(value, baseUrl).href
  } catch {
    return value
  }
}

function unwrapGoogleRedirect(href: string): string {
  try {
    const parsed = new URL(href)
    const target = parsed.searchParams.get('q')
    if (parsed.hostname === 'www.google.com' && parsed.pathname === '/url' && target) {
      return target
    }
  } catch {
    // Keep malformed links as-is; they will be harmlessly preserved as texty hrefs.
  }
  return href
}

function cleanGoogleDocExport(html: string, exportUrl: string): { title: string; sourceHtml: string } {
  const $ = cheerio.load(html)
  const title = extractGoogleDocExportTitle(html)

  $('script, style, meta, link, noscript, iframe, object, embed').remove()

  const allowedTags = new Set([
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'p', 'ul', 'ol', 'li', 'blockquote', 'pre', 'code',
    'strong', 'b', 'em', 'i', 'u', 'a',
    'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
    'img', 'figure', 'figcaption', 'br', 'hr', 'div',
  ])
  const allowedAttrs = new Set(['href', 'src', 'alt', 'colspan', 'rowspan'])

  $('*').each((_, el) => {
    const $el = $(el)
    const tagName = el.tagName?.toLowerCase()

    if (tagName && !allowedTags.has(tagName) && tagName !== 'html' && tagName !== 'head' && tagName !== 'body') {
      $el.replaceWith($el.contents())
      return
    }

    for (const attr of Object.keys(el.attribs ?? {})) {
      if (!allowedAttrs.has(attr.toLowerCase())) {
        $el.removeAttr(attr)
      }
    }

    if (tagName === 'a') {
      const href = $el.attr('href')
      if (href) {
        $el.attr('href', unwrapGoogleRedirect(resolveGoogleDocAssetUrl(href, exportUrl)))
      }
    }

    if (tagName === 'img') {
      const src = $el.attr('src')
      if (src) {
        $el.attr('src', resolveGoogleDocAssetUrl(src, exportUrl))
      }
    }
  })

  $('span').each((_, el) => {
    const $el = $(el)
    $el.replaceWith($el.contents())
  })

  $('p, div, li, th, td').each((_, el) => {
    const $el = $(el)
    if (!$el.text().trim() && $el.find('img, br, hr').length === 0) {
      $el.remove()
    }
  })

  const body = $('body').html()?.trim() || $.root().html()?.trim() || ''
  const text = cheerio.load(body).text().replace(/\s+/g, ' ').trim()
  if (!text) {
    throw new Error('The Google Doc did not contain readable text.')
  }
  if (body.length > GOOGLE_DOC_MAX_SOURCE_CHARS) {
    throw new Error('This Google Doc is too large to convert in one import.')
  }

  return { title, sourceHtml: body }
}

function cleanGoogleSlidesExport(
  text: string,
  fallbackTitle?: string | null,
  slideImageUrls: string[] = [],
): { title: string; sourceHtml: string } {
  const normalized = text
    .replace(/\r\n?/g, '\n')
    .replace(/\u000c/g, '\n\n---SLIDE---\n\n')
    .replace(/\u0000/g, '')
    .trim()

  if (!normalized || looksLikeGoogleAccessFailure(normalized)) {
    throw new Error(GOOGLE_SLIDES_PERMISSION_ERROR)
  }

  if (normalized.length > GOOGLE_SLIDES_MAX_SOURCE_CHARS) {
    throw new Error('This Google Slides deck is too large to convert in one import.')
  }

  const slideChunks = normalized
    .split(/\n\s*---SLIDE---\s*\n|\n\s*Slide\s+\d+\s*:?\s*\n/gi)
    .map((chunk) => chunk.trim())
    .filter(Boolean)

  const chunks = slideChunks.length > 0 ? slideChunks : [normalized]
  const firstLine = chunks[0]?.split('\n').map((line) => line.trim()).find(Boolean)
  const title = (fallbackTitle || firstLine || 'Google Slides deck').trim()

  const sections = chunks.map((chunk, index) => {
    const slideImageUrl = slideImageUrls[index]
    const imageHtml = slideImageUrl
      ? [
          '<figure>',
          `<img src="${escapeHtmlText(slideImageUrl)}" alt="Slide ${index + 1} image">`,
          `<figcaption>Slide ${index + 1} visual</figcaption>`,
          '</figure>',
        ].join('\n')
      : ''
    const paragraphs = chunk
      .split(/\n{2,}/)
      .flatMap((block) => {
        const lines = block.split('\n').map((line) => line.trim()).filter(Boolean)
        return lines.length > 1 ? lines : [block.trim()]
      })
      .map((paragraph) => paragraph.trim())
      .filter(Boolean)
      .map((paragraph) => `<p>${escapeHtmlText(paragraph)}</p>`)
      .join('\n')

    return [
      `<section data-slide="${index + 1}">`,
      `<h2>Slide ${index + 1}</h2>`,
      imageHtml,
      paragraphs,
      '</section>',
    ].join('\n')
  }).join('\n')

  const sourceHtml = `<article data-source="google-slides">\n<h1>${escapeHtmlText(title)}</h1>\n${sections}\n</article>`
  const sourceText = cheerio.load(sourceHtml).text().replace(/\s+/g, ' ').trim()
  if (!sourceText) {
    throw new Error('The Google Slides deck did not contain readable text.')
  }

  return { title, sourceHtml }
}

export async function getGoogleDocTitle(url: string): Promise<GoogleDocTitleResult> {
  try {
    const { html } = await fetchGoogleDocExport(url)
    return { ok: true, title: extractGoogleDocExportTitle(html) }
  } catch (error) {
    console.error('[v0] Google Doc title lookup failed:', error)
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Failed to read Google Doc title.',
    }
  }
}

export async function getGoogleSlidesTitle(url: string): Promise<GoogleSlidesTitleResult> {
  try {
    const { title: pageTitle } = await fetchGoogleSlidesPageMetadata(url)
    if (pageTitle) return { ok: true, title: pageTitle }

    const { text } = await fetchGoogleSlidesExport(url)
    const { title } = cleanGoogleSlidesExport(text)
    return { ok: true, title }
  } catch (error) {
    console.error('[v0] Google Slides title lookup failed:', error)
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Failed to read Google Slides title.',
    }
  }
}

function stripMarkdownCodeFence(content: string): string {
  const trimmed = content.trim()
  const match = trimmed.match(/^```(?:html)?\s*([\s\S]*?)\s*```$/i)
  return (match?.[1] ?? trimmed).trim()
}

function validateGeneratedHtml(html: string): string {
  const cleaned = stripMarkdownCodeFence(html)
  const $ = cheerio.load(cleaned)
  const bodyText = $('body').text().replace(/\s+/g, ' ').trim()

  if (!/<html[\s>]/i.test(cleaned) || !$('body').length || !$('style').length || bodyText.length < 20) {
    throw new Error('The AI response was not valid HTML. Please try again.')
  }

  // Strip unsupported tags instead of rejecting the entire response.
  // The LLM prompt already forbids these, but models don't always comply —
  // stripping preserves the rest of the beautified HTML.
  $('script, link[rel="stylesheet"], iframe, object, embed').remove()

  return $.html()
}

function injectTrustedSlideNavigation(html: string): string {
  const script = String.raw`<script data-html-docs-slide-navigation="true">
(function () {
  var slides = Array.prototype.slice.call(document.querySelectorAll('.slide'));
  if (!slides.length) return;

  var counter = document.createElement('div');
  counter.setAttribute('aria-live', 'polite');
  counter.style.cssText = [
    'position:fixed',
    'right:24px',
    'bottom:18px',
    'z-index:2147483647',
    'font:12px/1.2 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace',
    'color:rgba(31,27,22,.58)',
    'background:rgba(250,249,245,.72)',
    'border:1px solid rgba(31,27,22,.12)',
    'border-radius:999px',
    'padding:6px 9px',
    'backdrop-filter:blur(8px)',
    'user-select:none',
    'pointer-events:none'
  ].join(';');
  document.body.appendChild(counter);

  var current = 0;
  function updateCounter() {
    counter.textContent = String(current + 1) + ' / ' + String(slides.length);
  }
  function go(index) {
    current = Math.max(0, Math.min(slides.length - 1, index));
    slides[current].scrollIntoView({ behavior: 'smooth', block: 'start' });
    updateCounter();
  }

  document.addEventListener('keydown', function (event) {
    if (event.defaultPrevented) return;
    var tag = event.target && event.target.tagName ? event.target.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || (event.target && event.target.isContentEditable)) return;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown' || event.key === 'PageDown' || event.key === ' ') {
      event.preventDefault();
      go(current + 1);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp' || event.key === 'PageUp') {
      event.preventDefault();
      go(current - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      go(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      go(slides.length - 1);
    }
  });

  if ('IntersectionObserver' in window) {
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        var index = slides.indexOf(entry.target);
        if (index >= 0) {
          current = index;
          updateCounter();
        }
      });
    }, { threshold: 0.6 });
    slides.forEach(function (slide) { observer.observe(slide); });
  }

  updateCounter();
})();
</script>`

  if (/<\/body\s*>/i.test(html)) {
    return html.replace(/<\/body\s*>/i, `${script}\n</body>`)
  }
  return `${html}\n${script}`
}

function extractOpenAIErrorMessage(details: string): string {
  if (!details.trim()) return ''

  try {
    const parsed = JSON.parse(details) as {
      error?: { message?: unknown; code?: unknown; type?: unknown }
    }
    const message = typeof parsed.error?.message === 'string' ? parsed.error.message : ''
    const code = typeof parsed.error?.code === 'string' ? parsed.error.code : ''
    const type = typeof parsed.error?.type === 'string' ? parsed.error.type : ''
    return [message, code && `code: ${code}`, type && `type: ${type}`]
      .filter(Boolean)
      .join(' ')
  } catch {
    return details.slice(0, 500)
  }
}

type RedesignSourceLabel = 'Google Doc' | 'Google Slides' | 'Pasted document' | 'Existing document' | 'PDF document'

/**
 * Dispatch a beautify request to the chosen model / inference API. Each provider
 * returns the raw generated HTML string (no image restoration — the caller does
 * that). Add a new provider here + in `lib/beautify-providers.ts` to expose it
 * in the Beautify dialog dropdown.
 */
async function callBeautifyModel(
  provider: BeautifyProviderId,
  systemPrompt: string,
  userContent: string,
  sourceLabel: RedesignSourceLabel,
): Promise<string> {
  switch (provider) {
    case 'claude':
      return callClaudeBeautify(systemPrompt, userContent, sourceLabel)
    case 'openinfer':
      return callOpenInferBeautify(systemPrompt, userContent, sourceLabel)
    case 'openai':
    default:
      return callOpenAIBeautify(systemPrompt, userContent, sourceLabel)
  }
}

async function callOpenAIBeautify(
  systemPrompt: string,
  userContent: string,
  sourceLabel: RedesignSourceLabel,
): Promise<string> {
  const model = toOpenRouterModel(
    process.env.OPENROUTER_MODEL?.trim() || process.env.OPENAI_MODEL?.trim() || 'gpt-5.5',
    'openai',
  )
  const response = await fetch(OPENROUTER_CHAT_URL, {
    method: 'POST',
    headers: openrouterHeaders(),
    signal: AbortSignal.timeout(OPENAI_TIMEOUT_MS),
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userContent },
      ],
    }),
  })

  if (!response.ok) {
    const details = await response.text().catch(() => '')
    const openAIError = extractOpenAIErrorMessage(details)
    console.error(`[v0] ${sourceLabel} OpenAI conversion failed:`, response.status, details.slice(0, 1000))
    throw new Error(
      openAIError
        ? `OpenAI conversion failed (${response.status}): ${openAIError}`
        : `OpenAI conversion failed (${response.status}).`,
    )
  }

  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>
  }
  return payload.choices?.[0]?.message?.content ?? ''
}

/**
 * Anthropic Claude through the OpenRouter gateway. Non-streaming here (the
 * caller wants the whole string); the streaming twin lives in `lib/beautify-core.ts`.
 * Model overridable via OPENROUTER_CLAUDE_MODEL, falling back to ANTHROPIC_MODEL.
 *
 * OpenRouter speaks Chat Completions only, so the former native `thinking:
 * { type: 'adaptive' }` becomes `reasoning: { effort: 'high' }` — a budget of
 * min(max_tokens * 0.8, 128000) = 51200, safely under max_tokens. A refusal no
 * longer has a distinct stop_reason and arrives as empty content.
 */
async function callClaudeBeautify(
  systemPrompt: string,
  userContent: string,
  sourceLabel: RedesignSourceLabel,
): Promise<string> {
  const model = toOpenRouterModel(
    process.env.OPENROUTER_CLAUDE_MODEL?.trim() || process.env.ANTHROPIC_MODEL?.trim() || 'claude-opus-4-8',
    'anthropic',
  )
  const response = await fetch(OPENROUTER_CHAT_URL, {
    method: 'POST',
    headers: openrouterHeaders(),
    signal: AbortSignal.timeout(OPENAI_TIMEOUT_MS),
    body: JSON.stringify({
      model,
      // High ceiling so a long document's beautified output isn't truncated mid-doc.
      max_tokens: 64000,
      reasoning: { effort: 'high' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userContent },
      ],
    }),
  })

  if (!response.ok) {
    const details = await response.text().catch(() => '')
    const err = extractOpenAIErrorMessage(details)
    console.error(`[v0] ${sourceLabel} Claude conversion failed:`, response.status, details.slice(0, 1000))
    throw new Error(
      err
        ? `Claude conversion failed (${response.status}): ${err}`
        : `Claude conversion failed (${response.status}).`,
    )
  }

  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>
  }
  return payload.choices?.[0]?.message?.content ?? ''
}

/** Pull the assembled text out of an OpenInfer `response.completed` final object. */
function extractOpenInferText(response: unknown): string {
  const r = response as
    | { output_text?: string; output?: Array<{ content?: Array<{ text?: string }> }> }
    | undefined
  if (!r) return ''
  if (typeof r.output_text === 'string') return r.output_text
  let out = ''
  for (const item of Array.isArray(r.output) ? r.output : []) {
    for (const part of Array.isArray(item?.content) ? item.content : []) {
      if (typeof part?.text === 'string') out += part.text
    }
  }
  return out
}

/**
 * OpenInfer Responses API (`POST /v1/responses`). Streaming is required, so we
 * consume the SSE stream and accumulate `response.output_text.delta` events,
 * falling back to the final `response.completed` object.
 */
async function callOpenInferBeautify(
  systemPrompt: string,
  userContent: string,
  sourceLabel: RedesignSourceLabel,
): Promise<string> {
  const apiKey = process.env.OPENINFER_API_KEY
  if (!apiKey) {
    throw new Error('OPENINFER_API_KEY is not configured.')
  }
  const response = await fetch('https://platform.openinfer.io/v1/responses', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    signal: AbortSignal.timeout(OPENAI_TIMEOUT_MS),
    body: JSON.stringify({
      model: '@oi/beta',
      stream: true,
      instructions: systemPrompt,
      input: userContent,
    }),
  })

  if (!response.ok || !response.body) {
    const details = await response.text().catch(() => '')
    console.error(`[v0] ${sourceLabel} OpenInfer conversion failed:`, response.status, details.slice(0, 1000))
    throw new Error(`OpenInfer conversion failed (${response.status}).`)
  }

  let deltaText = ''
  let completedText = ''
  const consumeEvent = (raw: string) => {
    const dataPayload = raw
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim())
      .join('\n')
    if (!dataPayload || dataPayload === '[DONE]') return
    let evt: { type?: string; delta?: unknown; response?: unknown }
    try {
      evt = JSON.parse(dataPayload)
    } catch {
      return
    }
    if (evt.type === 'response.output_text.delta' && typeof evt.delta === 'string') {
      deltaText += evt.delta
    } else if (evt.type === 'response.completed') {
      completedText = extractOpenInferText(evt.response) || completedText
    }
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let sep: number
    while ((sep = buffer.indexOf('\n\n')) !== -1) {
      consumeEvent(buffer.slice(0, sep))
      buffer = buffer.slice(sep + 2)
    }
  }
  if (buffer.trim()) consumeEvent(buffer)

  return deltaText || completedText
}

async function redesignSourceWithOpenAI(
  sourceHtml: string,
  title: string,
  sourceLabel: RedesignSourceLabel,
  options: {
    template?: BeautifyTemplateId
    instructions?: string
    provider?: BeautifyProviderId
  } = {},
): Promise<string> {
  // ── Image preservation: extract images, replace src with short
  // placeholders so the LLM doesn't drop or mangle long URLs / data URIs.
  const { processedHtml, imageMap, preservationPrompt } =
    extractAndReplaceImages(sourceHtml)

  const selectedTemplate = getBeautifyTemplate(options.template ?? 'auto')
  const templateMode = selectedTemplate.id === 'auto'
    ? [
        'Template mode: Auto.',
        'Infer the document purpose and apply exactly one pattern from the list below.',
      ].join('\n')
    : [
        `Template mode: ${selectedTemplate.label}.`,
        `Apply this selected pattern unless it would clearly corrupt the source: ${selectedTemplate.prompt}`,
        'If the selected pattern is fundamentally incompatible with the source, use the closest polished readable-document structure and preserve all facts.',
      ].join('\n')
  const additionalInstructions = options.instructions?.trim()

  const systemPrompt = [
    'You convert exported Google Docs, Google Slides, and pasted document content into polished, editable, standalone HTML documents.',
    'You also transform existing editable HTML documents into newly polished, editable, standalone HTML documents.',
    'First infer the document type from the source content unless an explicit template mode is provided, then apply exactly one of the prescriptive HTML artifact patterns below. Do not freestyle a generic theme. The pattern determines both the structural sections and the visual register.',
    templateMode,
    additionalInstructions
      ? `User extra instructions, lower priority than factual preservation and safety: ${additionalInstructions}`
      : '',
    'Core principle: HTML should make the document spatial and scannable, not just prettier markdown. Use purpose-built structure — side-by-side comparisons, timelines, annotated sections, dashboards, diagrams, cards, tables, status chips, callouts, compact navigation — when they help the reader understand the work faster than a linear scroll. If you would default to a bulleted list, ask whether a small table or two-column layout would read better.',
    ...DESIGN_SYSTEM,
    ...BEAUTIFY_TEMPLATES.filter((template) => template.id !== 'auto').map((template) => template.prompt),
    'For Google Slides sources, preserve any provided slide screenshot images in the generated HTML. Treat them as source visuals, not decoration. You may crop with object-fit, use them as a side panel, figure, or quiet full-slide backdrop with readable overlays, but do not drop them unless an image URL is broken or duplicates the same slide visual. If the slide screenshot already contains most of the information, pair it with minimal extracted text rather than duplicating everything.',
    'For slide-deck outputs, emulate the quality bar of a hand-authored editorial HTML deck: CSS design tokens, full-screen sections, scroll snapping, large type, restrained palette, no card-heavy report layout, and no document-style table of contents. Since scripts are forbidden, do not add keyboard navigation JS; make the deck presentable via normal scrolling and browser presentation/full-screen mode.',
    'Use inline SVG diagrams only when they clarify existing content. CSS-only charts and progress bars are allowed when numbers or statuses exist in the source. Hand-author the SVG — no auto-generated chart aesthetics, no library look. Do not add fake metrics, fabricated trend lines, invented timelines, or visuals the source does not support.',
    'Render the document title exactly once. If the first source heading matches or substantially duplicates the document title, use it as the page title and do not repeat it as the first section heading. Start the body sections with the next meaningful heading.',
    'Preserve wording, meaning, links, images, tables, and factual claims from the source. Do not invent facts, numbers, people, dates, decisions, action items, or sections that are not in the document. If the source is sparse, the output is sparse — an honest one-pager beats a padded report.',
    'Return only complete valid HTML with <!doctype html>, <html>, <head>, an embedded <style>, and <body>. No markdown fences, no commentary, no scripts, no external CSS, no external JS, no tracking pixels, no remote font imports.',
    // Image preservation instructions — appended only when images exist
    preservationPrompt,
  ].filter(Boolean).join('\n')

  const userContent = [
    `Source type: ${sourceLabel}`,
    `Document title: ${title}`,
    '',
    `Cleaned ${sourceLabel} source:`,
    processedHtml,
  ].join('\n')

  // Route to the selected model / inference API. Each provider returns the raw
  // generated HTML string; image restoration below is provider-agnostic.
  const provider = options.provider ?? DEFAULT_BEAUTIFY_PROVIDER
  const content = await callBeautifyModel(provider, systemPrompt, userContent, sourceLabel)
  if (!content) {
    throw new Error('The AI response was empty. Please try again.')
  }

  // ── Image restoration: swap placeholders back to original URLs,
  // then safety-net any images the LLM still dropped.
  let result = validateGeneratedHtml(content)
  if (imageMap.size > 0) {
    result = restoreImages(result, imageMap)
    result = ensureAllImagesPresent(result, imageMap)
  }

  return result
}

function googleImportErrorMessage(sourceLabel: 'Google Doc' | 'Google Slides', error: unknown): string {
  const sourceName = sourceLabel === 'Google Doc' ? 'Google Doc' : 'Google Slides deck'
  if (error instanceof DOMException && error.name === 'TimeoutError') {
    return `${sourceName} conversion timed out. Try again with a shorter source, or split it into sections.`
  }
  if (error instanceof Error) {
    if (error.name === 'AbortError' || error.message.toLowerCase().includes('timeout')) {
      return `${sourceName} conversion timed out. Try again with a shorter source, or split it into sections.`
    }
    return error.message
  }
  return `Failed to import ${sourceName}.`
}

/**
 * Convert a public Google Docs share link into a polished imported HTML doc.
 *
 * V1 intentionally uses share-link export only: no OAuth, Drive picker, or
 * background job. If any fetch/conversion step fails, no document is created.
 */
export async function importGoogleDoc(
  url: string,
  customTitle?: string,
  folderId?: string | null,
  workspaceId?: string | null,
): Promise<GoogleDocImportResult> {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) throw new Error(AI_IMPORT_AUTH_ERROR)

    const { exportUrl, html } = await fetchGoogleDocExport(url)
    const { title: exportedTitle, sourceHtml } = cleanGoogleDocExport(html, exportUrl)
    const title = customTitle?.trim() || exportedTitle
    const redesignedHtml = await redesignSourceWithOpenAI(sourceHtml, title, 'Google Doc')
    const document = await importDocument(redesignedHtml, title, 'google-doc', folderId, workspaceId)

    return { ok: true, document: document as Document }
  } catch (error) {
    console.error('[v0] Google Doc import failed:', error)
    return {
      ok: false,
      error: googleImportErrorMessage('Google Doc', error),
    }
  }
}

/**
 * Convert a public Google Slides share link into a polished imported HTML doc.
 *
 * Google Slides does not expose the same clean HTML export as Google Docs, so
 * V1 uses the public text export as source material and lets the redesign step
 * turn the deck sequence into a web-native editable document.
 */
export async function importGoogleSlides(
  url: string,
  customTitle?: string,
  folderId?: string | null,
  workspaceId?: string | null,
): Promise<GoogleSlidesImportResult> {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) throw new Error(AI_IMPORT_AUTH_ERROR)

    const [{ text }, metadata] = await Promise.all([
      fetchGoogleSlidesExport(url),
      fetchGoogleSlidesPageMetadata(url),
    ])
    const { title: exportedTitle, sourceHtml } = cleanGoogleSlidesExport(
      text,
      metadata.title,
      metadata.slideImageUrls,
    )
    const title = customTitle?.trim() || exportedTitle
    const redesignedHtml = await redesignSourceWithOpenAI(sourceHtml, title, 'Google Slides')
    const slideDeckHtml = injectTrustedSlideNavigation(redesignedHtml)
    const document = await importDocument(slideDeckHtml, title, 'google-slides', folderId, workspaceId)

    return { ok: true, document: document as Document }
  } catch (error) {
    console.error('[v0] Google Slides import failed:', error)
    return {
      ok: false,
      error: googleImportErrorMessage('Google Slides', error),
    }
  }
}

// PDF imports go through the AI redesign pipeline. The byte cap protects the
// server-action body limit (see next.config.mjs serverActions.bodySizeLimit);
// the char cap keeps the assembled source inside the model's context window.
const PDF_IMPORT_MAX_BYTES = 25 * 1024 * 1024
const PDF_MAX_SOURCE_CHARS = 90_000

type PdfImportResult =
  | { ok: true; document: Document }
  | { ok: false; error: string }

type SignedUploadResult =
  | { ok: true; signedUrl: string; token: string; path: string }
  | { ok: false; error: string }

type SignedDocumentFileUploadResult =
  | {
      ok: true
      signedUrl: string
      token: string
      path: string
      bucket: string
      documentType: NativeDocumentType
    }
  | { ok: false; error: string }

/**
 * Return a signed upload URL that lets the browser push a PDF directly to
 * Supabase Storage — bypassing the Vercel 4.5 MB serverless body-size limit.
 *
 * The client calls this first, uploads the file to the returned URL, then
 * calls importPdfDocument with just the `storagePath`.
 */
export async function getSignedPdfUploadUrl(
  fileName: string,
): Promise<SignedUploadResult> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { ok: false, error: 'Sign in to import documents' }

  const safeName = (fileName || 'upload.pdf')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 100)
  const path = `pdf-uploads/${user.id}/${randomUUID()}-${safeName}`

  const admin = createAdminClient()
  const { data, error } = await admin.storage
    .from('doc-images')
    .createSignedUploadUrl(path)
  if (error) {
    console.error('[getSignedPdfUploadUrl] error:', error)
    return { ok: false, error: error.message }
  }
  return { ok: true, signedUrl: data.signedUrl, token: data.token, path }
}

/**
 * Create a direct-to-Storage upload URL for a native PDF/audio/video file.
 * The browser uploads bytes directly so large media never crosses a Next.js
 * Server Action or the hosting provider's request-body limit.
 */
export async function getSignedDocumentFileUploadUrl(
  fileName: string,
  mimeType: string,
  sizeBytes: number,
): Promise<SignedDocumentFileUploadResult> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { ok: false, error: 'Sign in to import files' }

  const documentType = detectNativeDocumentType(fileName, mimeType)
  if (!documentType) {
    return { ok: false, error: 'Use a PDF, MP3, MP4, or another browser-playable audio/video file.' }
  }
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    return { ok: false, error: 'The selected file is empty.' }
  }
  if (sizeBytes > MAX_NATIVE_DOCUMENT_BYTES) {
    return { ok: false, error: 'Native files can be up to 50 MB.' }
  }

  const fallbackName = documentType === 'pdf'
    ? 'upload.pdf'
    : documentType === 'audio'
      ? 'upload.mp3'
      : 'upload.mp4'
  const safeName = (fileName || fallbackName)
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 140)
  const path = `${documentType}/${user.id}/${randomUUID()}-${safeName}`

  const admin = createAdminClient()
  const { data, error } = await admin.storage
    .from(DOCUMENT_FILES_BUCKET)
    .createSignedUploadUrl(path)
  if (error) {
    console.error('[getSignedDocumentFileUploadUrl] error:', error)
    return {
      ok: false,
      error: /bucket/i.test(error.message)
        ? 'Native file storage is not configured. Apply scripts/sql/document_native_files.sql.'
        : error.message,
    }
  }
  return {
    ok: true,
    signedUrl: data.signedUrl,
    token: data.token,
    path,
    bucket: DOCUMENT_FILES_BUCKET,
    documentType,
  }
}

/**
 * Extract plain text from a PDF already uploaded to Storage, WITHOUT creating
 * a document. Used by the /convert page's upload option so the extracted text
 * can be fed into the convert flow (the user then picks beautify / native /
 * custom). Distinct from importPdfDocument, which runs the full vision/AI
 * import and creates a doc.
 */
export async function extractPdfText(
  storagePath: string,
): Promise<{ ok: true; text: string; title: string } | { ok: false; error: string }> {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { ok: false, error: AI_IMPORT_AUTH_ERROR }
    if (!storagePath) return { ok: false, error: 'No storage path provided.' }

    const admin = createAdminClient()
    const { data: blob, error: dlError } = await admin.storage
      .from('doc-images')
      .download(storagePath)
    if (dlError || !blob) {
      return { ok: false, error: 'Could not retrieve uploaded PDF from storage.' }
    }
    const data = new Uint8Array(await blob.arrayBuffer())
    if (data.byteLength === 0) return { ok: false, error: 'The PDF file is empty.' }
    if (data.byteLength > PDF_IMPORT_MAX_BYTES) {
      return {
        ok: false,
        error: `This PDF is too large. The limit is ${Math.round(PDF_IMPORT_MAX_BYTES / 1024 / 1024)}MB.`,
      }
    }

    let extracted
    try {
      extracted = await extractPdf(data)
    } catch {
      return {
        ok: false,
        error: 'Could not read this PDF. It may be corrupt or password-protected.',
      }
    }

    const text = extracted.pages
      .map((p) => p.paragraphs.join('\n'))
      .join('\n\n')
      .trim()
    if (!text) {
      return {
        ok: false,
        error:
          'No selectable text found in this PDF (scanned or image-only PDFs are not supported here).',
      }
    }

    const title =
      storagePath.split('/').pop()?.replace(/^[a-f0-9-]+-/, '').replace(/\.pdf$/i, '') ||
      'PDF document'
    return { ok: true, text, title }
  } catch (e) {
    return { ok: false, error: (e as Error).message ?? 'PDF extraction failed.' }
  }
}

/**
 * Convert a presentation into a prettified slide deck (or a readable
 * document) and create an editable doc from it.
 *
 * Inputs: pasted outline/content, a Google Slides link, a slide-export PDF,
 * or a PowerPoint .pptx (uploaded to Storage first via getSignedPdfUploadUrl).
 * Each is reduced to a plain source HTML outline, then run through the same
 * AI redesign used by beautify — with the `slide-deck` template for slide
 * output (plus injected keyboard slide navigation) or `readable-document`
 * for document output.
 *
 * v1 note: PDF and PPTX are read as TEXT (titles + body lines per slide);
 * images/charts/exact layout are reconstructed by the LLM, not preserved.
 */
export async function convertToSlides(input: {
  kind: 'paste' | 'pdf' | 'pptx' | 'google-slides'
  outputFormat: 'slides' | 'document'
  content?: string
  storagePath?: string
  url?: string
  title?: string
}): Promise<{ ok: true; documentId: string } | { ok: false; error: string }> {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { ok: false, error: AI_IMPORT_AUTH_ERROR }

    let sourceHtml = ''
    let title = input.title?.trim() || ''
    let sourceLabel: RedesignSourceLabel = 'Google Slides'

    if (input.kind === 'paste') {
      const content = (input.content ?? '').trim()
      if (!content) return { ok: false, error: 'Paste some content first.' }
      title = title || 'Presentation'
      sourceHtml = /<[a-z][\s\S]*>/i.test(content)
        ? content
        : plainTextToHtml(content, title)
      sourceLabel = 'Pasted document'
    } else if (input.kind === 'google-slides') {
      if (!input.url?.trim()) return { ok: false, error: 'Provide a Google Slides link.' }
      const [{ text }, metadata] = await Promise.all([
        fetchGoogleSlidesExport(input.url),
        fetchGoogleSlidesPageMetadata(input.url),
      ])
      const cleaned = cleanGoogleSlidesExport(text, metadata.title, metadata.slideImageUrls)
      sourceHtml = cleaned.sourceHtml
      title = title || cleaned.title
      sourceLabel = 'Google Slides'
    } else if (input.kind === 'pdf' || input.kind === 'pptx') {
      if (!input.storagePath) return { ok: false, error: 'No uploaded file found.' }
      const admin = createAdminClient()
      const { data: blob, error: dlErr } = await admin.storage
        .from('doc-images')
        .download(input.storagePath)
      if (dlErr || !blob) return { ok: false, error: 'Could not retrieve the uploaded file.' }
      const bytes = new Uint8Array(await blob.arrayBuffer())
      if (bytes.byteLength === 0) return { ok: false, error: 'The uploaded file is empty.' }
      const fname = input.storagePath.split('/').pop()?.replace(/^[a-f0-9-]+-/, '') || ''

      if (input.kind === 'pdf') {
        if (bytes.byteLength > PDF_IMPORT_MAX_BYTES) {
          return {
            ok: false,
            error: `This PDF is too large. The limit is ${Math.round(PDF_IMPORT_MAX_BYTES / 1024 / 1024)}MB.`,
          }
        }
        let extracted
        try {
          extracted = await extractPdf(bytes)
        } catch {
          return { ok: false, error: 'Could not read this PDF.' }
        }
        const sections = extracted.pages
          .map((p, i) => {
            const body = p.paragraphs.map((t) => `<p>${esc(t)}</p>`).join('')
            return `<section><h2>Slide ${i + 1}</h2>${body}</section>`
          })
          .join('\n')
        if (!extracted.pages.some((p) => p.paragraphs.length > 0)) {
          return {
            ok: false,
            error: 'No selectable text found in this PDF (scanned/image-only PDFs are not supported here).',
          }
        }
        sourceHtml = `<div>${sections}</div>`
        title = title || fname.replace(/\.pdf$/i, '') || 'Presentation'
        sourceLabel = 'PDF document'
      } else {
        let deck
        try {
          deck = await extractPptx(bytes)
        } catch {
          return { ok: false, error: 'Could not read this PowerPoint file.' }
        }
        if (!deck.slides.length || !deck.slides.some((s) => s.title || s.body.length)) {
          return { ok: false, error: 'No text was found in this PowerPoint file.' }
        }
        const sections = deck.slides
          .map((s) => {
            const head = `<h2>${esc(s.title || `Slide ${s.index}`)}</h2>`
            const body = s.body.map((t) => `<p>${esc(t)}</p>`).join('')
            return `<section>${head}${body}</section>`
          })
          .join('\n')
        sourceHtml = `<div>${sections}</div>`
        title = title || deck.title || fname.replace(/\.pptx$/i, '') || 'Presentation'
        sourceLabel = 'Google Slides'
      }
    } else {
      return { ok: false, error: 'Unsupported input.' }
    }

    const template: BeautifyTemplateId =
      input.outputFormat === 'slides' ? 'slide-deck' : 'readable-document'
    const redesigned = await redesignSourceWithOpenAI(sourceHtml, title, sourceLabel, {
      template,
    })
    const finalHtml =
      input.outputFormat === 'slides'
        ? injectTrustedSlideNavigation(redesigned)
        : redesigned

    // 'google-slides' source lets the slide-nav inline <script> survive
    // parseHtml's sanitizer; 'paste' is fine for the document path.
    const importSrc: ImportSource =
      input.outputFormat === 'slides' ? 'google-slides' : 'paste'
    const doc = await importDocument(finalHtml, title, importSrc)
    return { ok: true, documentId: doc.id }
  } catch (e) {
    console.error('[convertToSlides] error:', e)
    return { ok: false, error: (e as Error).message ?? 'Conversion failed.' }
  }
}

/**
 * Convert an uploaded PDF — typically an academic paper — into a polished,
 * editable HTML doc.
 *
 * Pipeline: parse the PDF server-side (lib/pdf/extract.ts) into per-page text
 * plus embedded figures, host each figure in the doc-images bucket, assemble a
 * plain source HTML document that references them, then hand that to the same
 * AI redesign + importDocument pipeline the Google Docs import uses. The
 * redesign step is told the source is academic so it keeps the abstract,
 * numbered sections, in-text citations, and reference list intact.
 *
 * Requires a signed-in user: the redesign step has real AI cost and figure
 * hosting needs an authenticated upload — same gate as the Google import.
 *
 * Accepts either:
 *  - `FormData` with a `file` entry (legacy path, limited to ~4.5 MB by Vercel)
 *  - `{ storagePath: string; title?: string }` after the client uploaded the
 *    PDF to Supabase Storage via a signed URL from getSignedPdfUploadUrl()
 */
export async function importPdfDocument(
  input: FormData | { storagePath: string; title?: string },
  folderId?: string | null,
  workspaceId?: string | null,
): Promise<PdfImportResult> {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) throw new Error(AI_IMPORT_AUTH_ERROR)

    let data: Uint8Array
    let rawTitle: string | undefined
    let fileName: string

    if (input instanceof FormData) {
      // Legacy FormData path (works for small PDFs under ~4.5 MB)
      const file = input.get('file')
      if (!(file instanceof File)) throw new Error('No PDF file was provided.')
      if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) {
        throw new Error('That file is not a PDF.')
      }
      if (file.size === 0) throw new Error('The PDF file is empty.')
      if (file.size > PDF_IMPORT_MAX_BYTES) {
        throw new Error(
          `This PDF is too large. The limit is ${Math.round(PDF_IMPORT_MAX_BYTES / 1024 / 1024)}MB.`,
        )
      }
      rawTitle = (input.get('title') as string | null)?.trim() || undefined
      fileName = file.name
      data = new Uint8Array(await file.arrayBuffer())
    } else {
      // Storage-path mode: PDF was uploaded directly to Supabase Storage
      const { storagePath, title: inputTitle } = input
      if (!storagePath) throw new Error('No storage path provided.')
      rawTitle = inputTitle?.trim() || undefined
      fileName = storagePath.split('/').pop() || 'upload.pdf'

      const admin = createAdminClient()
      const { data: blob, error: dlError } = await admin.storage
        .from('doc-images')
        .download(storagePath)
      if (dlError || !blob) {
        console.error('[pdf] Storage download failed:', dlError)
        throw new Error('Could not retrieve uploaded PDF from storage.')
      }
      data = new Uint8Array(await blob.arrayBuffer())

      if (data.byteLength === 0) throw new Error('The PDF file is empty.')
      if (data.byteLength > PDF_IMPORT_MAX_BYTES) {
        throw new Error(
          `This PDF is too large. The limit is ${Math.round(PDF_IMPORT_MAX_BYTES / 1024 / 1024)}MB.`,
        )
      }
    }

    // --- Try the new vision pipeline first ---
    // It renders pages to images and uses GPT-4o vision for faithful
    // HTML reproduction.  Falls back to the legacy text-extraction
    // pipeline if vision is unavailable (e.g. @napi-rs/canvas missing).
    try {
      console.log('[pdf] Attempting vision pipeline for', fileName, `(${(data.byteLength / 1024 / 1024).toFixed(1)} MB)`)
      const result = await visionPdfPipeline(data, {
        customTitle: rawTitle || fileName.replace(/\.pdf$/i, '').trim(),
        uploadImage: async (png) => uploadImportImage(png),
        onProgress: (step, detail) => {
          console.log(`[pdf-vision] ${step}: ${detail ?? ''}`)
        },
      })

      console.log(`[pdf] Vision pipeline complete: ${result.visionPages} vision, ${result.fallbackPages} fallback, ${result.totalPages} total`)

      const document = await importDocument(result.html, result.title, 'pdf', folderId, workspaceId)
      return { ok: true, document: document as Document }
    } catch (visionError) {
      // If the vision pipeline fails entirely, fall through to legacy
      console.warn('[pdf] Vision pipeline failed, falling back to legacy text pipeline:', visionError)
    }

    // --- Legacy fallback: text extraction + AI redesign ---
    let extracted
    try {
      extracted = await extractPdf(data)
    } catch (error) {
      console.error('[v0] PDF parse failed:', error)
      throw new Error('Could not read this PDF. It may be corrupt or password-protected.')
    }

    const hasText = extracted.pages.some((page) => page.paragraphs.length > 0)
    const hasImages = extracted.pages.some((page) => page.images.length > 0)
    if (!hasText && !hasImages) {
      throw new Error(
        'No selectable text was found in this PDF. Scanned or image-only PDFs are not supported yet.',
      )
    }

    const title =
      rawTitle ||
      extracted.title ||
      fileName.replace(/\.pdf$/i, '').trim() ||
      'Imported PDF'

    const allImages = extracted.pages.flatMap((page) => page.images)
    const urlByImage = new Map<ExtractedImage, string>()
    const uploads = await Promise.all(
      allImages.map(async (image) => {
        try {
          const result = await uploadImportImage(image.png)
          return result.ok ? { image, url: result.url } : null
        } catch (error) {
          console.error('[v0] PDF figure upload failed:', error)
          return null
        }
      }),
    )
    for (const upload of uploads) {
      if (upload) urlByImage.set(upload.image, upload.url)
    }

    const sourceHtml = buildPdfSourceHtml(title, extracted.pages, urlByImage)
    const redesignedHtml = await redesignSourceWithOpenAI(sourceHtml, title, 'PDF document', {
      instructions:
        'The source is a PDF, most likely an academic paper or report. Preserve the scholarly structure: the title, any authors and affiliations, the abstract, numbered section headings, body prose, tables, figure captions, and the complete reference or bibliography list. Keep in-text citations and numeric data verbatim. Treat each <figure> image as a paper figure and keep it near its caption. Do not summarise, shorten, or drop the references.',
    })
    const document = await importDocument(redesignedHtml, title, 'pdf', folderId, workspaceId)
    return { ok: true, document: document as Document }
  } catch (error) {
    console.error('[v0] PDF import failed:', error)
    // Detect timeout errors specifically so the user gets actionable advice.
    const isTimeout =
      error instanceof DOMException && error.name === 'TimeoutError' ||
      error instanceof Error && (
        error.name === 'AbortError' ||
        error.message.toLowerCase().includes('timeout') ||
        error.message.toLowerCase().includes('timed out') ||
        error.message.toLowerCase().includes('504') ||
        error.message.toLowerCase().includes('function invocation')
      )
    if (isTimeout) {
      return {
        ok: false,
        error: 'PDF conversion timed out — this document is too large or complex for the current pipeline. Try a shorter PDF, or split it into sections.',
      }
    }
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Failed to import this PDF.',
    }
  }
}

/**
 * Assemble a plain HTML source document from extracted PDF pages. The AI
 * redesign step turns this into the final polished doc — this just needs to
 * carry the text and figure URLs in reading order, capped so the source stays
 * inside the model context window.
 */
function buildPdfSourceHtml(
  title: string,
  pages: ExtractedPage[],
  urlByImage: Map<ExtractedImage, string>,
): string {
  const esc = (value: string) =>
    value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const parts: string[] = []
  let charCount = 0
  let truncated = false

  for (const page of pages) {
    if (truncated) break
    for (const paragraph of page.paragraphs) {
      if (charCount >= PDF_MAX_SOURCE_CHARS) {
        truncated = true
        break
      }
      parts.push(`<p>${esc(paragraph)}</p>`)
      charCount += paragraph.length
    }
    for (const image of page.images) {
      const url = urlByImage.get(image)
      if (url) {
        parts.push(
          `<figure><img src="${esc(url)}" width="${image.width}" height="${image.height}" alt="Figure from page ${image.page}"></figure>`,
        )
      }
    }
  }
  if (truncated) {
    parts.push('<p>[The remainder of this PDF was truncated during import.]</p>')
  }

  return [
    '<!doctype html>',
    '<html><head><meta charset="utf-8">',
    `<title>${esc(title)}</title>`,
    '</head><body>',
    `<h1>${esc(title)}</h1>`,
    parts.join('\n'),
    '</body></html>',
  ].join('\n')
}

export async function importFromLink(
  url: string,
  customTitle?: string,
  folderId?: string | null,
  workspaceId?: string | null,
): Promise<LinkImportResult> {
  try {
    const detectedType = detectLinkImportType(url)

    if (detectedType === 'google-doc') {
      const result = await importGoogleDoc(url, customTitle, folderId, workspaceId)
      if (!result.ok) return result
      return { ok: true, document: result.document, detectedType }
    }

    if (detectedType === 'google-slides') {
      const result = await importGoogleSlides(url, customTitle, folderId, workspaceId)
      if (!result.ok) return result
      return { ok: true, document: result.document, detectedType }
    }

    const { html, title } = await fetchWebPageHtml(url)
    // HTML-Docs /site pages are self-contained authored artifacts, not
    // articles wrapped in third-party site chrome. Preserve their CSS, SVGs,
    // hero, and navigation; parseHtml still applies the URL-import sanitizer
    // below, including removal of inline scripts. Other sites retain readable
    // article extraction for wiki/news-style imports.
    const cleaned = shouldPreserveFullLinkedHtml(url)
      ? html
      : extractReadableArticleHtml(html, customTitle?.trim() || title)
    const document = await importDocument(cleaned, customTitle?.trim() || title, 'url', folderId, workspaceId)
    return { ok: true, document: document as Document, detectedType }
  } catch (error) {
    console.error('[v0] Link import failed:', error)
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Failed to import this link.',
    }
  }
}

// Append a CSS declaration to an element's inline style attribute, merging
// with whatever's already there (so we don't blow away author styles).
// appendInlineStyle and stripCommentHighlights moved to
// @html-docs/editor/mutations (the engine needs them); stripCommentHighlights
// is re-imported above because the save/read paths here still strip marks.

/**
 * Import HTML and create a new document
 * If user is not logged in, redirects to editor without saving
 */
export async function importDocument(
  rawHtml: string,
  customTitle?: string,
  source?: ImportSource,
  folderId?: string | null,
  workspaceId?: string | null,
  sourceFormat: DocumentSourceFormat = 'html',
) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    // Authentication still comes from the request-scoped client, but document
    // creation must use the trusted server client. Production enables RLS on
    // documents/editable_regions, so writing through the session client makes
    // both anonymous HTML imports and some signed-in imports fail before the
    // document can be created.
    const admin = createAdminClient()
    await assertWorkspaceDocumentTarget(admin, workspaceId, user)

    if (sourceFormat === 'markdown') {
      if (!user) {
        throw new Error('Sign in to import and edit Markdown files.')
      }
      const sourceMarkdown = rawHtml.replace(/^\uFEFF/, '')
      const title =
        customTitle?.trim() || markdownDocumentTitle(sourceMarkdown, 'Untitled')
      const content = markdownToStructuredContent(sourceMarkdown)
      const { data: document, error: docError, droppedColumns } =
        await insertRowWithFallback<Document>(
          admin,
          'documents',
          {
            owner_id: user.id,
            title,
            html_content: '',
            visibility: 'private',
            is_blank: false,
            editor_engine: 'structured',
            source: source || 'upload',
            source_format: 'markdown',
            source_markdown: sourceMarkdown,
            markdown_dialect: 'gfm',
            ...(folderId ? { folder_id: folderId } : {}),
            ...(workspaceId ? { workspace_id: workspaceId } : {}),
          },
          ['source', 'source_format', 'source_markdown', 'markdown_dialect'],
        )

      if (docError || !document) {
        console.error('[markdown] document insert error:', docError)
        throw docError ?? new Error('Failed to create Markdown document.')
      }
      if (
        droppedColumns.includes('source_format') ||
        droppedColumns.includes('source_markdown')
      ) {
        await admin.from('documents').delete().eq('id', document.id)
        throw new Error(
          'Markdown storage is not available yet. Apply scripts/sql/documents_markdown.sql and retry.',
        )
      }

      try {
        await createInitialStructuredProjection({
          documentId: document.id,
          title,
          content,
          admin,
        })
      } catch (projectionError) {
        await admin.from('documents').delete().eq('id', document.id)
        console.error('[markdown] initial projection error:', projectionError)
        throw projectionError
      }

      console.log(`[markdown] importDocument → doc ${document.id}`)
      return {
        ...document,
        editor_engine: 'structured',
        source_format: 'markdown',
        source_markdown: sourceMarkdown,
        markdown_dialect: 'gfm',
      } as Document
    }

    const isPlainTextPaste = source === 'paste' && !looksLikeHtmlMarkup(rawHtml)
    if (isPlainTextPaste && !user) {
      throw new Error(AI_IMPORT_AUTH_ERROR)
    }

    const title = customTitle || (isPlainTextPaste ? plainTextTitle(rawHtml) : extractTitle(rawHtml))
    let importHtml = rawHtml
    let usedPlainTextFallback = false

    if (isPlainTextPaste) {
      if (rawHtml.length > PASTED_DOCUMENT_MAX_SOURCE_CHARS) {
        throw new Error('This pasted document is too large to convert in one import.')
      }

      const sourceHtml = plainTextToHtml(rawHtml, title)
      try {
        importHtml = await redesignSourceWithOpenAI(sourceHtml, title, 'Pasted document')
      } catch (error) {
        console.error('[v0] Pasted document AI conversion failed; using plain import fallback:', error)
        importHtml = sourceHtml
        usedPlainTextFallback = true
      }
    }

    // Mermaid CDN script is allowlisted — renders client-side in the viewer.

    // Replace Tailwind CDN <script> with a precompiled <style> block before
    // parsing — shadow DOM is invisible to the CDN's runtime class scanner,
    // so without this the imported doc loses every Tailwind utility.
    const preparedHtml = await precompileTailwindForHtml(importHtml)

    let { shellHtml, regions } = parseHtml(preparedHtml, {
      // Preserve inline <script> blocks for user-supplied HTML (paste/upload)
      // and for Google Slides, where we inject a fixed trusted navigation
      // script after rejecting any model-authored scripts. URL-fetched HTML
      // comes from arbitrary third-party sites so we keep inline scripts
      // stripped there.
      allowInlineScripts: source === 'upload' || source === 'paste' || source === 'google-slides',
      // Preserve IDs emitted by agents/desktop round-trips so reimports do
      // not orphan region-key comments.
      recollectExistingRegions: true,
    })

    // Script-generated docs (SPAs) yield ~zero regions because their content
    // lives in JS. Render them headless and re-parse the rendered DOM so edit
    // and comment work. Non-destructive: the original is kept in source_html.
    let sourceHtml: string | null = null
    if (isSpaCandidate(shellHtml, regions)) {
      const snapshot = await snapshotSpaHtml(preparedHtml)
      if (snapshot) {
        sourceHtml = preparedHtml
        const reParsed = parseHtml(snapshot, {
          allowInlineScripts: false,
          recollectExistingRegions: true,
        })
        shellHtml = reParsed.shellHtml
        regions = reParsed.regions
      }
    }

    // Create the document (with or without owner).
    const {
      data: document,
      error: docError,
      droppedColumns,
    } = await insertRowWithFallback<Document>(
      admin,
      'documents',
      {
        owner_id: user?.id || null,
        title,
        html_content: shellHtml,
        visibility: user ? 'private' : 'unlisted', // Anonymous docs are unlisted by default
        is_blank: usedPlainTextFallback,
        // Only reference the column when a snapshot occurred, so docs without
        // scripts never depend on the (possibly lagging) migration.
        ...(sourceHtml ? { source_html: sourceHtml } : {}),
        source_artifact_html: importHtml,
        source_html_sha256: hashSourceHtml(importHtml),
        source: source || 'unknown',
        ...(folderId ? { folder_id: folderId } : {}),
        ...(workspaceId ? { workspace_id: workspaceId } : {}),
      },
      ['source', 'source_html', 'source_artifact_html', 'source_html_sha256'],
    )
    
    if (docError || !document) {
      console.error('[v0] Document insert error:', docError)
      throw docError ?? new Error('Failed to create imported document.')
    }
    if (droppedColumns.length > 0) {
      console.warn(
        `[v0] documents is missing preservation column(s): ${droppedColumns.join(', ')}`,
      )
    }
    
    // Create editable regions
    const regionInserts = Object.entries(regions).map(([regionKey, content]) => ({
      document_id: document.id,
      region_key: regionKey,
      content,
    }))
    
    if (regionInserts.length > 0) {
      try {
        await insertRegionsBatched(admin, regionInserts)
      } catch (regionsError) {
        console.error('[v0] Regions insert error:', regionsError)
        // A shell whose placeholders have no rows is not a usable document.
        // Roll back the just-created parent instead of returning a partially
        // imported artifact that cannot be edited or reviewed.
        await admin
          .from('documents')
          .delete()
          .eq('id', document.id)
        throw regionsError
      }
    }

    let regionYjsEnabled = false
    // Runtime-generated SPAs remain entirely on legacy sync: editing their
    // rendered snapshot cannot safely rewrite application source. Static
    // imported HTML receives additive Yjs backing for eligible text regions.
    if (!sourceHtml) {
      try {
        regionYjsEnabled = Boolean(
          await initializeRegionYjsDocument({
            admin,
            documentId: document.id,
            regions,
          }),
        )
      } catch (error) {
        console.error(
          '[region-yjs] import initialization failed; keeping legacy sync:',
          error,
        )
      }
    }

    console.log(
      `[v0] importDocument → doc ${document.id}, ${regionInserts.length} regions, html ${shellHtml.length} bytes`,
    )

    return {
      ...document,
      region_sync_engine: regionYjsEnabled ? 'yjs' : 'legacy',
    }
  } catch (error) {
    console.error('[v0] Import document error:', error)
    throw error
  }
}

/**
 * Create a blank document using the selected editing experience.
 *
 * Notion style deliberately stays on the original shell-and-regions engine.
 * Docs style uses the structured Tiptap/Yjs engine when its creation flag is
 * enabled, with the previous regions-based Docs canvas as a safe fallback.
 *
 * is_blank=true is the renderer-routing signal — DocumentViewer uses it
 * to default-route blank docs into ShadowDomViewer (where BlockControls
 * live), while imported docs continue defaulting to IframeDocViewer.
 *
 * Auth: requires a signed-in user. Anonymous blank-doc creation is not
 * supported (the import-anonymous flow exists for that — paste HTML and
 * claim later).
 */
export async function createBlankDocument(
  customTitle?: string,
  canvasStyle: CanvasStyle = 'notion',
  folderId?: string | null,
  workspaceId?: string | null,
): Promise<Document> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    throw new Error('Must be signed in to create a blank document')
  }
  // Authentication comes from the request-scoped client, but production RLS
  // blocks document and region creation through that client. Validate the
  // caller first, then perform the authorized writes with the trusted server
  // client, matching the HTML import path.
  const admin = createAdminClient()
  await assertWorkspaceDocumentTarget(admin, workspaceId, user)

  const editorEngine = blankDocumentEditorEngine(
    canvasStyle,
    canCreateStructuredBlankDocument(user.id),
  )
  const useStructuredEngine = editorEngine === 'structured'
  const title = customTitle?.trim() || 'Untitled'

  if (useStructuredEngine) {
    const { data: document, error: docError } = await admin
      .from('documents')
      .insert({
        owner_id: user.id,
        title,
        html_content: '',
        visibility: 'private',
        is_blank: true,
        editor_engine: 'structured',
        source: 'blank',
        ...(folderId ? { folder_id: folderId } : {}),
        ...(workspaceId ? { workspace_id: workspaceId } : {}),
      })
      .select()
      .single()

    if (docError || !document) {
      console.error('[structured] blank document insert error:', docError)
      throw docError ?? new Error('Failed to create structured blank document')
    }

    try {
      await createInitialStructuredProjection({
        documentId: document.id,
        title,
        admin,
        theme:
          canvasStyle === 'gdoc'
            ? {
                pageBackground: '#f8f9fa',
                contentWidth: STRUCTURED_PAGE_WIDTH,
              }
            : undefined,
      })
    } catch (projectionError) {
      await admin.from('documents').delete().eq('id', document.id)
      console.error('[structured] initial projection error:', projectionError)
      throw projectionError
    }

    console.log(`[structured] createBlankDocument → doc ${document.id}`)
    return { ...document, editor_engine: 'structured' } as Document
  }

  const regionKey = newRegionKey()
  // Wrap in <article data-blank-doc> so the viewer can detect blank-doc
  // shells visually (debug only — the authoritative signal is is_blank).
  // This is the legacy regions path. data-canvas="gdoc" is retained as the
  // fallback when structured creation is disabled; normal Notion creation
  // intentionally reaches this path without the attribute.
  // Single empty <p> region with the placeholder is what gets persisted;
  // when the user types, updateRegion() fills it in.
  const canvasAttr = canvasStyle === 'gdoc' ? ' data-canvas="gdoc"' : ''
  const shellHtml =
    `<article data-blank-doc="true"${canvasAttr}>` +
    `<p data-editable-region="${regionKey}">{{${regionKey}}}</p>` +
    `</article>`

  const { data: document, error: docError } = await admin
    .from('documents')
    .insert({
      owner_id: user.id,
      title,
      html_content: shellHtml,
      visibility: 'private',
      is_blank: true,
      editor_engine: 'regions',
      source: 'blank',
      ...(folderId ? { folder_id: folderId } : {}),
      ...(workspaceId ? { workspace_id: workspaceId } : {}),
    })
    .select()
    .single()

  if (docError || !document) {
    console.error('[v0] createBlankDocument insert error:', docError)
    throw docError ?? new Error('Failed to create blank document')
  }

  const { error: regionError } = await admin
    .from('editable_regions')
    .insert({
      document_id: document.id,
      region_key: regionKey,
      content: '',
    })

  if (regionError) {
    // Best-effort cleanup so we don't leave a doc with no regions.
    await admin.from('documents').delete().eq('id', document.id)
    console.error('[v0] createBlankDocument region error:', regionError)
    throw regionError
  }

  console.log(`[v0] createBlankDocument → doc ${document.id}`)
  return document as Document
}

const GENERATE_AI_MAX_PROMPT_CHARS = 8_000
const GENERATE_AI_MAX_APPENDIX_CHARS = 80_000
const GENERATE_AI_MAX_APPENDIX_FILES = 10
const GENERATE_AI_MAX_FILE_CHARS = 20_000

const GENERATED_DOC_SYSTEM_PROMPT = [
  'You generate brand-new, polished, standalone HTML documents from a user brief and an optional appendix of supporting files.',
  'Output a SINGLE complete HTML document. Start with <!doctype html>. Return only HTML — no markdown fences, no commentary, no external scripts, no external stylesheets, no remote font imports.',
  '',
  '== COLOR PALETTE ==',
  'Define every color as a CSS variable on :root. Use these exact hex values:',
  '  --cream-bg:        #faf9f5  /* page background, never pure white */',
  '  --cream-surface:   #ffffff  /* cards, sidebar panels */',
  '  --cream-muted:     #f3f1ea  /* subtle surfaces, table headers */',
  '  --accent:          #c96442  /* terracotta — one accent, used sparingly */',
  '  --accent-soft:     #f4ddd2  /* badge bg, callout tint */',
  '  --accent-deep:     #8a3d22  /* hover, accent text on light tint */',
  '  --text-primary:    #1a1915  /* body ink, never pure black */',
  '  --text-secondary:  #4a4842  /* secondary copy */',
  '  --text-muted:      #7a7770  /* metadata, captions, small caps */',
  '  --border:          rgba(26,25,21,0.10)  /* hairline borders */',
  '  --border-strong:   rgba(26,25,21,0.18)',
  '  --status-green:    #5a8556  /* status-green-bg: #e3ebd9 */',
  '  --status-amber:    #b8884a  /* status-amber-bg: #f4e9d4 */',
  '  --status-red:      #b8533a  /* status-red-bg:   #f4dcd2 */',
  '  --status-blue:     #4a6fa5  /* status-blue-bg:  #dde6f0 */',
  '  --code-bg:         #2b2a26',
  '  --code-ink:        #e8e6dc',
  '',
  '== TYPOGRAPHY ==',
  'Load Inter and Source Serif 4 from Google Fonts via a <link rel="preconnect"> + <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Source+Serif+4:opsz,wght@8..60,400;8..60,600;8..60,700&display=swap"> in <head>. These two font families are the ONLY external resources allowed.',
  '  --font-sans:  "Inter", system-ui, -apple-system, "Segoe UI", sans-serif;',
  '  --font-serif: "Source Serif 4", "Iowan Old Style", Georgia, serif;',
  '  --font-mono:  "SF Mono", ui-monospace, Menlo, monospace;',
  'Body text: var(--font-serif), 16px, line-height 1.65, color var(--text-primary).',
  'Headings: var(--font-serif), tighter line-height (~1.15), real hierarchy h1 → h6 with at least five visible sizes. h1 ~ 40-48px. h2 ~ 28-32px. h3 ~ 20-22px.',
  'UI labels, chips, badges, eyebrows, metadata, captions, sidebar nav: var(--font-sans).',
  'Section eyebrows: var(--font-sans), 11-12px, uppercase, letter-spacing 0.08em, var(--text-muted). Prefer two-digit numeric prefixes ("01 — Overview") where structure benefits.',
  '',
  '== LAYOUT SPEC ==',
  'Two-column layout. Fixed left sidebar (260-280px wide, position: fixed, full-height, scrollable internally, var(--cream-surface) background, right hairline border). Main content area offset by sidebar width with max-width 760-880px, generous left+right padding, vertical rhythm.',
  'Sidebar contents: document title or short label at top, then a vertical nav of section links (one per <section id="…">), grouped if many. Each nav item is a sans-serif text link in var(--text-secondary) that flips to var(--accent) when active.',
  'Scroll-spy: as the reader scrolls, the nav item for the currently visible section gets the .active class. Implement with IntersectionObserver against each main <section>.',
  'Responsive collapse: below 960px the sidebar collapses behind a hamburger toggle (button fixed top-left). When toggled it slides in over the content with a soft backdrop. Below 720px stack everything full-width with no sticky chrome.',
  '',
  '== COMPONENT STYLES ==',
  'Build and style every component the brief requires:',
  '  Cards: var(--cream-surface) bg, 1px hairline var(--border), 8-12px radius, NO drop shadows, generous internal padding (24-32px). Card title in serif, supporting copy in serif body.',
  '  Callouts: full-width blocks tinted with status-*-bg, 4px left border in status-* color, sans-serif label on top + serif body. Variants: info (blue), success (green), warning (amber), danger (red).',
  '  Tables: hairline rows, no full grid lines, header row uses var(--cream-muted) bg, header text in sans-serif small-caps, body in serif, comfortable cell padding (12-16px).',
  '  Priority badges: small pill, sans-serif uppercase 11px, 2-4-4-8 padding. P0/Critical → status-red bg+text; P1/High → status-amber; P2/Medium → status-blue; P3/Low → muted var(--cream-muted) bg + var(--text-secondary).',
  '  Comments: threaded block with a small avatar circle (initials on var(--accent-soft) bg), sans-serif name + timestamp, serif body, nested replies indented 24px with a left guide line in var(--border).',
  '  Code blocks: var(--code-bg) bg, var(--code-ink) text, var(--font-mono), 14px, 12-16px padding, 6px radius. Inline code: var(--cream-muted) bg, 2-4px padding, 4px radius.',
  '',
  '== TECHNICAL REQUIREMENTS ==',
  'In <head>: <meta charset="utf-8">, <meta name="viewport" content="width=device-width, initial-scale=1">, the <title>, and exactly one <style> block. All theme tokens live as CSS custom properties on :root and are consumed via var(--…). No inline style attributes for theme values.',
  'In <body>: <aside class="sidebar" aria-label="Document outline"> with the scroll-spy nav, <main class="content"> with one <section id="…"> per top-level section, and a single <script> at end of <body>. The script ONLY: (1) wires up the hamburger toggle to add/remove a "sidebar-open" class on <body>, and (2) builds an IntersectionObserver that watches every <section id="…"> and toggles the .active class on the matching sidebar link (data-target="#section-id"). No analytics, no fetches, no eval, no third-party code.',
  '',
  '== CONTENT STRUCTURE GUIDANCE ==',
  'Read the brief and any appendix files. The user may also supply optional structured hints: Document type, Design inspiration, Structure/template, and Audience. When provided, use them as follows:',
  '  - Document type: use the stated type (e.g. "strategy doc", "launch plan", "RFC") to pick the appropriate section sequence and tone.',
  '  - Design inspiration: adapt the visual style and formatting to match the aesthetic of the referenced product or URL (e.g. "Stripe docs" → clean, developer-focused; "Apple keynote" → bold, minimal, lots of whitespace). Keep the core color palette and fonts but adjust density, card usage, and visual hierarchy.',
  '  - Structure/template: follow the structural pattern described (e.g. "Amazon 6-pager", "DACI framework") for section ordering and content organization.',
  '  - Audience: tailor language complexity, jargon level, and focus areas to the specified audience (e.g. "engineering leadership" → strategic, metric-driven; "marketing team" → accessible, benefit-oriented).',
  'If these hints are absent, infer the document type (PRD, plan, memo, RFC, brief, report, runbook, etc.) and pick the section sequence that fits.',
  'Extract real facts, names, numbers, and quotes from the appendix when present and weave them into the body. When the appendix supplies a fact, prefer that fact over invented details. When the appendix is silent on a needed detail, you may invent clearly illustrative content but never fabricate citations, real people, real companies, or real statistics.',
  'Organize the body into 4-8 top-level <section>s, each with a unique id (kebab-case) and an <h2>. Order sections so a first-time reader can follow the argument from context → problem → proposal → details → next steps. Within each section, use h3/h4 for sub-structure, prose paragraphs for argument, and tables / callouts / code / comments only where they earn their keep.',
  'Every <section> id must appear as a sidebar nav link with data-target="#that-id". Section count in body = link count in sidebar. No empty sections, no lorem ipsum.',
].join('\n')

function buildUserAppendixBlock(files: GenerateAppendixFile[]): string {
  if (files.length === 0) return ''
  const blocks = files.slice(0, GENERATE_AI_MAX_APPENDIX_FILES).map((file, index) => {
    const safeName = (file.name || `file-${index + 1}`).slice(0, 200)
    const trimmedContent = file.content.length > GENERATE_AI_MAX_FILE_CHARS
      ? `${file.content.slice(0, GENERATE_AI_MAX_FILE_CHARS)}\n…[truncated]`
      : file.content
    return [
      `--- BEGIN APPENDIX FILE: ${safeName} ---`,
      trimmedContent,
      `--- END APPENDIX FILE: ${safeName} ---`,
    ].join('\n')
  })
  const joined = blocks.join('\n\n')
  return joined.length > GENERATE_AI_MAX_APPENDIX_CHARS
    ? `${joined.slice(0, GENERATE_AI_MAX_APPENDIX_CHARS)}\n…[appendix truncated]`
    : joined
}

function injectTrustedScrollSpy(html: string): string {
  const script = String.raw`<script data-html-docs-scroll-spy="true">
(function () {
  var doc = document;
  var body = doc.body;
  if (!body) return;

  var toggle = doc.querySelector('[data-sidebar-toggle]');
  if (toggle) {
    toggle.addEventListener('click', function () {
      body.classList.toggle('sidebar-open');
    });
    doc.addEventListener('click', function (event) {
      if (!body.classList.contains('sidebar-open')) return;
      var target = event.target;
      if (target.closest('[data-sidebar-toggle]')) return;
      if (target.closest('.sidebar')) return;
      body.classList.remove('sidebar-open');
    });
  }

  var links = Array.prototype.slice.call(doc.querySelectorAll('.sidebar [data-target]'));
  var sections = links
    .map(function (link) {
      var sel = link.getAttribute('data-target');
      return sel ? doc.querySelector(sel) : null;
    })
    .filter(Boolean);

  if (!sections.length || !('IntersectionObserver' in window)) return;

  function setActive(id) {
    links.forEach(function (link) {
      if (link.getAttribute('data-target') === '#' + id) {
        link.classList.add('active');
      } else {
        link.classList.remove('active');
      }
    });
  }

  var observer = new IntersectionObserver(function (entries) {
    var visible = entries
      .filter(function (entry) { return entry.isIntersecting; })
      .sort(function (a, b) { return b.intersectionRatio - a.intersectionRatio; });
    if (visible[0] && visible[0].target.id) setActive(visible[0].target.id);
  }, { rootMargin: '-30% 0px -55% 0px', threshold: [0, 0.25, 0.5, 0.75, 1] });

  sections.forEach(function (section) { observer.observe(section); });

  links.forEach(function (link) {
    link.addEventListener('click', function (event) {
      var sel = link.getAttribute('data-target');
      var section = sel ? doc.querySelector(sel) : null;
      if (!section) return;
      event.preventDefault();
      section.scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (section.id) setActive(section.id);
      if (body.classList.contains('sidebar-open')) body.classList.remove('sidebar-open');
    });
  });
})();
</script>`

  if (/<\/body\s*>/i.test(html)) {
    return html.replace(/<\/body\s*>/i, `${script}\n</body>`)
  }
  return `${html}\n${script}`
}

function buildStructuredHints(options?: GenerateAiOptions): string {
  if (!options) return ''
  const lines: string[] = []
  if (options.documentType?.trim()) lines.push(`Document type: ${options.documentType.trim()}`)
  if (options.designInspiration?.trim()) lines.push(`Design inspiration: ${options.designInspiration.trim()}`)
  if (options.structure?.trim()) lines.push(`Structure/template: ${options.structure.trim()}`)
  if (options.audience?.trim()) lines.push(`Audience: ${options.audience.trim()}`)
  return lines.length > 0 ? lines.join('\n') : ''
}

async function generateHtmlFromPrompt(
  prompt: string,
  title: string,
  appendix: GenerateAppendixFile[],
  options?: GenerateAiOptions,
): Promise<string> {
  const model = toOpenRouterModel(
    process.env.OPENROUTER_MODEL?.trim() || process.env.OPENAI_MODEL?.trim() || 'gpt-5.5',
    'openai',
  )

  const appendixBlock = buildUserAppendixBlock(appendix)
  const hintsBlock = buildStructuredHints(options)
  const userMessage = [
    `Document title: ${title}`,
    '',
    'Brief:',
    prompt,
    hintsBlock ? `\n${hintsBlock}` : '',
    appendixBlock ? '\nAppendix (supporting files attached by the user):' : '',
    appendixBlock,
  ]
    .filter(Boolean)
    .join('\n')

  const response = await fetch(OPENROUTER_CHAT_URL, {
    method: 'POST',
    headers: openrouterHeaders(),
    signal: AbortSignal.timeout(OPENAI_TIMEOUT_MS),
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: GENERATED_DOC_SYSTEM_PROMPT },
        { role: 'user', content: userMessage },
      ],
    }),
  })

  if (!response.ok) {
    const details = await response.text().catch(() => '')
    const openAIError = extractOpenAIErrorMessage(details)
    console.error('[v0] generateDocumentWithAi OpenAI failed:', response.status, details.slice(0, 1000))
    throw new Error(
      openAIError
        ? `OpenAI generation failed (${response.status}): ${openAIError}`
        : `OpenAI generation failed (${response.status}).`,
    )
  }

  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>
  }
  const content = payload.choices?.[0]?.message?.content
  if (!content) {
    throw new Error('The AI response was empty. Please try again.')
  }
  return validateGeneratedHtmlRich(content)
}

// Looser variant of validateGeneratedHtml used for the AI-generated docs that
// ship with the Google-Fonts <link> and the scroll-spy <script>. Still rejects
// non-Google-Fonts external resources.
function validateGeneratedHtmlRich(html: string): string {
  const cleaned = stripMarkdownCodeFence(html)
  const $ = cheerio.load(cleaned)
  const bodyText = $('body').text().replace(/\s+/g, ' ').trim()

  if (!/<html[\s>]/i.test(cleaned) || !$('body').length || !$('style').length || bodyText.length < 20) {
    throw new Error('The AI response was not valid HTML. Please try again.')
  }

  // Strip unsupported external resources instead of rejecting the response.
  // Keep Google Fonts <link> tags (allowed) but remove everything else.
  $('link[rel="stylesheet"]').each((_, el) => {
    const href = $(el).attr('href') || ''
    if (!/^https:\/\/fonts\.googleapis\.com\//i.test(href)) $(el).remove()
  })
  $('script[src]').remove()
  $('iframe, object, embed').remove()

  return $.html()
}

const ANALYZE_PROMPT_SYSTEM = [
  'You are an expert prompt engineer. A user has written a brief for an AI document generator. Analyze it and identify 2-4 targeted follow-up questions that would dramatically improve the output quality.',
  '',
  'Focus on these dimensions (only ask about ones the brief is genuinely missing):',
  '- Document type / format (strategy doc, launch plan, RFC, project brief, etc.)',
  '- Design inspiration (what product, website, or visual style to emulate for the HTML formatting)',
  '- Structure / template (what structural pattern to follow — e.g. Amazon 6-pager, DACI framework)',
  '- Target audience (who will read this — leadership, engineers, marketing, customers, etc.)',
  '- Tone and voice (formal, conversational, technical, persuasive, etc.)',
  '- Key sections or content areas the user hasn\'t mentioned',
  '',
  'Rules:',
  '- Return ONLY a JSON array of question objects. No commentary, no markdown fences.',
  '- Each object: { "id": "short_key", "question": "the question text" }',
  '- Questions should be specific to their brief, not generic.',
  '- Keep questions short (1 sentence).',
  '- Ask 2-4 questions maximum. If the brief is already very detailed, return fewer.',
  '- Do NOT ask about things the brief already covers.',
].join('\n')

const REFINE_PROMPT_SYSTEM = [
  'You are an expert prompt engineer helping a user write a better brief for an AI document generator.',
  'The user wrote a brief and then answered (or skipped) follow-up questions. Your job: rewrite their brief into a comprehensive, specific prompt that will produce a high-quality document.',
  '',
  'Guidelines:',
  '- Preserve the user\'s core intent and every specific detail they provided.',
  '- Weave the follow-up answers naturally into the brief — don\'t list them separately.',
  '- Add specificity: concrete section headings, metrics to include, tone guidelines, structural patterns.',
  '- If they mentioned an audience, tailor language recommendations for that audience.',
  '- If they mentioned design inspiration, include specific visual direction.',
  '- Keep the refined brief concise — 2-4 well-crafted paragraphs, not a wall of text.',
  '- Write in the user\'s voice.',
  '- Output ONLY the refined brief text. No commentary, no "Here\'s the improved version:", no markdown fences.',
].join('\n')

async function callOpenAIForRefine(systemPrompt: string, userMessage: string, timeout = 60_000): Promise<string> {
  const model = toOpenRouterModel(
    process.env.OPENROUTER_MODEL?.trim() || process.env.OPENAI_MODEL?.trim() || 'gpt-5.5',
    'openai',
  )

  const response = await fetch(OPENROUTER_CHAT_URL, {
    method: 'POST',
    headers: openrouterHeaders(),
    signal: AbortSignal.timeout(timeout),
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userMessage },
      ],
    }),
  })

  if (!response.ok) {
    const details = await response.text().catch(() => '')
    const openAIError = extractOpenAIErrorMessage(details)
    throw new Error(
      openAIError
        ? `AI request failed (${response.status}): ${openAIError}`
        : `AI request failed (${response.status}).`,
    )
  }

  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>
  }
  const content = payload.choices?.[0]?.message?.content?.trim()
  if (!content) throw new Error('AI returned an empty response. Please try again.')
  return content
}

export async function analyzePromptForQuestions(input: {
  prompt: string
  title?: string
}): Promise<RefineQuestion[]> {
  const trimmed = input.prompt?.trim()
  if (!trimmed) throw new Error('Write a brief first.')

  const userMessage = [
    input.title?.trim() ? `Document title: ${input.title.trim()}` : '',
    '',
    'User\'s brief:',
    trimmed,
  ].filter(Boolean).join('\n')

  const raw = await callOpenAIForRefine(ANALYZE_PROMPT_SYSTEM, userMessage)

  try {
    const cleaned = raw.replace(/^```json?\s*/i, '').replace(/\s*```$/i, '').trim()
    const parsed = JSON.parse(cleaned)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((q: unknown): q is { id: string; question: string } =>
        typeof q === 'object' && q !== null && typeof (q as Record<string, unknown>).id === 'string' && typeof (q as Record<string, unknown>).question === 'string'
      )
      .slice(0, 4)
  } catch {
    return []
  }
}

export async function refineGeneratePrompt(input: {
  prompt: string
  title?: string
  answers?: Array<{ question: string; answer: string }>
}): Promise<string> {
  const trimmed = input.prompt?.trim()
  if (!trimmed) throw new Error('Write a brief first, then refine it.')

  const answersBlock = (input.answers ?? [])
    .filter((a) => a.answer.trim())
    .map((a) => `Q: ${a.question}\nA: ${a.answer}`)
    .join('\n\n')

  const userMessage = [
    input.title?.trim() ? `Document title: ${input.title.trim()}` : '',
    '',
    'User\'s original brief:',
    trimmed,
    answersBlock ? `\nFollow-up answers from the user:\n${answersBlock}` : '',
  ].filter(Boolean).join('\n')

  return callOpenAIForRefine(REFINE_PROMPT_SYSTEM, userMessage)
}

/**
 * Generate a brand-new HTML document from a user prompt via the AI helper,
 * then write it through the standard import pipeline so regions are created
 * and the document is editable like any imported doc.
 */
export async function generateDocumentWithAi(
  prompt: string,
  customTitle?: string,
  appendix: GenerateAppendixFile[] = [],
  options?: GenerateAiOptions,
  folderId?: string | null,
  workspaceId?: string | null,
): Promise<Document> {
  const trimmedPrompt = prompt?.trim() ?? ''
  if (!trimmedPrompt) {
    throw new Error('Add a brief describing what to generate.')
  }
  if (trimmedPrompt.length > GENERATE_AI_MAX_PROMPT_CHARS) {
    throw new Error('Brief is too long. Try shortening it.')
  }

  const cleanAppendix: GenerateAppendixFile[] = Array.isArray(appendix)
    ? appendix
        .filter((file) => file && typeof file.content === 'string' && file.content.trim().length > 0)
        .slice(0, GENERATE_AI_MAX_APPENDIX_FILES)
        .map((file) => ({
          name: typeof file.name === 'string' && file.name.trim() ? file.name.trim() : 'attached-file',
          mimeType: typeof file.mimeType === 'string' ? file.mimeType : undefined,
          content: file.content,
        }))
    : []

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    throw new Error('Sign in to generate documents with AI.')
  }
  await assertWorkspaceDocumentTarget(createAdminClient(), workspaceId, user)

  const creditGate = await checkAndDebitCredits(createAdminClient(), user.id, 'generate')
  if (!creditGate.ok) {
    throw new Error(
      `Out of AI credits (${creditGate.used}/${creditGate.allowance} used). Upgrade your plan to keep generating.`,
    )
  }

  const placeholderTitle = customTitle?.trim() || 'Untitled'
  const rawHtml = await generateHtmlFromPrompt(trimmedPrompt, placeholderTitle, cleanAppendix, options)
  const generatedHtml = injectTrustedScrollSpy(rawHtml)
  // Prefer the user-supplied title, otherwise extract from the AI's
  // <title>/<h1> so generated docs land on the dashboard with a useful
  // name instead of "Untitled".
  const title = customTitle?.trim() || extractTitle(generatedHtml)
  const preparedHtml = await precompileTailwindForHtml(generatedHtml)
  // The injected scroll-spy script is the only inline script we ship in
  // generated docs; allowInlineScripts preserves it through the parser.
  let { shellHtml, regions } = parseHtml(preparedHtml, {
    allowInlineScripts: true,
    recollectExistingRegions: true,
  })

  // The generator emits static HTML, so this rarely fires — but if a
  // generation ever produces a script-driven SPA, snapshot it so its content
  // is editable. Wired for completeness / parity with the import paths.
  let sourceHtml: string | null = null
  if (isSpaCandidate(shellHtml, regions)) {
    const snapshot = await snapshotSpaHtml(preparedHtml)
    if (snapshot) {
      sourceHtml = preparedHtml
      const reParsed = parseHtml(snapshot, {
        allowInlineScripts: false,
        recollectExistingRegions: true,
      })
      shellHtml = reParsed.shellHtml
      regions = reParsed.regions
    }
  }

  const {
    data: document,
    error: docError,
    droppedColumns,
  } = await insertRowWithFallback<Document>(
    supabase,
    'documents',
    {
      owner_id: user.id,
      title,
      html_content: shellHtml,
      visibility: 'private',
      is_blank: false,
      ...(sourceHtml ? { source_html: sourceHtml } : {}),
      source_artifact_html: generatedHtml,
      source_html_sha256: hashSourceHtml(generatedHtml),
      source: 'ai-generate',
      ...(folderId ? { folder_id: folderId } : {}),
      ...(workspaceId ? { workspace_id: workspaceId } : {}),
    },
    ['source', 'source_html', 'source_artifact_html', 'source_html_sha256'],
  )

  if (docError || !document) {
    console.error('[v0] generateDocumentWithAi insert error:', docError)
    throw docError ?? new Error('Failed to create generated document')
  }
  if (droppedColumns.length > 0) {
    console.warn(
      `[v0] documents is missing preservation column(s): ${droppedColumns.join(', ')}`,
    )
  }

  const regionInserts = Object.entries(regions).map(([regionKey, content]) => ({
    document_id: document.id,
    region_key: regionKey,
    content,
  }))

  if (regionInserts.length > 0) {
    try {
      await insertRegionsBatched(supabase, regionInserts)
    } catch (regionsError) {
      console.error('[v0] generateDocumentWithAi region insert error:', regionsError)
      await createAdminClient()
        .from('documents')
        .delete()
        .eq('id', document.id)
      throw regionsError
    }
  }

  let regionYjsEnabled = false
  if (!sourceHtml) {
    try {
      regionYjsEnabled = Boolean(
        await initializeRegionYjsDocument({
          admin: createAdminClient(),
          documentId: document.id,
          regions,
        }),
      )
    } catch (error) {
      console.error(
        '[region-yjs] generated-document initialization failed; keeping legacy sync:',
        error,
      )
    }
  }

  if (cleanAppendix.length > 0) {
    try {
      await persistGenerationAppendix(createAdminClient(), document.id, cleanAppendix, user.id)
    } catch (appendixError) {
      console.error('[v0] generateDocumentWithAi appendix persist error:', appendixError)
    }
  }

  console.log(
    `[v0] generateDocumentWithAi → doc ${document.id}, ${regionInserts.length} regions`,
  )
  return {
    ...document,
    region_sync_engine: regionYjsEnabled ? 'yjs' : 'legacy',
  } as Document
}

/**
 * Get documents owned by the current user. The user-facing dashboard should
 * stay personal even for admins; global document visibility belongs in
 * /admin, which uses the service-role client explicitly.
 */
// Metadata columns the dashboard / list views need — deliberately EXCLUDES
// the heavy `html_content` (full shell HTML of every doc) and `knowledge`
// (per-doc AI instructions). Selecting `*` here pulled the entire HTML body
// of every document the user owns just to render a list of cards, which made
// the dashboard (and the "back to library" navigation) take many seconds for
// users with large or numerous docs. List views never read html_content.
const DOCUMENT_LIST_COLUMNS =
  'id, owner_id, title, visibility, share_token, created_at, updated_at, type, pdf_storage_path, is_blank, source_format, published_slug, published_at, share_can_edit, shared_to_articles, share_code, folder_id'

export async function getDocuments() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    return []
  }

  const { data: documents, error } = await supabase
    .from('documents')
    .select(DOCUMENT_LIST_COLUMNS)
    // Hide child tab documents — the library shows one entry per
    // multi-tab document (the root). See scripts/sql/documents_tabs.sql.
    .is('parent_document_id', null)
    .eq('owner_id', user.id)
    .order('updated_at', { ascending: false })

  if (error) {
    console.error('[v0] Get documents error:', error)
    return []
  }

  return documents as unknown as Document[]
}

/**
 * Record that the current (signed-in) user opened a document via
 * someone else's share link, so it shows up in their "Shared with me"
 * dashboard section. Called from the /d/<id> and /s/<code> routes.
 *
 * No-op for signed-out viewers and for the doc's own owner — your own
 * docs already live in the main list. Re-opening just bumps the
 * timestamp. Failures are swallowed: this is a convenience index, never
 * worth failing a page render over.
 */
export async function recordSharedDocument(
  documentId: string,
  accessMethod: 'link' | 'code' = 'link',
): Promise<void> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return

  // Don't list a user's own docs under "Shared with me".
  const { data: doc } = await supabase
    .from('documents')
    .select('owner_id')
    .eq('id', documentId)
    .single()
  if (!doc || doc.owner_id === user.id) return

  const { error } = await supabase.from('shared_documents').upsert(
    {
      user_id: user.id,
      document_id: documentId,
      access_method: accessMethod,
      last_opened_at: new Date().toISOString(),
    },
    { onConflict: 'user_id,document_id' },
  )
  if (error) {
    console.error('[v0] recordSharedDocument error:', error)
  }
}

/**
 * All of the signed-in user's published documents (live at /site/<slug>),
 * newest first. Backing data for the dashboard's "Published Sites" tab.
 */
export async function getPublishedDocuments(): Promise<Document[]> {
  const user = await getCachedUser()
  if (!user) return []
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('documents')
    .select(DOCUMENT_LIST_COLUMNS)
    .eq('owner_id', user.id)
    .not('published_slug', 'is', null)
    .order('updated_at', { ascending: false })

  if (error) {
    console.error('[v0] getPublishedDocuments error:', error)
    return []
  }
  return (data ?? []) as unknown as Document[]
}

/**
 * Count of the signed-in user's published documents — a cheap head-only
 * query (no rows transferred) for the dashboard sidebar badge, so the
 * "Published Sites" count doesn't require fetching every published doc.
 */
export async function getPublishedDocumentsCount(): Promise<number> {
  const user = await getCachedUser()
  if (!user) return 0
  const admin = createAdminClient()

  const { count, error } = await admin
    .from('documents')
    .select('id', { count: 'exact', head: true })
    .eq('owner_id', user.id)
    .not('published_slug', 'is', null)

  if (error) {
    console.error('[v0] getPublishedDocumentsCount error:', error)
    return 0
  }
  return count ?? 0
}

/**
 * Documents shared with the current user — the backing data for the
 * "Shared with me" dashboard section. Most-recently-opened first.
 *
 * Drops docs the user turns out to own, and docs that are no longer
 * reachable (flipped back to private): the share link / code is still
 * the authorizer, so a revoked doc shouldn't linger in the list.
 */
export async function getSharedWithMeDocuments(): Promise<SharedDocument[]> {
  const user = await getCachedUser()
  if (!user) return []
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('shared_documents')
    .select(`last_opened_at, document:documents(${DOCUMENT_LIST_COLUMNS})`)
    .eq('user_id', user.id)
    .order('last_opened_at', { ascending: false })

  if (error) {
    console.error('[v0] getSharedWithMeDocuments error:', error)
    return []
  }

  // Collect candidates (drop self-owned docs).
  const candidates: Array<{ doc: Document; last_opened_at: string }> = []
  for (const row of data ?? []) {
    // `document:documents(...)` is a many-to-one embed, so PostgREST
    // returns a single object — but without generated DB types the
    // Supabase client widens it to an array, hence the unknown cast.
    const r = row as unknown as {
      last_opened_at: string
      document: Document | null
    }
    const doc = r.document
    if (!doc) continue
    if (doc.owner_id === user.id) continue
    candidates.push({ doc, last_opened_at: r.last_opened_at })
  }

  // Private docs are shown only if the user is a collaborator. Verify ALL of
  // them in a single query instead of one round-trip per doc (the old loop
  // was an N+1 that serialized a Supabase call for every private shared doc).
  const privateIds = candidates
    .filter((c) => c.doc.visibility === 'private')
    .map((c) => c.doc.id)
  let allowedPrivate = new Set<string>()
  if (privateIds.length > 0) {
    const admin = createAdminClient()
    const { data: collabs } = await admin
      .from('document_collaborators')
      .select('document_id')
      .in('document_id', privateIds)
      .or(`user_id.eq.${user.id}${user.email ? `,email.eq.${user.email}` : ''}`)
    allowedPrivate = new Set(
      (collabs ?? []).map((c: { document_id: string }) => c.document_id),
    )
  }

  const out: SharedDocument[] = []
  for (const { doc, last_opened_at } of candidates) {
    if (doc.visibility === 'private' && !allowedPrivate.has(doc.id)) continue
    out.push({ ...doc, last_opened_at })
  }
  return out
}

/**
 * Remove a document from the current user's "Shared with me" list. This
 * only forgets the convenience row — it does not revoke access; the
 * share link still works if reopened.
 */
export async function removeSharedDocument(documentId: string): Promise<void> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return

  const { error } = await supabase
    .from('shared_documents')
    .delete()
    .eq('user_id', user.id)
    .eq('document_id', documentId)
  if (error) {
    console.error('[v0] removeSharedDocument error:', error)
    return
  }
  revalidatePath('/documents')
}

// Cheap regex test for "did this doc ship the unprocessed Tailwind CDN
// script". The full TAILWIND_CDN_REGEX in lib/tailwind-compile.ts is
// authoritative — keep this aligned with it.
const TAILWIND_CDN_PROBE = /<script\b[^>]*\bsrc\s*=\s*["'][^"']*tailwindcss[^"']*["']/i

/**
 * Get a single document with its regions.
 *
 * Includes a lazy migration: docs imported before the precompile fix
 * (commit ac161f4) still have the raw `<script src="cdn.tailwindcss.com">`
 * tag baked into `html_content`. That script can't generate styles for
 * elements inside our shadow root (it scans `document` and injects into
 * the light-DOM `<head>`), so the doc renders unstyled. Detect the script
 * here, run the precompile, persist back, and serve the fixed HTML.
 *
 * Migration is one-shot per doc — subsequent reads see no CDN tag and skip
 * the work. Failures are swallowed so a broken precompile doesn't 500 the
 * read path; the user just gets the same broken-looking doc as before.
 */
export async function getDocument(id: string): Promise<DocumentWithRegions | null> {
  const supabase = await createClient()

  const { data: document, error: docError } = await supabase
    .from('documents')
    .select('*')
    .eq('id', id)
    .single()

  if (docError || !document) {
    console.error('[v0] Get document error:', docError)
    return null
  }

  if (
    document.editor_engine !== 'structured' &&
    typeof document.html_content === 'string' &&
    TAILWIND_CDN_PROBE.test(document.html_content)
  ) {
    try {
      const migrated = await precompileTailwindForHtml(document.html_content)
      if (migrated !== document.html_content) {
        // Persist via admin client so RLS / anonymous-doc edge cases don't
        // block the migration. Best-effort; if the write fails we still
        // serve the migrated HTML for this read.
        const admin = createAdminClient()
        const { error: writeError } = await admin
          .from('documents')
          .update({ html_content: migrated })
          .eq('id', id)
        if (writeError) {
          console.error('[v0] tailwind auto-migration persist failed:', writeError)
        } else {
          console.log(`[v0] auto-migrated tailwind for doc ${id}`)
        }
        document.html_content = migrated
      }
    } catch (e) {
      console.error('[v0] tailwind auto-migration failed:', e)
    }
  }

  // Mermaid diagrams now render client-side via the allowlisted CDN script.
  // No lazy migration needed — the original <script> + <div class="mermaid">
  // pattern works as-is once the sanitizer passes the CDN src through.

  let regions: EditableRegion[] = []
  let structuredProjection = null
  if (document.editor_engine === 'structured') {
    structuredProjection = await getStructuredProjection(id)
  } else {
    try {
      regions = await fetchAllRegions<EditableRegion>(supabase, id, '*')
    } catch (regionsError) {
      console.error('[v0] Get regions error:', regionsError)
    }
  }

  console.log(
    `[v0] getDocument(${id}) → ${regions.length} regions, html ${
      (document.html_content as string | null)?.length ?? 0
    } bytes`,
  )

  return {
    ...document,
    regions,
    structured_projection: structuredProjection,
  } as DocumentWithRegions
}

/**
 * Read-only doc fetch cached at the data layer. Same shape as
 * `getDocument` but: (a) uses the admin client (no per-user gating —
 * callers must apply visibility checks themselves), (b) skips the
 * Tailwind-CDN auto-migration (cached function should be side-effect
 * free), (c) wraps the Supabase round-trips in `unstable_cache` keyed
 * + tagged by docId.
 *
 * Use this for read-only surfaces (`/d/<id>`, `/p/<id>`,
 * `/site/<slug>`) where freshness is bounded by the 60s revalidate
 * window. Mutations call `bustDocumentCache(id)` to invalidate the
 * tag immediately.
 *
 * Don't use for the editor (`/documents/<id>`) — that needs fresh
 * regions every time; the editor's own state is the source of truth
 * after mount.
 */
export async function getDocumentCached(id: string): Promise<DocumentWithRegions | null> {
  const cached = unstable_cache(
    async () => {
      const admin = createAdminClient()
      const { data: document, error: docError } = await admin
        .from('documents')
        .select('*')
        .eq('id', id)
        .single()
      if (docError || !document) return null

      let regions: EditableRegion[] = []
      let structuredProjection = null
      if (document.editor_engine === 'structured') {
        structuredProjection = await getStructuredProjection(id, admin)
      } else {
        try {
          regions = await fetchAllRegions<EditableRegion>(admin, id, '*')
        } catch (regionsError) {
          console.error('[v0] getDocumentCached regions error:', regionsError)
        }
      }
      return {
        ...document,
        regions,
        structured_projection: structuredProjection,
      } as DocumentWithRegions
    },
    [`doc-by-id`, id],
    { revalidate: 60, tags: [docCacheTag(id)] },
  )
  return cached()
}

/**
 * Invalidate the cached entry for a doc. Called by every mutation
 * action that changes content the read-only viewers serve (region
 * edits, title edits, structural changes, deletes). After invalidation
 * the very next request to `/d/<id>` etc. re-fetches; subsequent ones
 * hit the warm cache again.
 */
export async function bustDocumentCache(id: string): Promise<void> {
  await invalidateDocumentCache(id)
}

/**
 * Resolve a short `share_code` to a full document — backs the
 * `/s/<code>` clean-share route.
 *
 * Two-step + cached: the code→id mapping (rarely changes) is cached on
 * its own short tag, then the document content is fetched through
 * `getDocumentCached` so it shares the same `doc:<id>` tag that every
 * mutation already busts. That way an edit invalidates the short-link
 * view without us having to touch the code→id cache.
 *
 * Uses the admin client (no per-user gating) — the caller (`/s/<code>`
 * page) applies the visibility check before rendering.
 */
export async function getDocumentByShareCode(
  code: string,
): Promise<DocumentWithRegions | null> {
  const resolveId = unstable_cache(
    async () => {
      const admin = createAdminClient()
      const { data, error } = await admin
        .from('documents')
        .select('id')
        .eq('share_code', code)
        .single()
      if (error || !data) return null
      return data.id as string
    },
    ['doc-id-by-share-code', code],
    { revalidate: 60, tags: [`share-code:${code}`] },
  )

  const id = await resolveId()
  if (!id) return null
  return getDocumentCached(id)
}

/**
 * Update a region's content.
 *
 * Hot path: a single editable_regions row write. Per-keystroke saves
 * deliberately skip both the documents.updated_at touch and the RSC
 * cache bust — those add ~50-100ms of latency per keystroke and
 * collectively invalidate the published page on every character typed
 * (which is what was making typing feel laggy AND making /site/<slug>
 * cold-render constantly while someone edits).
 *
 * Use `touchDocumentTimestamp(docId)` separately on blur / navigation
 * / publish to bring documents.updated_at and the RSC cache up to date
 * for dashboard recency + published-page freshness.
 *
 * Pass `opts.flush=true` for callers that want the old behavior (e.g.
 * an explicit save button or test fixtures). Defaults to false.
 */
export async function updateRegion(
  documentId: string,
  regionKey: string,
  content: string,
  opts: { flush?: boolean } = {},
) {
  // RLS is not consistently enabled in every deployed environment. Reuse
  // the explicit owner/admin gate from structural mutations so knowing a
  // document id + region key is never enough to overwrite its content.
  const loaded = await loadShellAsOwner(documentId)
  if (!loaded.ok) throw new Error(loaded.error)
  const { admin } = loaded

  // Strip comment-highlight marks before persisting — those are UI-only
  // annotations from the editor and shouldn't end up in the saved HTML.
  const cleanContent = stripCommentHighlights(content)

  const yjsPersistence = await persistRegionContentThroughYjs({
    admin,
    documentId,
    regionKey,
    content: cleanContent,
  })

  if (yjsPersistence === 'legacy') {
    const { data: updated, error } = await admin
      .from('editable_regions')
      .update({ content: cleanContent, updated_at: new Date().toISOString() })
      .eq('document_id', documentId)
      .eq('region_key', regionKey)
      .select('region_key')

    if (error) {
      console.error('[v0] Update region error:', error)
      throw error
    }
    if (!updated || updated.length !== 1) {
      throw new Error('Region no longer exists. Refresh the document and retry.')
    }
  }

  if (opts.flush) {
    await admin
      .from('documents')
      .update({ updated_at: new Date().toISOString() })
      .eq('id', documentId)
    await bustDocumentCache(documentId)
  }

  return true
}

/**
 * Bring documents.updated_at + the RSC cache up to date. Designed to
 * be called on blur / navigation / publish — NOT on every keystroke.
 * Cheap enough to call freely (single UPDATE + one revalidateTag); the
 * point of separating it from updateRegion is so the per-keystroke save
 * path doesn't pay these costs.
 */
export async function touchDocumentTimestamp(documentId: string) {
  const supabase = await createClient()
  await supabase
    .from('documents')
    .update({ updated_at: new Date().toISOString() })
    .eq('id', documentId)
  await bustDocumentCache(documentId)
}

/**
 * Update document title
 */
export async function updateDocumentTitle(id: string, title: string) {
  const supabase = await createClient()
  
  const { error } = await supabase
    .from('documents')
    .update({ title, updated_at: new Date().toISOString() })
    .eq('id', id)
  
  if (error) {
    console.error('[v0] Update title error:', error)
    throw error
  }

  await bustDocumentCache(id)

  return true
}

/**
 * Delete a document. Owner-only by default; admins can delete any doc.
 *
 * Goes through the same purge as the editor's delete rather than
 * deleting the `documents` row directly: a bare delete cascades to
 * editable_regions / document_comments, whose AFTER DELETE triggers
 * then insert rows pointing at the document that is already gone, and
 * the FK violation rolls the whole delete back.
 */
export async function deleteDocument(id: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    throw new Error('Must be logged in to delete documents')
  }

  const result = await deleteDocumentAuthorized(id)
  if (!result.ok) {
    console.error('[v0] Delete document error:', result.error)
    throw new Error(result.error)
  }
  return true
}

/**
 * Completely delete a document and every row tied to it. NOT exported
 * — exporting it from this `'use server'` file would publish an
 * unauthenticated full-purge RPC endpoint. Callers
 * (`deleteDocumentCompletely`, `deleteDocumentAuthorized`) gate access
 * first, then delegate here.
 *
 * Removing only the `documents` row is not enough. Depending on how
 * each child table's FK is configured, that either cascades or orphans
 * the children — so this explicitly clears every doc-referencing table
 * first, then removes the document, then the uploaded images in
 * storage. Belt-and-suspenders: deleting child rows that a cascade
 * would also remove is harmless, and it makes the purge correct
 * regardless of the live DB's FK setup.
 *
 * Clearing the children first is also what keeps the delete from
 * failing: editable_regions and document_comments have AFTER DELETE
 * triggers that insert rows referencing the document, which violates
 * the FK if they fire from the document's own cascade. Tabs are child
 * documents the cascade reaches too, so their rows are cleared here
 * as well.
 *
 * page_views is intentionally left alone — it keys on user_id / path,
 * not document_id, and is analytics history.
 */
async function purgeDocumentCompletely(
  documentId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const admin = createAdminClient()
  const { data: documentFile } = await admin
    .from('documents')
    .select('*')
    .eq('id', documentId)
    .maybeSingle()

  // The document plus its tabs (child documents, removed by the
  // parent_document_id cascade when the root row is deleted).
  const { data: tabs } = await admin
    .from('documents')
    .select('id')
    .eq('parent_document_id', documentId)
  const documentIds = [documentId, ...(tabs ?? []).map((tab) => tab.id as string)]

  // Every table that carries a document_id. Cleared before the
  // `documents` row so a non-cascading FK can't block the delete and
  // a non-existent FK can't orphan the rows.
  const childTables = [
    'editable_regions',
    'document_comments',
    'document_collaborators',
    'document_suggestions',
    'document_versions',
    'ai_chat_messages',
    'ai_chat_edit_resolutions',
    'shared_documents',
    'document_appendix_files',
  ]
  for (const table of childTables) {
    const { error } = await admin
      .from(table)
      .delete()
      .in('document_id', documentIds)
    if (error) {
      // Log and keep going — a missing table or edge error shouldn't
      // block the rest of the purge. The documents delete below is the
      // one that must succeed.
      console.error(`[purge] ${table} failed:`, error)
    }
  }

  // Remove uploaded images stored under doc-images/<id>/… — a DB
  // delete never touches the storage bucket.
  for (const id of documentIds) {
    try {
      const { data: files } = await admin.storage
        .from('doc-images')
        .list(id)
      if (files && files.length > 0) {
        await admin.storage
          .from('doc-images')
          .remove(files.map((f) => `${id}/${f.name}`))
      }
    } catch (e) {
      console.error('[purge] doc-images failed:', e)
    }
  }

  // Native PDF/audio/video objects are not nested under the document id, so
  // remove the exact object recorded on the document before deleting the row.
  const nativePath = documentFile?.file_storage_path as string | null | undefined
  const nativeBucket = documentFile?.file_storage_bucket as string | null | undefined
  if (nativePath && nativeBucket) {
    const { error: storageError } = await admin.storage
      .from(nativeBucket)
      .remove([nativePath])
    if (storageError) console.error('[purge] native document file failed:', storageError)
  }

  const { error } = await admin
    .from('documents')
    .delete()
    .eq('id', documentId)
  if (error) {
    console.error('[purge] documents delete failed:', error)
    return { ok: false, error: 'Could not delete the document.' }
  }

  await bustDocumentCache(documentId)
  return { ok: true }
}

/**
 * Admin-only: completely delete a document and everything tied to it.
 * Backs the All Documents table on /admin.
 */
export async function deleteDocumentCompletely(
  documentId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!isAdmin(user)) {
    return { ok: false, error: 'Admin access required.' }
  }
  return purgeDocumentCompletely(documentId)
}

/**
 * Completely delete a document when the caller is authorized to do so:
 *   • an admin, or
 *   • the document's owner, or
 *   • for an anonymous (owner_id null) doc — typically created via the
 *     agent API — anyone presenting the share token or code. With no
 *     owner, the link/token holder IS the de-facto owner of that page.
 *
 * The token is verified server-side against the doc's own
 * share_token / share_code, so a caller who never had the link can't
 * delete the page by guessing an id.
 */
export async function deleteDocumentAuthorized(
  documentId: string,
  token?: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  // Read with the admin client: a logged-out token holder's anon
  // client can't reliably read `documents` (see the grant note above
  // getRenderedHtml).
  const admin = createAdminClient()
  const { data: doc, error: lookupErr } = await admin
    .from('documents')
    .select('owner_id, share_token, share_code')
    .eq('id', documentId)
    .single()
  if (lookupErr || !doc) {
    return { ok: false, error: 'Document not found.' }
  }

  const isOwner = !!user?.id && doc.owner_id === user.id
  const isAnonymousDoc = doc.owner_id == null
  const hasValidToken =
    !!token &&
    token.length > 0 &&
    (token === doc.share_token || token === doc.share_code)

  const authorized =
    isAdmin(user) || isOwner || (isAnonymousDoc && hasValidToken)
  if (!authorized) {
    return {
      ok: false,
      error: 'You do not have permission to delete this page.',
    }
  }

  return purgeDocumentCompletely(documentId)
}

/**
 * Get rendered HTML for a document. Always uses the service-role admin
 * client because callers are responsible for their own auth gating:
 *   • /site/[slug]   — already verified the slug is published
 *   • /p/[id]        — already verified isOwner / isPublic / isUnlistedWithToken
 *   • document-viewer download — user is already on the editor with a session
 *
 * The previous version routed non-admin reads through the per-request user
 * client, which returned no rows for logged-out visitors of published
 * pages — so /site/<slug> served a 404 to anyone not signed in. The user
 * client's anon role lacks read access on `documents` even with RLS off
 * (Supabase tables default to "authenticated only" until grants are
 * adjusted).
 */
export async function getRenderedHtml(documentId: string): Promise<string> {
  const client = createAdminClient()

  const { data: document, error: docError } = await client
    .from('documents')
    .select('html_content, type, editor_engine')
    .eq('id', documentId)
    .single()

  if (docError || !document) {
    return ''
  }

  if (document.editor_engine === 'structured') {
    const projection = await refreshStructuredProjection(documentId, {
      admin: client,
      requireCurrent: true,
    })
    return projection?.compiled_html || ''
  }

  // Native files keep a lightweight text region so Docsmith, search, and
  // comment-answering share the same context path as editable documents.
  if (document.type === 'pdf' || document.type === 'audio' || document.type === 'video') {
    let regions: Array<Pick<EditableRegion, 'region_key' | 'content'>> = []
    try {
      regions = await fetchAllRegions(client, documentId, 'region_key, content')
    } catch (e) {
      console.error('[v0] getRenderedHtml native-file regions error:', e)
      return ''
    }
    const contextRegion = regions.find(r =>
      r.region_key === 'pdf-text' || r.region_key === 'media-metadata',
    )
    return contextRegion?.content || ''
  }

  let regions: Array<Pick<EditableRegion, 'region_key' | 'content'>> = []
  try {
    regions = await fetchAllRegions(client, documentId, 'region_key, content')
  } catch (regionsError) {
    console.error('[v0] getRenderedHtml regions error:', regionsError)
    return document.html_content
  }

  const regionMap = regions.reduce((acc, r) => {
    // Strip on read too — older rows may already have comment-highlight
    // marks baked in from before the save-time strip was added.
    acc[r.region_key] = stripCommentHighlights(r.content)
    return acc
  }, {} as Record<string, string>)

  const fullHtml = reconstructHtml(document.html_content, regionMap)
  return injectMermaidCdnIfNeeded(wrapBlankDocStylesIfNeeded(fullHtml))
}

/**
 * Deterministic Markdown export for structured documents. Region documents
 * return null so existing callers can keep using the legacy DOM converter.
 */
export async function getRenderedStructuredMarkdown(
  documentId: string,
): Promise<string | null> {
  const admin = createAdminClient()
  const { data: document } = await admin
    .from('documents')
    .select('*')
    .eq('id', documentId)
    .maybeSingle()
  if (!document || document.editor_engine !== 'structured') return null

  const projection = await refreshStructuredProjection(documentId, {
    admin,
    requireCurrent: true,
  })
  if (!projection) return null
  const body = structuredContentToMarkdown(
    projection.content,
    document.source_format === 'markdown' ? document.source_markdown : null,
  ).trim()
  if (document.source_format === 'markdown') return `${body}\n`
  const title = String(document.title || 'Untitled').trim() || 'Untitled'
  if (/^#\s/.test(body)) return `${body}\n`
  return body ? `# ${title}\n\n${body}\n` : `# ${title}\n`
}

/**
 * Semantic, keyed context for Docsmith. Walking the structured tree avoids
 * the duplicate parent/child text produced by querying every data-node-id in
 * compiled HTML, while preserving hierarchy and every valid command target.
 */
export async function getStructuredDocumentForChat(
  documentId: string,
  options: { maxChars?: number; maxNodeText?: number } = {},
): Promise<string | null> {
  const admin = createAdminClient()
  const { data: document } = await admin
    .from('documents')
    .select('title, editor_engine')
    .eq('id', documentId)
    .maybeSingle()
  if (!document || document.editor_engine !== 'structured') return null

  const projection = await refreshStructuredProjection(documentId, {
    admin,
    requireCurrent: true,
  })
  if (!projection) return null

  const maxChars = Math.min(
    1_000_000,
    Math.max(10_000, options.maxChars ?? 120_000),
  )
  const maxNodeText = Math.min(
    20_000,
    Math.max(1_200, options.maxNodeText ?? 1_200),
  )
  const lines = [`TITLE: ${document.title || 'Untitled'}`, '']
  let used = lines.join('\n').length
  let truncated = false
  const containerTypes = new Set([
    'doc',
    'bulletList',
    'orderedList',
    'listItem',
    'blockquote',
    'callout',
    'table',
    'tableRow',
    'tableCell',
    'tableHeader',
  ])

  const textOf = (
    node: typeof projection.content,
  ): string => {
    if (node.type === 'text') return node.text || ''
    return (node.content || []).map(textOf).join('')
  }

  const walk = (
    node: typeof projection.content,
    depth: number,
  ) => {
    if (truncated) return
    if (node.type !== 'doc' && node.type !== 'text') {
      const id =
        typeof node.attrs?.id === 'string' ? node.attrs.id.trim() : ''
      if (id) {
        const attrs: string[] = []
        if (node.type === 'heading' && node.attrs?.level) {
          attrs.push(`level=${String(node.attrs.level)}`)
        }
        if (node.type === 'todo') {
          attrs.push(`checked=${Boolean(node.attrs?.checked)}`)
        }
        if (node.type === 'callout' && node.attrs?.tone) {
          attrs.push(`tone=${String(node.attrs.tone)}`)
        }
        for (const key of ['src', 'title'] as const) {
          const value = node.attrs?.[key]
          if (typeof value === 'string' && value.trim()) {
            attrs.push(`${key}=${JSON.stringify(value.slice(0, 300))}`)
          }
        }
        const typeLabel = attrs.length
          ? `${node.type} ${attrs.join(' ')}`
          : node.type || 'block'
        const rawText = containerTypes.has(node.type || '')
          ? ''
          : textOf(node).replace(/\s+/g, ' ').trim()
        const text =
          rawText.length > maxNodeText
            ? `${rawText.slice(0, maxNodeText)}…`
            : rawText
        const summary =
          text ||
          (node.content?.length
            ? `children=${node.content.length}`
            : '(atomic block)')
        const line = `${'  '.repeat(Math.max(0, depth - 1))}[${typeLabel} node:${id}] ${summary}`
        if (used + line.length + 1 > maxChars) {
          truncated = true
          return
        }
        lines.push(line)
        used += line.length + 1
      }
    }
    for (const child of node.content || []) {
      walk(child, node.type === 'doc' ? depth : depth + 1)
      if (truncated) break
    }
  }

  walk(projection.content, 0)
  if (truncated) {
    lines.push(
      '',
      '…[document truncated; focus on a named section for narrower context]',
    )
  }
  return lines.join('\n')
}

/**
 * Blank docs ship without any CSS in their html_content — the prose
 * stylesheet only lives inside ShadowDomViewer / IframeDocViewer and
 * never gets baked into the stored HTML. Anything that renders the doc
 * outside the editor (present mode, /site/[slug], download button,
 * Save as PDF) ends up showing browser-default Times New Roman with
 * no chrome — heading sizes wrong, no blockquote box, no callout
 * background, no cream canvas. Compounds badly with our new typed
 * blocks (todo, quote, callout) that look especially broken without
 * styles, which is what made the bug visible in present mode.
 *
 * Fix: when the rendered HTML has [data-blank-doc] anywhere, inject
 * the same stylesheet the editor uses, plus a body-level fallback for
 * the base palette (the in-shadow `:host, .shadow-content` selectors
 * don't match anything outside a shadow tree). For bare article
 * fragments — what `createBlankDocument` writes before any cheerio
 * pass wraps it — wrap with a minimal HTML5 doc so <style> has a
 * <head> to live in.
 *
 * Imported docs (no data-blank-doc attribute) keep their own CSS and
 * are returned unchanged.
 */
/**
 * Legacy docs imported while the Kroki server-side pre-render was active
 * had their mermaid CDN `<script>` stripped. Successful renders became
 * `<div class="mermaid-rendered">` (inline SVGs — fine). Failed renders
 * became `<pre class="mermaid-fallback"><code>escaped definition</code></pre>`
 * — raw syntax in a styled box with the original `.mermaid` class AND
 * the script both gone. Detect both the normal and fallback cases,
 * restore fallback blocks to real `.mermaid` divs, and inject the CDN
 * so mermaid renders them client-side.
 */
function injectMermaidCdnIfNeeded(html: string): string {
  const hasMermaidBlocks = /class\s*=\s*["'][^"']*\bmermaid\b/i.test(html)
  const hasFallbackBlocks = /class\s*=\s*["'][^"']*\bmermaid-fallback\b/i.test(html)

  if (!hasMermaidBlocks && !hasFallbackBlocks) return html

  let result = html

  // Restore mermaid-fallback blocks: the pre-render escaped the mermaid
  // syntax inside <pre class="mermaid-fallback"><code>...</code></pre>.
  // Convert back to <pre class="mermaid">unescaped definition</pre>
  // so the mermaid library can find and render them.
  if (hasFallbackBlocks) {
    result = result.replace(
      /<pre\s+class="mermaid-fallback"[^>]*>\s*<code>([\s\S]*?)<\/code>\s*<\/pre>/gi,
      (_match, escaped: string) => {
        // Unescape the HTML entities the pre-render applied
        const definition = escaped
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&quot;/g, '"')
        return `<pre class="mermaid">${definition}</pre>`
      },
    )
  }

  // Already has a mermaid script? No injection needed.
  if (/<script\b[^>]*\bsrc\s*=\s*["'][^"']*mermaid[^"']*["']/i.test(result)) return result

  const mermaidTag = `<script src="https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js"></script>`

  // Inject before </body> if present, otherwise append
  if (/<\/body>/i.test(result)) {
    return result.replace(/<\/body>/i, `${mermaidTag}\n</body>`)
  }
  return result + `\n${mermaidTag}`
}

function wrapBlankDocStylesIfNeeded(html: string): string {
  if (!/data-blank-doc/i.test(html)) return html
  const styleBlock =
    `<style data-html-docs-blank-doc-styles>` +
    BLANK_DOC_STYLESHEET +
    // Outside shadow DOM the :host / .shadow-content rules don't apply
    // to <body>. Restate the base palette here so present / share /
    // export views match the editor canvas instead of falling back to
    // a stark white iframe body that lets whatever is behind it show
    // through (the symptom in the present-mode screenshot).
    `\nbody{font-family:'Inter',ui-sans-serif,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#1a1915;background:#faf9f5;margin:0;-webkit-font-smoothing:antialiased;}\n` +
    `</style>`
  if (/<\/head>/i.test(html)) {
    return html.replace(/<\/head>/i, `${styleBlock}</head>`)
  }
  // No <head> — html_content is the bare article fragment from
  // createBlankDocument (hasn't been through cheerio yet). Wrap in a
  // proper HTML5 doc so the stylesheet has somewhere to live.
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Document</title>
${styleBlock}
</head>
<body>${html}</body>
</html>`
}

/**
 * Update document visibility. Owner-only by default; admins can change any
 * doc's visibility.
 */
export async function updateDocumentVisibility(documentId: string, visibility: 'private' | 'unlisted' | 'public') {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    throw new Error('Must be logged in to change visibility')
  }

  if (isAdmin(user)) {
    const admin = createAdminClient()
    const { error } = await admin
      .from('documents')
      .update({ visibility, updated_at: new Date().toISOString() })
      .eq('id', documentId)
    if (error) {
      console.error('[v0] Update visibility (admin) error:', error)
      throw error
    }
    await bustDocumentCache(documentId)
    return true
  }

  const { error } = await supabase
    .from('documents')
    .update({ visibility, updated_at: new Date().toISOString() })
    .eq('id', documentId)
    .eq('owner_id', user.id)

  if (error) {
    console.error('[v0] Update visibility error:', error)
    throw error
  }

  await bustDocumentCache(documentId)
  return true
}

/**
 * Toggle whether anyone with the share link can EDIT (not just view)
 * the doc. Owner-only by default; admins can flip any doc.
 *
 * Effective only when the doc is non-private:
 *   • visibility='public' + share_can_edit=true → any visitor edits
 *   • visibility='unlisted' + share_can_edit=true → anyone with the
 *     ?token= query param edits
 *   • visibility='private' → no effect (non-owners can't even view)
 *
 * The view/edit gate lives in app/d/[id]/page.tsx; this action is
 * just the persistence side.
 */
export async function updateShareCanEdit(documentId: string, canEdit: boolean) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    throw new Error('Must be logged in to change share permissions')
  }

  if (isAdmin(user)) {
    const admin = createAdminClient()
    const { error } = await admin
      .from('documents')
      .update({ share_can_edit: canEdit, updated_at: new Date().toISOString() })
      .eq('id', documentId)
    if (error) {
      console.error('[v0] Update share_can_edit (admin) error:', error)
      throw error
    }
    await bustDocumentCache(documentId)
    return true
  }

  const { error } = await supabase
    .from('documents')
    .update({ share_can_edit: canEdit, updated_at: new Date().toISOString() })
    .eq('id', documentId)
    .eq('owner_id', user.id)

  if (error) {
    console.error('[v0] Update share_can_edit error:', error)
    throw error
  }

  await bustDocumentCache(documentId)
  return true
}

/**
 * Re-detect editable regions in an existing document.
 * Reconstructs the full HTML, runs it through the latest parser, and replaces
 * the document's regions. Existing edits are preserved by mapping content
 * from old regions to new ones where keys match.
 */
export async function redetectRegions(documentId: string) {
  const supabase = await createClient()
  
  // Fetch current document and its regions
  const { data: document, error: docError } = await supabase
    .from('documents')
    .select('*')
    .eq('id', documentId)
    .single()
  
  if (docError || !document) {
    throw new Error('Document not found')
  }
  
  let oldRegions: EditableRegion[] = []
  try {
    oldRegions = await fetchAllRegions<EditableRegion>(supabase, documentId, '*')
  } catch (e) {
    console.error('[v0] redetectRegions fetch error:', e)
  }

  // Reconstruct full HTML from current shell + region content
  const oldRegionMap = oldRegions.reduce((acc, r) => {
    acc[r.region_key] = r.content
    return acc
  }, {} as Record<string, string>)
  
  // For an auto-snapshotted SPA, the editable shell has no scripts (they were
  // stripped at snapshot time), so reconstructing from it can't reproduce the
  // app. Re-snapshot from the preserved original instead.
  const existingSourceHtml: string | null = document.source_html ?? null
  const fullHtml = existingSourceHtml
    ? existingSourceHtml
    : reconstructHtml(document.html_content, oldRegionMap)

  // Run the Tailwind precompile in case the doc was imported before the
  // precompile-resolution fix (commit ac161f4). Without this, hitting
  // "redetect regions" on an old broken doc rebuilds the shell but leaves
  // the unprocessed CDN script intact, so the doc still renders unstyled.
  // No-op if the script's already been replaced.
  const preparedHtml = await precompileTailwindForHtml(fullHtml)

  // Re-parse with latest parser. Preserve inline scripts — the document
  // already lives in our database, so we trust its existing content
  // (same posture as paste/upload import). Without this, redetecting
  // regions on a JS-driven SPA permanently strips its inline scripts.
  let { shellHtml, regions: newRegions } = parseHtml(preparedHtml, { allowInlineScripts: true })

  // Re-snapshot when this is (or becomes) a script-generated SPA: either it
  // already had a preserved source, or the reparse shows the SPA signature
  // (an older doc imported before auto-snapshot existed). Keep source_html
  // pointing at the pre-render source.
  let sourceHtml: string | null = existingSourceHtml
  if (existingSourceHtml || isSpaCandidate(shellHtml, newRegions)) {
    const snapshot = await snapshotSpaHtml(preparedHtml)
    if (snapshot) {
      sourceHtml = preparedHtml
      const reParsed = parseHtml(snapshot, { allowInlineScripts: false })
      shellHtml = reParsed.shellHtml
      newRegions = reParsed.regions
    }
  }

  // Update document's html_content to new shell
  const { error: updateError } = await supabase
    .from('documents')
    .update({
      html_content: shellHtml,
      updated_at: new Date().toISOString(),
      // Only touch the column when there's a source to record, so redetect on
      // ordinary docs never depends on the migration.
      ...(sourceHtml ? { source_html: sourceHtml } : {}),
    })
    .eq('id', documentId)
  
  if (updateError) {
    console.error('[v0] Update document HTML error:', updateError)
    throw updateError
  }
  
  // Delete old regions and insert new ones
  await supabase
    .from('editable_regions')
    .delete()
    .eq('document_id', documentId)
  
  const regionInserts = Object.entries(newRegions).map(([regionKey, content]) => ({
    document_id: documentId,
    region_key: regionKey,
    content,
  }))
  
  if (regionInserts.length > 0) {
    try {
      await insertRegionsBatched(supabase, regionInserts)
    } catch (insertError) {
      console.error('[v0] Insert new regions error:', insertError)
      throw insertError
    }
  }

  await bustDocumentCache(documentId)
  return {
    regionCount: regionInserts.length,
    previousCount: oldRegions.length,
  }
}

async function createDocumentVersionSnapshotAdmin(
  admin: ReturnType<typeof createAdminClient>,
  documentId: string,
  userId: string | null,
): Promise<number | null> {
  const { data: document, error: docError } = await admin
    .from('documents')
    .select('id, title, html_content')
    .eq('id', documentId)
    .single()

  if (docError || !document) {
    console.error('[v0] Beautify snapshot document read error:', docError)
    return null
  }

  let regions: Array<Pick<EditableRegion, 'region_key' | 'content'>> = []
  try {
    regions = await fetchAllRegions(admin, documentId, 'region_key, content')
  } catch (error) {
    console.error('[v0] Beautify snapshot regions read error:', error)
    return null
  }

  const { data: versionData, error: versionError } = await admin
    .from('document_versions')
    .select('version_number')
    .eq('document_id', documentId)
    .order('version_number', { ascending: false })
    .limit(1)

  if (versionError) {
    console.error('[v0] Beautify snapshot version lookup error:', versionError)
    return null
  }

  const nextVersion = (versionData?.[0]?.version_number || 0) + 1
  const { error: insertError } = await admin
    .from('document_versions')
    .insert({
      document_id: documentId,
      version_number: nextVersion,
      snapshot: {
        title: document.title,
        html_content: document.html_content,
        regions: regions.map((region) => ({
          region_key: region.region_key,
          content: region.content,
        })),
      },
      created_by: userId,
    })

  if (insertError) {
    console.error('[v0] Beautify snapshot insert error:', insertError)
    return null
  }

  return nextVersion
}

async function createRollbackDocumentCopyAdmin(
  admin: ReturnType<typeof createAdminClient>,
  document: Document,
  regions: Array<Pick<EditableRegion, 'region_key' | 'content'>>,
  ownerId: string,
): Promise<string | null> {
  const timestamp = new Date().toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
  const { data: backup, error: backupError } = await admin
    .from('documents')
    .insert({
      owner_id: ownerId,
      title: `Rollback copy: ${document.title} (${timestamp})`,
      html_content: document.html_content,
      visibility: 'private',
      is_blank: Boolean(document.is_blank),
      source: 'blank',
    })
    .select('id')
    .single()

  if (backupError || !backup) {
    console.error('[v0] Beautify rollback document insert error:', backupError)
    return null
  }

  const backupRows = regions.map((region) => ({
    document_id: backup.id,
    region_key: region.region_key,
    content: region.content,
  }))

  if (backupRows.length > 0) {
    try {
      await insertRegionsBatched(admin, backupRows)
    } catch (error) {
      console.error('[v0] Beautify rollback document region insert error:', error)
      await admin.from('documents').delete().eq('id', backup.id)
      return null
    }
  }

  await bustDocumentCache(backup.id)
  return backup.id
}

async function canBeautifyDocument(
  admin: ReturnType<typeof createAdminClient>,
  documentId: string,
  ownerId: string | null,
  user: { id: string; email: string | null | undefined },
) {
  if (isAdmin(user) || ownerId === user.id) return true

  const { data: collaborator } = await admin
    .from('document_collaborators')
    .select('id')
    .eq('document_id', documentId)
    .eq('user_id', user.id)
    .in('role', ['editor', 'admin'])
    .maybeSingle()

  return Boolean(collaborator)
}

/**
 * Generate a preview of what a beautified document would look like,
 * without writing anything to the database. Returns the fully rendered
 * HTML string that can be shown in a preview iframe.
 *
 * The user can then decide to accept (which calls beautifyDocument
 * to do the actual DB write) or cancel.
 */
export async function previewBeautify(
  documentId: string,
  template: BeautifyTemplateId = 'auto',
  instructions = '',
  provider: BeautifyProviderId = DEFAULT_BEAUTIFY_PROVIDER,
): Promise<{ ok: true; html: string } | { ok: false; error: string }> {
  try {
    const userClient = await createClient()
    const {
      data: { user },
    } = await userClient.auth.getUser()
    if (!user) return { ok: false, error: 'Sign in to preview.' }

    const admin = createAdminClient()
    const { data: doc, error: docError } = await admin
      .from('documents')
      .select('title, html_content, is_blank, owner_id, editor_engine')
      .eq('id', documentId)
      .single()
    if (docError || !doc) return { ok: false, error: 'Document not found.' }

    if (!(await canBeautifyDocument(admin, documentId, doc.owner_id, user))) {
      return { ok: false, error: 'No edit access.' }
    }
    if (doc.editor_engine === 'structured') {
      return {
        ok: false,
        error:
          'Structured documents are beautified through Docsmith semantic proposals, not whole-page HTML replacement.',
      }
    }

    let regions: Array<Pick<EditableRegion, 'region_key' | 'content'>> = []
    try {
      regions = await fetchAllRegions(admin, documentId, 'region_key, content')
    } catch {
      return { ok: false, error: 'Could not read regions.' }
    }

    const regionMap = regions.reduce((acc, r) => {
      acc[r.region_key] = stripCommentHighlights(r.content)
      return acc
    }, {} as Record<string, string>)

    const sourceHtml = wrapBlankDocStylesIfNeeded(
      reconstructHtml(doc.html_content, regionMap),
    )

    if (sourceHtml.length > BEAUTIFY_DOCUMENT_MAX_SOURCE_CHARS) {
      return { ok: false, error: 'Document is too large to preview.' }
    }

    let redesignedHtml = await redesignSourceWithOpenAI(
      sourceHtml,
      doc.title,
      'Existing document',
      { template, instructions, provider },
    )

    if (template === 'slide-deck') {
      redesignedHtml = injectTrustedSlideNavigation(redesignedHtml)
    }

    const preparedHtml = await precompileTailwindForHtml(redesignedHtml)
    return { ok: true, html: preparedHtml }
  } catch (error) {
    console.error('[previewBeautify] error:', error)
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Preview failed.',
    }
  }
}

export async function beautifyDocument(
  documentId: string,
  template: BeautifyTemplateId = 'auto',
  instructions = '',
  provider: BeautifyProviderId = DEFAULT_BEAUTIFY_PROVIDER,
  // The HTML the user already previewed (from previewBeautify). When present
  // we persist it directly instead of re-running the model — applying a
  // preview should be a DB write, not a second generation pass.
  precomputedHtml?: string,
): Promise<BeautifyDocumentResult> {
  try {
    const userClient = await createClient()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) {
      return { ok: false, error: 'Sign in to beautify documents with AI.' }
    }

    const admin = createAdminClient()
    const { data: document, error: docError } = await admin
      .from('documents')
      .select('*')
      .eq('id', documentId)
      .single()

    if (docError || !document) {
      return { ok: false, error: 'Document not found.' }
    }

    if (!(await canBeautifyDocument(admin, documentId, document.owner_id, user))) {
      return { ok: false, error: 'You do not have edit access to this document.' }
    }
    if (document.editor_engine === 'structured') {
      return {
        ok: false,
        error:
          'Structured documents are beautified through Docsmith semantic proposals, not whole-page HTML replacement.',
      }
    }

    // Credit gate only when this call runs the model. Applying a
    // precomputed preview is a DB write — the preview route already
    // debited for the generation.
    if (!precomputedHtml) {
      const creditGate = await checkAndDebitCredits(admin, user.id, 'beautify', documentId)
      if (!creditGate.ok) {
        return {
          ok: false,
          error: `Out of AI credits (${creditGate.used}/${creditGate.allowance} used). Upgrade your plan to keep beautifying.`,
        }
      }
    }

    if (document.owner_id === null) {
      await admin
        .from('documents')
        .update({ owner_id: user.id, visibility: 'private' })
        .eq('id', documentId)
        .is('owner_id', null)
    }

    let oldRegions: Array<Pick<EditableRegion, 'region_key' | 'content'>> = []
    try {
      oldRegions = await fetchAllRegions(admin, documentId, 'region_key, content')
    } catch (error) {
      console.error('[v0] Beautify regions read error:', error)
      return { ok: false, error: 'Could not read the document regions.' }
    }

    const oldRegionMap = oldRegions.reduce((acc, region) => {
      acc[region.region_key] = stripCommentHighlights(region.content)
      return acc
    }, {} as Record<string, string>)
    const sourceHtml = wrapBlankDocStylesIfNeeded(
      reconstructHtml(document.html_content, oldRegionMap),
    )

    if (sourceHtml.length > BEAUTIFY_DOCUMENT_MAX_SOURCE_CHARS) {
      return {
        ok: false,
        error: 'This document is too large to beautify in one pass. Try splitting it into sections.',
      }
    }

    const rollbackVersionNumber = await createDocumentVersionSnapshotAdmin(
      admin,
      documentId,
      user.id,
    )
    const rollbackDocumentId = rollbackVersionNumber
      ? null
      : await createRollbackDocumentCopyAdmin(admin, document as Document, oldRegions, user.id)

    if (!rollbackVersionNumber && !rollbackDocumentId) {
      return {
        ok: false,
        error: 'Could not save a rollback version or backup copy, so the document was not transformed.',
      }
    }

    let preparedHtml: string
    if (precomputedHtml && precomputedHtml.trim()) {
      // Fast path: reuse the previewed HTML verbatim. previewBeautify already
      // ran redesignSourceWithOpenAI (+ slide-nav injection) and precompiled
      // Tailwind, so there is nothing left to generate — skip straight to the
      // DB write. This is what makes Apply fast after a preview.
      preparedHtml = precomputedHtml
    } else {
      let redesignedHtml = await redesignSourceWithOpenAI(sourceHtml, document.title, 'Existing document', {
        template,
        instructions,
        provider,
      })

      if (template === 'slide-deck') {
        redesignedHtml = injectTrustedSlideNavigation(redesignedHtml)
      }

      preparedHtml = await precompileTailwindForHtml(redesignedHtml)
    }

    const { shellHtml, regions: newRegions } = parseHtml(preparedHtml, {
      allowInlineScripts: template === 'slide-deck',
    })
    const restoreOriginalAfterFailure = async () => {
      await admin
        .from('documents')
        .update({
          html_content: document.html_content,
          is_blank: Boolean(document.is_blank),
          updated_at: new Date().toISOString(),
        })
        .eq('id', documentId)
      await admin
        .from('editable_regions')
        .delete()
        .eq('document_id', documentId)
      if (oldRegions.length > 0) {
        await insertRegionsBatched(
          admin,
          oldRegions.map((region) => ({
            document_id: documentId,
            region_key: region.region_key,
            content: region.content,
          })),
        )
      }
      await bustDocumentCache(documentId)
    }

    const { error: updateError } = await admin
      .from('documents')
      .update({
        html_content: shellHtml,
        is_blank: false,
        updated_at: new Date().toISOString(),
      })
      .eq('id', documentId)

    if (updateError) {
      console.error('[v0] Beautify document update error:', updateError)
      return { ok: false, error: 'Could not replace the document HTML.' }
    }

    const { error: deleteError } = await admin
      .from('editable_regions')
      .delete()
      .eq('document_id', documentId)

    if (deleteError) {
      console.error('[v0] Beautify old-region delete error:', deleteError)
      await restoreOriginalAfterFailure().catch((error) => {
        console.error('[v0] Beautify rollback after delete failure failed:', error)
      })
      return { ok: false, error: 'Could not replace the old editable regions.' }
    }

    const regionRows = Object.entries(newRegions).map(([regionKey, content]) => ({
      document_id: documentId,
      region_key: regionKey,
      content,
    }))

    if (regionRows.length > 0) {
      try {
        await insertRegionsBatched(admin, regionRows)
      } catch (error) {
        console.error('[v0] Beautify new-region insert error:', error)
        await restoreOriginalAfterFailure().catch((rollbackError) => {
          console.error('[v0] Beautify rollback after insert failure failed:', rollbackError)
        })
        return { ok: false, error: 'Could not save the new editable regions.' }
      }
    }

    const postTransformVersion = await createDocumentVersionSnapshotAdmin(
      admin,
      documentId,
      user.id,
    )
    if (!postTransformVersion) {
      console.error('[v0] Beautify post-transform version snapshot failed')
    }

    await bustDocumentCache(documentId)
    revalidatePath(`/documents/${documentId}`)

    const { data: updatedDocument, error: updatedError } = await admin
      .from('documents')
      .select('*')
      .eq('id', documentId)
      .single()

    if (updatedError || !updatedDocument) {
      return { ok: false, error: 'Document transformed, but could not reload it.' }
    }

    const updatedRegions = await fetchAllRegions<EditableRegion>(admin, documentId, '*')

    return {
      ok: true,
      document: {
        ...updatedDocument,
        regions: updatedRegions,
      } as DocumentWithRegions,
      rollbackVersionNumber,
      rollbackDocumentId,
    }
  } catch (error) {
    console.error('[v0] Beautify document error:', error)
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Failed to beautify document.',
    }
  }
}

/**
 * Claim an anonymous document (transfer ownership). Idempotent: if the
 * caller already owns it, or someone else does, this is a silent no-op so
 * page reloads with `?claim=true` don't 500.
 */
export async function claimDocument(documentId: string): Promise<boolean> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) return false

  const { data: doc } = await supabase
    .from('documents')
    .select('owner_id, published_slug')
    .eq('id', documentId)
    .single()

  // Already owned (by anyone) — nothing to do.
  if (doc?.owner_id) return doc.owner_id === user.id

  // Claiming an anon-published doc adds a live page to the account
  // without passing publishDocument — apply the same plan gate.
  if (doc?.published_slug) {
    const gate = await canPublishNewPage(createAdminClient(), user.id)
    if (!gate.ok) return false
  }

  const { error } = await supabase
    .from('documents')
    .update({
      owner_id: user.id,
      visibility: 'private',
      updated_at: new Date().toISOString(),
    })
    .eq('id', documentId)
    .is('owner_id', null)

  if (error) {
    console.error('[v0] Claim document error:', error)
    return false
  }

  return true
}

// ─────────────────────────────────────────────────────────────────────────────
// Region structure mutations (right-click menu actions)
// ─────────────────────────────────────────────────────────────────────────────
//
// All three helpers below mutate the document's shell HTML (the one stored in
// `documents.html_content`) using cheerio, then keep `editable_regions` in
// sync. They return the new region's key (or null) so the caller can refresh
// the page or focus the new region.

export type RegionMutationResult =
  | {
      ok: true
      // The full new html_content after the mutation. Returned so the
      // client can `setDocument({ html_content: newHtml, regions: ... })`
      // directly instead of waiting for a router.refresh + RSC roundtrip.
      newHtml: string
      // For duplicate / insert: the region key that was just created and,
      // for duplicate, the content carried over from the source region.
      // For insertOnly types (divider/image/embed) this is the TRAIL
      // paragraph's key (the focus target), not the inserted block's
      // key — see `mediaRegionKey` for that.
      newRegionKey?: string
      newRegionContent?: string
      // For insertOnly inserts (divider/image/embed via slash menu OR
      // + button), the region key of the actual inserted block (figure,
      // iframe, hr). Distinct from `newRegionKey` (which is the trail).
      // Used by the client to target follow-up work like an image upload
      // that needs to swap the figure's <img src>.
      mediaRegionKey?: string
      // Sanitized content belonging to mediaRegionKey. HTML / SVG blocks
      // need this because newRegionContent belongs to the trailing focus
      // paragraph for insert-only blocks.
      mediaRegionContent?: string
    }
  | { ok: false; error: string }

/**
 * Load the document shell via the service-role admin client AND verify
 * that the caller (from the user-session client) actually owns the doc.
 *
 * Why admin: the structural mutations below need to UPDATE documents and
 * INSERT into editable_regions, and the project's RLS policies don't
 * uniformly grant those to owners (typing works because UPDATE on
 * editable_regions is allowed, but duplicate/insert weren't going through).
 * Doing the writes through the admin client bypasses RLS; the explicit
 * owner check below is what keeps it safe.
 */
async function loadShellAsOwner(documentId: string) {
  const userClient = await createClient()
  const {
    data: { user },
  } = await userClient.auth.getUser()
  if (!user) {
    return { ok: false as const, error: 'Sign in to edit this document' }
  }

  const admin = createAdminClient()
  const { data: doc, error } = await admin
    .from('documents')
    .select('id, owner_id, html_content')
    .eq('id', documentId)
    .single()
  if (error || !doc) {
    return { ok: false as const, error: 'Document not found' }
  }

  // Four valid cases:
  //   • doc owner === caller — straightforward edit access
  //   • doc has no owner — created anonymously, anyone signed in can claim
  //     by editing (matches the `claimDocument` flow elsewhere)
  //   • caller is in the admin allowlist — can edit anyone's doc
  //   • otherwise — refuse
  if (doc.owner_id !== null && doc.owner_id !== user.id && !isAdmin(user)) {
    return { ok: false as const, error: 'You do not have edit access to this document' }
  }

  // Auto-claim ownerless docs on first structural mutation so they show up
  // in the caller's library going forward. Best-effort; ignore failure.
  if (doc.owner_id === null) {
    await admin
      .from('documents')
      .update({ owner_id: user.id })
      .eq('id', documentId)
      .is('owner_id', null)
  }

  return {
    ok: true as const,
    admin,
    html: doc.html_content as string,
  }
}

/**
 * Persist the row/shell effects computed by the shared mutation engine
 * (@html-docs/editor/mutations) in one compare-and-swap transaction. The
 * shell and all affected region rows either commit together or not at all.
 */
async function persistMutationEffects(
  admin: ReturnType<typeof createAdminClient>,
  documentId: string,
  expectedHtml: string,
  effects: MutationEffects,
) {
  // Preferred path: one PostgreSQL transaction with a compare-and-swap on
  // documents.html_content. This prevents two structural edits from silently
  // overwriting one another and guarantees the shell and region rows commit
  // together. See scripts/sql/region_editor_reliability.sql.
  const { data: applied, error: rpcError } = await admin.rpc(
    'apply_region_mutation',
    {
      p_document_id: documentId,
      p_expected_html: expectedHtml,
      p_new_html: effects.newHtml,
      p_update_regions: effects.updateRegions,
      p_insert_regions: effects.insertRegions,
      p_delete_region_keys: effects.deleteRegionKeys,
    },
  )
  if (!rpcError) {
    if (applied !== true) {
      throw new Error(
        'Document changed in another session. Refresh and retry this block action.',
      )
    }
    await reconcileRegionYjsOrDowngrade(
      admin,
      documentId,
      'structural mutation',
    )
    return
  }

  // Never fall back to separate row + shell writes. Structural operations can
  // overlap (paste image -> Enter -> markdown list is a common sequence), and
  // the legacy multi-statement path lets a later stale shell overwrite a
  // freshly inserted figure. Failing this one action is recoverable; silently
  // dropping document structure is not.
  const rpcUnavailable =
    rpcError.code === 'PGRST202' ||
    (/apply_region_mutation/i.test(rpcError.message || '') &&
      /schema cache|could not find|does not exist/i.test(rpcError.message || ''))
  if (!rpcUnavailable) throw rpcError
  throw new Error(
    'Safe document editing is temporarily unavailable. Apply scripts/sql/region_editor_reliability.sql and retry.',
  )
}

/**
 * Insert a copy of an existing region directly after the original. The new
 * region gets a fresh key but starts with the same content.
 */
export async function duplicateRegion(
  documentId: string,
  regionKey: string,
): Promise<RegionMutationResult> {
  try {
    const loaded = await loadShellAsOwner(documentId)
    if (!loaded.ok) return loaded
    const { admin, html } = loaded

    // Pull the source content from `editable_regions` rather than the shell
    // (the shell only holds the {{placeholder}}). Fall back to empty.
    const { data: srcRow } = await admin
      .from('editable_regions')
      .select('content')
      .eq('document_id', documentId)
      .eq('region_key', regionKey)
      .single()
    const sourceContent: string = srcRow?.content ?? ''

    const result = applyStructuralOp(html, { kind: 'duplicate', regionKey, sourceContent })
    if (!result.ok) return result

    await persistMutationEffects(admin, documentId, html, result)
    await bustDocumentCache(documentId)
    return {
      ok: true,
      newHtml: result.newHtml,
      newRegionKey: result.newRegionKey,
      newRegionContent: result.newRegionContent,
    }
  } catch (error) {
    console.error('[v0] duplicateRegion error:', error)
    return { ok: false, error: (error as Error).message ?? 'Duplicate failed' }
  }
}

/**
 * Insert an empty <p> region directly after the given region. Default tag
 * is <p> because that's the most common "add a paragraph" need; callers can
 * later promote it via the slash menu or block menu's "Turn into" submenu.
 *
 * For block-type-aware inserts (lists with wrapping, callouts with
 * className, etc.), use insertBlockAfter instead.
 */
export async function insertEmptyRegion(
  documentId: string,
  afterRegionKey: string,
  tagName: 'p' | 'h1' | 'h2' | 'h3' | 'blockquote' = 'p',
  clientKey?: string,
): Promise<RegionMutationResult> {
  try {
    const loaded = await loadShellAsOwner(documentId)
    if (!loaded.ok) return loaded
    const { admin, html } = loaded

    // clientKey: optimistic UI patches local state with a client-generated
    // key BEFORE the server responds; the persisted row must match it or
    // typing into the optimistic block silently fails to persist.
    const result = applyStructuralOp(html, {
      kind: 'insertEmpty',
      afterRegionKey,
      tagName,
      clientKey,
    })
    if (!result.ok) return result

    await persistMutationEffects(admin, documentId, html, result)
    await bustDocumentCache(documentId)
    return {
      ok: true,
      newHtml: result.newHtml,
      newRegionKey: result.newRegionKey,
      newRegionContent: result.newRegionContent,
    }
  } catch (error) {
    console.error('[v0] insertEmptyRegion error:', error)
    return { ok: false, error: (error as Error).message ?? 'Insert failed' }
  }
}

// buildBlockHtml moved to @html-docs/editor/mutations — the engine owns all
// block-snippet construction so web and desktop produce identical output.
// (See the engine for the hard-won placeholder rules: shell always carries
// {{placeholder}}, initialContent lives in the region ROW — commit 02453e0.)

/**
 * Insert a new block of `blockTypeId` directly after the given region.
 * Block-type-aware version of insertEmptyRegion — handles list wrapping
 * (li → wrapped in ul/ol; coalesces with adjacent same-list-type
 * sibling), className for callouts/todos, and initialContent for self-
 * filling blocks (todo checkbox, code element, divider).
 */
export async function insertBlockAfter(
  documentId: string,
  afterRegionKey: string,
  blockTypeId: BlockTypeId,
  mediaUrl?: string,
  blockContent?: string,
): Promise<RegionMutationResult> {
  try {
    const loaded = await loadShellAsOwner(documentId)
    if (!loaded.ok) return loaded
    const { admin, html } = loaded

    const result = applyStructuralOp(html, {
      kind: 'insertBlockAfter',
      afterRegionKey,
      blockTypeId,
      mediaUrl,
      blockContent,
    })
    if (!result.ok) return result

    await persistMutationEffects(admin, documentId, html, result)
    await bustDocumentCache(documentId)
    return {
      ok: true,
      newHtml: result.newHtml,
      newRegionKey: result.newRegionKey,
      newRegionContent: result.newRegionContent,
      // For insertOnly types the media key is the inserted block (figure /
      // iframe / hr); newRegionKey is the trailing focus paragraph.
      mediaRegionKey: result.mediaRegionKey,
      mediaRegionContent: result.mediaRegionContent,
    }
  } catch (error) {
    console.error('[v0] insertBlockAfter error:', error)
    return { ok: false, error: (error as Error).message ?? 'Insert failed' }
  }
}

/**
 * Atomic non-blank slash insert: write the cleaned current-region
 * content (everything BEFORE the "/") AND insert the new block of
 * `blockTypeId` after it, in one round-trip. Replaces the prior
 * client-side serial pair (updateRegion → insertBlockAfter) so the
 * slash menu pays a single network + Cheerio + Supabase cost instead
 * of two.
 *
 * Returns the same RegionMutationResult shape as insertBlockAfter so
 * the client can handle both the existing region's new content (echo
 * of currentContent) and the newly-inserted region's key/content via
 * the optimistic apply path.
 */
export async function commitSlashInsertAfter(
  documentId: string,
  regionKey: string,
  currentContent: string,
  blockTypeId: BlockTypeId,
  mediaUrl?: string,
  blockContent?: string,
): Promise<RegionMutationResult> {
  try {
    const loaded = await loadShellAsOwner(documentId)
    if (!loaded.ok) return loaded
    const { admin, html } = loaded

    // The engine strips comment highlights from currentContent and folds
    // the pre-slash write into updateRegions, so the row update and the
    // block insert persist through the same effects pass.
    const result = applyStructuralOp(html, {
      kind: 'commitSlashInsertAfter',
      regionKey,
      currentContent,
      blockTypeId,
      mediaUrl,
      blockContent,
    })
    if (!result.ok) return result

    await persistMutationEffects(admin, documentId, html, result)
    await bustDocumentCache(documentId)
    return {
      ok: true,
      newHtml: result.newHtml,
      newRegionKey: result.newRegionKey,
      newRegionContent: result.newRegionContent,
      mediaRegionKey: result.mediaRegionKey,
      mediaRegionContent: result.mediaRegionContent,
    }
  } catch (error) {
    console.error('[v0] commitSlashInsertAfter error:', error)
    return { ok: false, error: (error as Error).message ?? 'Insert failed' }
  }
}

/**
 * Convert an existing region to a different block type. Preserves the
 * region key and content. For list items (bullet/numbered), auto-wraps
 * the new <li> in a fresh <ul>/<ol> if the surrounding siblings aren't
 * already a matching list (and unwraps when converting away from a list).
 *
 * If the conversion target has `initialContent` (todo, code) and the
 * region is currently empty, the initialContent is applied. If the
 * region has user text, that text is preserved inside the new tag.
 */

/**
 * Upgrade a region's wrapper element from <p> to <div> in the shell HTML.
 * Used by the Refine with AI flow when the LLM returns block-level content
 * (e.g. <ul>, <ol>, <table>, <blockquote>) that can't live inside a <p>.
 * A <div> wrapper can hold any block-level children.
 *
 * No-ops silently if the wrapper is already a non-<p> element.
 */
export async function upgradeRegionToDivWrapper(
  documentId: string,
  regionKey: string,
): Promise<RegionMutationResult> {
  try {
    const loaded = await loadShellAsOwner(documentId)
    if (!loaded.ok) return loaded
    const { admin, html } = loaded

    const result = applyStructuralOp(html, { kind: 'upgradeToDivWrapper', regionKey })
    if (!result.ok) return result

    // Note: this action has never busted the document cache (the Refine
    // flow that calls it refetches explicitly), so don't start here.
    await persistMutationEffects(admin, documentId, html, result)
    return { ok: true, newHtml: result.newHtml }
  } catch (e) {
    console.error('[upgradeRegionToDivWrapper]', e)
    return { ok: false, error: e instanceof Error ? e.message : 'Unknown error' }
  }
}

/**
 * Merge block-level inline styles onto a region's wrapper element in the SHELL
 * (e.g. text-align for alignment, margin-left for indent). These live on the
 * region element itself — NOT its innerHTML — so the normal per-region save
 * (which persists only innerHTML) drops them. This writes them into the shell
 * html_content so they survive reload. Pass a value of null to remove a prop.
 */
export async function setRegionStyle(
  documentId: string,
  regionKey: string,
  patch: Record<string, string | null>,
): Promise<{ ok: true; newHtml: string } | { ok: false; error: string }> {
  try {
    const loaded = await loadShellAsOwner(documentId)
    if (!loaded.ok) return loaded
    const { admin, html } = loaded

    // Fragment mode (isDocument=false) — do NOT wrap in <html>/<body>, which
    // would corrupt the shell fragment + its {{region-xxx}} placeholders.
    const $ = cheerio.load(html, undefined, false)
    const el = $(`[data-editable-region="${regionKey}"]`).first()
    if (!el.length) return { ok: false, error: 'Region not found' }

    const validatedPatch: Record<string, string | null> = {}
    for (const [rawKey, rawValue] of Object.entries(patch)) {
      const key = rawKey.trim().toLowerCase()
      if (
        ![
          'text-align',
          'margin-left',
          'line-height',
          'color',
          'background-color',
        ].includes(key)
      ) {
        return { ok: false, error: `Unsupported block style: ${key}` }
      }
      if (rawValue === null || rawValue === '') {
        validatedPatch[key] = null
        continue
      }
      const value = rawValue.trim().toLowerCase()
      const valid =
        (key === 'text-align' &&
          ['left', 'center', 'right', 'justify'].includes(value)) ||
        (key === 'margin-left' &&
          /^(?:0|[1-9]\d{0,2}|400)px$/.test(value) &&
          Number.parseInt(value, 10) <= 400) ||
        (key === 'line-height' &&
          ['1', '1.15', '1.5', '2'].includes(value)) ||
        ((key === 'color' || key === 'background-color') &&
          (/^#[0-9a-f]{6}$/.test(value) ||
            ['transparent', 'inherit'].includes(value)))
      if (!valid) return { ok: false, error: `Invalid value for ${key}.` }
      validatedPatch[key] = value
    }

    // Parse → merge → serialize the inline style.
    const style: Record<string, string> = {}
    for (const decl of (el.attr('style') || '').split(';')) {
      const i = decl.indexOf(':')
      if (i > 0) style[decl.slice(0, i).trim().toLowerCase()] = decl.slice(i + 1).trim()
    }
    for (const [k, v] of Object.entries(validatedPatch)) {
      const key = k.trim().toLowerCase()
      if (v === null || v === '') delete style[key]
      else style[key] = v
    }
    const serialized = Object.entries(style)
      .map(([k, v]) => `${k}: ${v}`)
      .join('; ')
    if (serialized) el.attr('style', serialized)
    else el.removeAttr('style')

    const newHtml = $.html()
    const effects: MutationEffects = {
      ok: true,
      newHtml,
      shellChanged: newHtml !== html,
      updateRegions: {},
      insertRegions: {},
      deleteRegionKeys: [],
    }
    await persistMutationEffects(admin, documentId, html, effects)
    await bustDocumentCache(documentId)
    return { ok: true, newHtml }
  } catch (error) {
    console.error('[v0] setRegionStyle error:', error)
    return { ok: false, error: (error as Error).message ?? 'Set style failed' }
  }
}

export async function updateNotionPageSettings(
  documentId: string,
  patch: Partial<{
    font: 'default' | 'serif' | 'mono'
    smallText: boolean
    fullWidth: boolean
    locked: boolean
  }>,
): Promise<{ ok: true; newHtml: string } | { ok: false; error: string }> {
  try {
    const loaded = await loadShellAsOwner(documentId)
    if (!loaded.ok) return loaded
    const { admin, html } = loaded
    const $ = cheerio.load(html, undefined, false)
    const article = $('article[data-blank-doc]').not('[data-canvas]').first()
    if (!article.length) {
      return {
        ok: false,
        error: 'Page settings are only available for Notion-style documents.',
      }
    }

    if (patch.font !== undefined) {
      if (!['default', 'serif', 'mono'].includes(patch.font)) {
        return { ok: false, error: 'Unsupported page font.' }
      }
      if (patch.font === 'default') article.removeAttr('data-notion-font')
      else article.attr('data-notion-font', patch.font)
    }
    const booleanAttrs: Array<[keyof typeof patch, string]> = [
      ['smallText', 'data-small-text'],
      ['fullWidth', 'data-full-width'],
      ['locked', 'data-page-locked'],
    ]
    for (const [key, attr] of booleanAttrs) {
      if (patch[key] === undefined) continue
      if (patch[key]) article.attr(attr, 'true')
      else article.removeAttr(attr)
    }

    const newHtml = $.html()
    const effects: MutationEffects = {
      ok: true,
      newHtml,
      shellChanged: newHtml !== html,
      updateRegions: {},
      insertRegions: {},
      deleteRegionKeys: [],
    }
    await persistMutationEffects(admin, documentId, html, effects)
    await bustDocumentCache(documentId)
    return { ok: true, newHtml }
  } catch (error) {
    console.error('[updateNotionPageSettings]', error)
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : 'Could not update page settings.',
    }
  }
}

export async function convertRegionType(
  documentId: string,
  regionKey: string,
  blockTypeId: BlockTypeId,
  mediaUrl?: string,
  blockContent?: string,
): Promise<RegionMutationResult> {
  try {
    const loaded = await loadShellAsOwner(documentId)
    if (!loaded.ok) return loaded
    const { admin, html } = loaded

    // Pull current content so the engine can carry it across the
    // conversion (it drops it itself for insertOnly types).
    const { data: srcRow } = await admin
      .from('editable_regions')
      .select('content')
      .eq('document_id', documentId)
      .eq('region_key', regionKey)
      .single()
    const sourceContent: string = srcRow?.content ?? ''

    const result = applyStructuralOp(html, {
      kind: 'convertType',
      regionKey,
      blockTypeId,
      mediaUrl,
      blockContent,
      sourceContent,
    })
    if (!result.ok) return result

    await persistMutationEffects(admin, documentId, html, result)
    await bustDocumentCache(documentId)
    return {
      ok: true,
      newHtml: result.newHtml,
      // Focus the trailing paragraph for insertOnly types so the user can
      // keep typing below the divider/image/embed; mediaRegionKey is the
      // converted figure/iframe/hr itself.
      newRegionKey: result.newRegionKey,
      newRegionContent: result.newRegionContent,
      mediaRegionKey: result.mediaRegionKey,
      mediaRegionContent: result.mediaRegionContent,
    }
  } catch (error) {
    console.error('[v0] convertRegionType error:', error)
    return { ok: false, error: (error as Error).message ?? 'Convert failed' }
  }
}

export async function commitMarkdownTransform(
  documentId: string,
  regionKey: string,
  blockTypeId: BlockTypeId,
): Promise<RegionMutationResult> {
  try {
    const loaded = await loadShellAsOwner(documentId)
    if (!loaded.ok) return loaded
    const { admin, html } = loaded
    const result = applyStructuralOp(html, {
      kind: 'convertType',
      regionKey,
      blockTypeId,
      sourceContent: '',
    })
    if (!result.ok) return result
    // The opening marker is content, not decoration. Remove it in the same
    // transaction as the shell conversion so reloads cannot resurrect it.
    if (!(regionKey in result.updateRegions)) {
      result.updateRegions[regionKey] = ''
    }
    await persistMutationEffects(admin, documentId, html, result)
    await bustDocumentCache(documentId)
    return {
      ok: true,
      newHtml: result.newHtml,
      newRegionKey: result.newRegionKey,
      newRegionContent: result.newRegionContent,
      mediaRegionKey: result.mediaRegionKey,
      mediaRegionContent: result.mediaRegionContent,
    }
  } catch (error) {
    console.error('[commitMarkdownTransform]', error)
    return {
      ok: false,
      error:
        error instanceof Error ? error.message : 'Markdown transform failed',
    }
  }
}

/**
 * Replace the source of an existing atomic HTML / SVG block. The shared
 * mutation engine verifies the shell marker and sanitizes the markup before
 * the row update, so this cannot be used to bypass regular text editing or
 * create nested editable regions.
 */
export async function updateHtmlBlock(
  documentId: string,
  regionKey: string,
  blockContent: string,
): Promise<RegionMutationResult> {
  try {
    const loaded = await loadShellAsOwner(documentId)
    if (!loaded.ok) return loaded
    const { admin, html } = loaded

    const result = applyStructuralOp(html, {
      kind: 'updateHtmlBlock',
      regionKey,
      blockContent,
    })
    if (!result.ok) return result

    await persistMutationEffects(admin, documentId, html, result)
    await bustDocumentCache(documentId)
    return {
      ok: true,
      newHtml: result.newHtml,
      newRegionKey: result.newRegionKey,
      newRegionContent: result.newRegionContent,
    }
  } catch (error) {
    console.error('[v0] updateHtmlBlock error:', error)
    return { ok: false, error: (error as Error).message ?? 'HTML block update failed' }
  }
}


/**
 * Move a region one slot up or down in document order. Cheerio swap
 * with the immediate previous/next *editable-region* sibling — skips
 * non-region elements and handles list items by promoting them across
 * adjacent <ul>/<ol> boundaries.
 */
export async function moveRegion(
  documentId: string,
  regionKey: string,
  direction: 'up' | 'down',
): Promise<RegionMutationResult> {
  try {
    const loaded = await loadShellAsOwner(documentId)
    if (!loaded.ok) return loaded
    const { admin, html } = loaded

    const result = applyStructuralOp(html, { kind: 'move', regionKey, direction })
    if (!result.ok) return result

    await persistMutationEffects(admin, documentId, html, result)
    await bustDocumentCache(documentId)
    return { ok: true, newHtml: result.newHtml }
  } catch (error) {
    console.error('[v0] moveRegion error:', error)
    return { ok: false, error: (error as Error).message ?? 'Move failed' }
  }
}

/**
 * Move a region so it sits immediately before/after another region that is
 * its sibling. Backs drag-to-reorder and the up/down arrows on the block
 * controls.
 *
 * Scope is intentionally WITHIN-SECTION: source and target must share the
 * same parent node. Cross-container moves (into a different section / list /
 * div) are rejected here — re-parenting needs list wrap/unwrap handling like
 * convertRegionType and is out of scope for v1. The client only ever offers
 * same-parent targets, so this guard is a server-side backstop.
 */
export async function moveRegionToSibling(
  documentId: string,
  regionKey: string,
  targetRegionKey: string,
  position: 'before' | 'after',
): Promise<RegionMutationResult> {
  try {
    const loaded = await loadShellAsOwner(documentId)
    if (!loaded.ok) return loaded
    const { admin, html } = loaded

    const result = applyStructuralOp(html, {
      kind: 'moveToSibling',
      regionKey,
      targetRegionKey,
      position,
    })
    if (!result.ok) return result

    await persistMutationEffects(admin, documentId, html, result)
    await bustDocumentCache(documentId)
    return { ok: true, newHtml: result.newHtml }
  } catch (error) {
    console.error('[v0] moveRegionToSibling error:', error)
    return { ok: false, error: (error as Error).message ?? 'Move failed' }
  }
}

/**
 * Split a region at a caret position. Saves `headHtml` into the existing
 * region; creates a new region directly after with `tailHtml`. Used by
 * the smart-Enter handler in the editor.
 *
 * The new region inherits the same tag as the original, except headings and
 * blockquotes normally continue as paragraphs. When a heading is split at
 * offset zero, the blank head becomes a paragraph and the moved text keeps
 * its original heading tag and styling.
 */
export async function splitRegion(
  documentId: string,
  regionKey: string,
  headHtml: string,
  tailHtml: string,
  indentLevel?: number,
): Promise<RegionMutationResult> {
  try {
    const loaded = await loadShellAsOwner(documentId)
    if (!loaded.ok) return loaded
    const { admin, html } = loaded

    const result = applyStructuralOp(html, {
      kind: 'split',
      regionKey,
      headHtml,
      tailHtml,
      indentLevel,
    })
    if (!result.ok) return result

    await persistMutationEffects(admin, documentId, html, result)
    await bustDocumentCache(documentId)
    return {
      ok: true,
      newHtml: result.newHtml,
      newRegionKey: result.newRegionKey,
      newRegionContent: result.newRegionContent,
    }
  } catch (error) {
    console.error('[v0] splitRegion error:', error)
    return { ok: false, error: (error as Error).message ?? 'Split failed' }
  }
}

/**
 * Optimistic-Enter commit. Same logic as splitRegion but accepts a
 * caller-supplied newRegionKey, so the client can generate the key,
 * patch local state immediately, and ship this in the background to
 * persist. Crucial for the "Enter feels instant" UX — the user sees
 * the new block + caret before any network round-trip.
 *
 * Server-side: writes head into the existing region, inserts a sibling
 * element with the supplied newKey + tail content, busts cache. If the
 * key collides (vanishingly unlikely with UUID), the row insert fails
 * and we surface the error so the client can refetch + repair.
 */
export async function commitSplitRegion(
  documentId: string,
  regionKey: string,
  newKey: string,
  headHtml: string,
  tailHtml: string,
  indentLevel?: number,
): Promise<RegionMutationResult> {
  try {
    const loaded = await loadShellAsOwner(documentId)
    if (!loaded.ok) return loaded
    const { admin, html } = loaded

    // newKey is client-generated (optimistic Enter); a row-insert collision
    // surfaces as an error so the client can refetch + repair.
    const result = applyStructuralOp(html, {
      kind: 'split',
      regionKey,
      headHtml,
      tailHtml,
      newKey,
      indentLevel,
    })
    if (!result.ok) return result

    await persistMutationEffects(admin, documentId, html, result)
    await bustDocumentCache(documentId)
    return {
      ok: true,
      newHtml: result.newHtml,
      newRegionKey: result.newRegionKey,
      newRegionContent: result.newRegionContent,
    }
  } catch (error) {
    console.error('[v0] commitSplitRegion error:', error)
    return { ok: false, error: (error as Error).message ?? 'Split failed' }
  }
}

export async function commitExitCodeOnEnter(
  documentId: string,
  regionKey: string,
  newKey: string,
  trimmedContent: string,
): Promise<RegionMutationResult> {
  try {
    const loaded = await loadShellAsOwner(documentId)
    if (!loaded.ok) return loaded
    const { admin, html } = loaded
    const result = applyStructuralOp(html, {
      kind: 'insertEmpty',
      afterRegionKey: regionKey,
      tagName: 'p',
      clientKey: newKey,
    })
    if (!result.ok) return result
    result.updateRegions[regionKey] = stripCommentHighlights(trimmedContent)
    await persistMutationEffects(admin, documentId, html, result)
    await bustDocumentCache(documentId)
    return {
      ok: true,
      newHtml: result.newHtml,
      newRegionKey: result.newRegionKey,
      newRegionContent: result.newRegionContent,
    }
  } catch (error) {
    console.error('[commitExitCodeOnEnter]', error)
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Code exit failed',
    }
  }
}

/**
 * Merge a region's content into the previous region and delete this
 * region. Used by smart-Backspace at offset 0. Returns the previous
 * region's key + the caret offset (length of the previous region's
 * existing content) so the caller can position the cursor at the join.
 */
export async function mergeRegionWithPrevious(
  documentId: string,
  regionKey: string,
): Promise<RegionMutationResult & { caretOffset?: number; mergedIntoKey?: string }> {
  try {
    const loaded = await loadShellAsOwner(documentId)
    if (!loaded.ok) return loaded
    const { admin, html } = loaded

    // Locate the merge target in the shell, then pull both regions'
    // content from the rows table (the caret lands at the join point).
    const prevKey = findPreviousRegionKey(html, regionKey)
    if (prevKey === null) {
      const $check = cheerio.load(html, { xml: false })
      const exists = $check(`[data-editable-region="${regionKey}"]`).length > 0
      return { ok: false, error: exists ? 'Already at the first block' : 'Region not found' }
    }

    const { data: rows } = await admin
      .from('editable_regions')
      .select('region_key, content')
      .eq('document_id', documentId)
      .in('region_key', [prevKey, regionKey])

    const byKey = new Map<string, string>()
    for (const r of rows ?? []) byKey.set(r.region_key, r.content ?? '')
    const prevContent = byKey.get(prevKey) ?? ''
    const myContent = byKey.get(regionKey) ?? ''

    const result = applyStructuralOp(html, {
      kind: 'mergePrevious',
      regionKey,
      prevKey,
      prevContent,
      myContent,
    })
    if (!result.ok) return result

    await persistMutationEffects(admin, documentId, html, result)
    await bustDocumentCache(documentId)
    return {
      ok: true,
      newHtml: result.newHtml,
      mergedIntoKey: result.mergedIntoKey,
      caretOffset: result.caretOffset,
    }
  } catch (error) {
    console.error('[v0] mergeRegionWithPrevious error:', error)
    return { ok: false, error: (error as Error).message ?? 'Merge failed' }
  }
}

export async function commitMergeRegionWithPrevious(
  documentId: string,
  regionKey: string,
  prevKey: string,
  prevContent: string,
  myContent: string,
): Promise<RegionMutationResult & { caretOffset?: number; mergedIntoKey?: string }> {
  try {
    const loaded = await loadShellAsOwner(documentId)
    if (!loaded.ok) return loaded
    const { admin, html } = loaded
    const result = applyStructuralOp(html, {
      kind: 'mergePrevious',
      regionKey,
      prevKey,
      prevContent: stripCommentHighlights(prevContent),
      myContent: stripCommentHighlights(myContent),
    })
    if (!result.ok) return result
    await persistMutationEffects(admin, documentId, html, result)
    await bustDocumentCache(documentId)
    return {
      ok: true,
      newHtml: result.newHtml,
      mergedIntoKey: result.mergedIntoKey,
      caretOffset: result.caretOffset,
    }
  } catch (error) {
    console.error('[commitMergeRegionWithPrevious]', error)
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Merge failed',
    }
  }
}

/**
 * Remove a region from the document — drops the element from the shell and
 * the row from `editable_regions`. Comments on the region are left in the
 * DB (orphaned but harmless) so they can be recovered if needed.
 *
 * Tolerant of shell/region drift: if the regionKey isn't found in the
 * shell HTML (which can happen when the shell was concurrently rewritten
 * by another action — e.g. a stale local state pointing at a key that
 * was already merged out), we still delete the editable_regions row and
 * return ok with the unchanged shell. The user's intent ("get rid of
 * this empty region") is honored either way; the shell stays consistent
 * with itself; the next refetch reconciles the client.
 */
/**
 * Bump the data-indent attribute on a region (li / todo). One of:
 *   • 'in'  — increase indent level by 1 (capped at MAX_INDENT)
 *   • 'out' — decrease by 1 (floored at 0; removes the attr at 0)
 *
 * The indent is purely visual and lives in the SHELL HTML so it
 * survives reloads; CSS in blank-doc-styles.ts maps each level to a
 * pixel margin. We don't restructure the list (proper nested <ul>
 * inside <li>) because that's a much bigger change and the visual
 * outcome is the same for v1.
 *
 * Only li and div.todo accept indent. Calls on other tags are a no-op
 * that returns ok with the unchanged shell so the client can stay
 * naïve about which tags are eligible.
 */
export async function setRegionIndent(
  documentId: string,
  regionKey: string,
  direction: 'in' | 'out',
): Promise<RegionMutationResult> {
  try {
    const loaded = await loadShellAsOwner(documentId)
    if (!loaded.ok) return loaded
    const { admin, html } = loaded

    const result = applyStructuralOp(html, { kind: 'indent', regionKey, direction })
    if (!result.ok) return result

    // Non-indentable tags / at-bounds no-op: skip the write + cache bust,
    // matching the original early return.
    if (!result.shellChanged) {
      return { ok: true, newHtml: result.newHtml }
    }

    await persistMutationEffects(admin, documentId, html, result)
    await bustDocumentCache(documentId)
    return { ok: true, newHtml: result.newHtml }
  } catch (error) {
    console.error('[v0] setRegionIndent error:', error)
    return { ok: false, error: (error as Error).message ?? 'Indent failed' }
  }
}

export async function setRegionIndentLevel(
  documentId: string,
  regionKey: string,
  level: number,
): Promise<RegionMutationResult> {
  try {
    const loaded = await loadShellAsOwner(documentId)
    if (!loaded.ok) return loaded
    const { admin, html } = loaded
    const result = applyStructuralOp(html, {
      kind: 'setIndentLevel',
      regionKey,
      level,
    })
    if (!result.ok) return result
    if (result.shellChanged) {
      await persistMutationEffects(admin, documentId, html, result)
      await bustDocumentCache(documentId)
    }
    return { ok: true, newHtml: result.newHtml }
  } catch (error) {
    console.error('[setRegionIndentLevel]', error)
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Indent failed',
    }
  }
}

export async function deleteRegion(
  documentId: string,
  regionKey: string,
): Promise<RegionMutationResult> {
  try {
    const loaded = await loadShellAsOwner(documentId)
    if (!loaded.ok) return loaded
    const { admin, html } = loaded

    const result = applyStructuralOp(html, { kind: 'delete', regionKey })
    if (!result.ok) return result

    if (!result.shellChanged) {
      // Shell drift — log so we can investigate; the engine still queued
      // the orphaned-row delete instead of failing the user-facing action.
      console.warn(
        `[v0] deleteRegion: region ${regionKey} not in shell for doc ${documentId} — dropping row only`,
      )
    }

    await persistMutationEffects(admin, documentId, html, result)
    await bustDocumentCache(documentId)
    return { ok: true, newHtml: result.newHtml }
  } catch (error) {
    console.error('[v0] deleteRegion error:', error)
    return { ok: false, error: (error as Error).message ?? 'Delete failed' }
  }
}

/**
 * Apply a cross-region selection deletion as one compare-and-swap mutation.
 * Deleting rows one at a time races each call against the same shell and can
 * leave the client showing blocks that still exist in storage.
 */
export async function commitMultiRegionDelete(
  documentId: string,
  deleteRegionKeys: string[],
  truncateRegions: Array<{ regionKey: string; newContent: string }>,
): Promise<RegionMutationResult> {
  try {
    const loaded = await loadShellAsOwner(documentId)
    if (!loaded.ok) return loaded
    const { admin, html } = loaded

    const result = applyStructuralOp(html, {
      kind: 'deleteMany',
      regionKeys: deleteRegionKeys,
      truncateRegions,
    })
    if (!result.ok) return result

    await persistMutationEffects(admin, documentId, html, result)
    await bustDocumentCache(documentId)
    return { ok: true, newHtml: result.newHtml }
  } catch (error) {
    console.error('[commitMultiRegionDelete]', error)
    return {
      ok: false,
      error:
        error instanceof Error ? error.message : 'Multi-block delete failed',
    }
  }
}

// ---------------------------------------------------------------------------
// Restore a full document snapshot (structural undo/redo support)
// ---------------------------------------------------------------------------

/**
 * Atomically restore a document's shell HTML and all region content.
 * Used by the structural undo/redo stack in document-viewer — after a
 * split, delete, or type convert, the editor captures a snapshot and
 * can restore it here.
 */
export async function restoreDocumentSnapshot(
  documentId: string,
  expectedCurrentHtml: string,
  htmlContent: string,
  regions: Array<{ region_key: string; content: string }>,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const loaded = await loadShellAsOwner(documentId)
    if (!loaded.ok) return loaded
    const { admin } = loaded

    const snapshot = Object.fromEntries(
      regions.map((region) => [region.region_key, region.content]),
    )
    const { data: restored, error: rpcError } = await admin.rpc(
      'restore_region_snapshot',
      {
        p_document_id: documentId,
        p_expected_html: expectedCurrentHtml,
        p_new_html: htmlContent,
        p_regions: snapshot,
      },
    )
    if (!rpcError) {
      if (restored !== true) {
        return {
          ok: false,
          error:
            'Document changed in another session. Refresh before undoing this block action.',
        }
      }
      await reconcileRegionYjsOrDowngrade(
        admin,
        documentId,
        'snapshot restore',
      )
      await bustDocumentCache(documentId)
      return { ok: true }
    }
    const rpcUnavailable =
      rpcError.code === 'PGRST202' ||
      (/restore_region_snapshot/i.test(rpcError.message || '') &&
        /schema cache|could not find|does not exist/i.test(rpcError.message || ''))
    if (!rpcUnavailable) throw rpcError
    throw new Error(
      'Safe document recovery is temporarily unavailable. Apply scripts/sql/region_editor_reliability.sql and retry.',
    )
  } catch (error) {
    console.error('[v0] restoreDocumentSnapshot error:', error)
    return { ok: false, error: (error as Error).message ?? 'Restore failed' }
  }
}

// ---------------------------------------------------------------------------
// Native PDF import — stores the original PDF and renders it as-is
// ---------------------------------------------------------------------------

interface PdfNativeImportResult {
  ok: true
  document: { id: string; title: string }
}

/**
 * Import a PDF as a native document (no AI conversion). The original PDF
 * is rendered in the browser via pdfjs-dist.
 *
 * 1. Downloads the PDF from Supabase Storage to extract text
 * 2. Creates a document record with type='pdf' and pdf_storage_path
 * 3. Stores the extracted text in a single editable_region ('pdf-text')
 *    so Docsmith chat and search have content to work with
 */
export async function importPdfAsNative(
  input: { storagePath: string; title?: string },
  folderId?: string | null,
  workspaceId?: string | null,
): Promise<PdfNativeImportResult | { ok: false; error: string }> {
  'use server'
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) throw new Error('Sign in to import documents')
    await assertWorkspaceDocumentTarget(createAdminClient(), workspaceId, user)

    const { storagePath, title: inputTitle } = input
    if (!storagePath) throw new Error('No storage path provided.')

    const fileName = storagePath.split('/').pop() || 'upload.pdf'
    const title = inputTitle?.trim() || fileName.replace(/\.pdf$/i, '').trim() || 'Imported PDF'

    // Download the PDF to extract text for search/chat context
    const admin = createAdminClient()
    const { data: blob, error: dlError } = await admin.storage
      .from('doc-images')
      .download(storagePath)
    if (dlError || !blob) {
      console.error('[pdf-native] Storage download failed:', dlError)
      throw new Error('Could not retrieve uploaded PDF from storage.')
    }
    const data = new Uint8Array(await blob.arrayBuffer())

    // Extract text (lightweight — no AI, no image processing)
    let extractedText = ''
    try {
      const extracted = await extractPdf(data)
      extractedText = extracted.pages
        .map((p) => p.paragraphs.join('\n'))
        .filter(Boolean)
        .join('\n\n')
    } catch (e) {
      console.warn('[pdf-native] Text extraction failed, continuing without text:', e)
    }

    // Create the document with type='pdf'
    const { data: document, error: docError } = await supabase
      .from('documents')
      .insert({
        owner_id: user.id,
        title,
        html_content: '', // No HTML content for native PDF docs
        visibility: 'private',
        is_blank: false,
        type: 'pdf',
        pdf_storage_path: storagePath,
        source: 'pdf',
        ...(folderId ? { folder_id: folderId } : {}),
        ...(workspaceId ? { workspace_id: workspaceId } : {}),
      })
      .select('id, title')
      .single()

    if (docError || !document) {
      console.error('[pdf-native] Document insert error:', docError)
      throw new Error('Could not create document record.')
    }

    // Store extracted text as a single region for chat/search context
    if (extractedText.trim()) {
      await supabase.from('editable_regions').insert({
        document_id: document.id,
        region_key: 'pdf-text',
        content: extractedText,
      })
    }

    console.log(`[pdf-native] Imported ${fileName} → doc ${document.id}, ${extractedText.length} chars extracted`)

    return { ok: true, document }
  } catch (error) {
    console.error('[pdf-native] Import failed:', error)
    return { ok: false, error: error instanceof Error ? error.message : 'PDF import failed' }
  }
}

type NativeMediaImportResult =
  | { ok: true; document: { id: string; title: string } }
  | { ok: false; error: string }

/** Preserve an uploaded audio/video file as a native drive item. */
export async function importMediaAsNative(
  input: {
    storagePath: string
    storageBucket?: string
    title?: string
    fileName: string
    mimeType: string
    sizeBytes: number
  },
  folderId?: string | null,
  workspaceId?: string | null,
): Promise<NativeMediaImportResult> {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) throw new Error('Sign in to import files')

    const admin = createAdminClient()
    await assertWorkspaceDocumentTarget(admin, workspaceId, user)

    const documentType = detectNativeDocumentType(input.fileName, input.mimeType)
    if (documentType !== 'audio' && documentType !== 'video') {
      throw new Error('This importer accepts audio and video files.')
    }
    if (input.sizeBytes <= 0 || input.sizeBytes > MAX_NATIVE_DOCUMENT_BYTES) {
      throw new Error('Native files must be between 1 byte and 50 MB.')
    }

    const storageBucket = input.storageBucket || DOCUMENT_FILES_BUCKET
    const expectedPrefix = `${documentType}/${user.id}/`
    if (
      storageBucket !== DOCUMENT_FILES_BUCKET ||
      !input.storagePath.startsWith(expectedPrefix)
    ) {
      throw new Error('The uploaded file path is invalid.')
    }

    const title = input.title?.trim() || input.fileName.replace(/\.[^.]+$/, '') || `Untitled ${nativeDocumentLabel(documentType)}`
    const { data: document, error } = await admin
      .from('documents')
      .insert({
        owner_id: user.id,
        title,
        html_content: '',
        visibility: 'private',
        is_blank: false,
        type: documentType,
        source: 'upload',
        file_storage_bucket: storageBucket,
        file_storage_path: input.storagePath,
        file_mime_type: input.mimeType || (documentType === 'audio' ? 'audio/mpeg' : 'video/mp4'),
        file_size_bytes: Math.round(input.sizeBytes),
        original_file_name: input.fileName,
        ...(folderId ? { folder_id: folderId } : {}),
        ...(workspaceId ? { workspace_id: workspaceId } : {}),
      })
      .select('id, title')
      .single()

    if (error || !document) {
      await admin.storage.from(storageBucket).remove([input.storagePath])
      if (/file_storage|file_mime|original_file|file_size/i.test(error?.message || '')) {
        throw new Error('Native file support is not configured. Apply scripts/sql/document_native_files.sql.')
      }
      throw error ?? new Error('Could not create the file record.')
    }

    const context = [
      `# ${title}`,
      '',
      `${documentType === 'audio' ? 'Audio' : 'Video'} file: ${input.fileName}`,
      `MIME type: ${input.mimeType || 'unknown'}`,
      '',
      'Comments may be anchored to playback timestamps. The comment anchor offset is stored in milliseconds.',
    ].join('\n')
    const { error: regionError } = await admin.from('editable_regions').insert({
      document_id: document.id,
      region_key: 'media-metadata',
      content: context,
    })
    if (regionError) {
      console.error('[media-native] metadata region failed:', regionError)
    }

    return { ok: true, document }
  } catch (error) {
    console.error('[media-native] Import failed:', error)
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Media import failed',
    }
  }
}

type DocumentFileUrlResult =
  | {
      ok: true
      url: string
      documentType: NativeDocumentType
      mimeType: string | null
      fileName: string | null
    }
  | { ok: false; error: string }

/** Resolve an authorized, short-lived URL for any native document file. */
export async function getDocumentFileUrl(
  documentId: string,
): Promise<DocumentFileUrlResult> {
  try {
    const { access, admin } = await resolveServerActionDocumentAccess(documentId)
    if (!access.canView) return { ok: false, error: 'Access denied' }
    const { data: doc, error: docError } = await admin
      .from('documents')
      .select('*')
      .eq('id', documentId)
      .single()

    if (docError || !doc) return { ok: false, error: 'Document not found' }
    const documentType = doc.type as NativeDocumentType
    if (!['pdf', 'audio', 'video'].includes(documentType)) {
      return { ok: false, error: 'This document does not have a native file.' }
    }

    const bucket = doc.file_storage_bucket || 'doc-images'
    const storagePath = doc.file_storage_path || doc.pdf_storage_path
    if (!storagePath) return { ok: false, error: 'The original file is missing.' }

    const { data, error } = await admin.storage
      .from(bucket)
      .createSignedUrl(storagePath, 3600)
    if (error || !data?.signedUrl) {
      console.error('[getDocumentFileUrl] Signed URL error:', error)
      return { ok: false, error: 'Could not load the original file.' }
    }

    return {
      ok: true,
      url: data.signedUrl,
      documentType,
      mimeType: doc.file_mime_type || (documentType === 'pdf' ? 'application/pdf' : null),
      fileName: doc.original_file_name || null,
    }
  } catch (error) {
    console.error('[getDocumentFileUrl] Error:', error)
    return { ok: false, error: 'Failed to load the original file.' }
  }
}

/**
 * Get a time-limited signed URL for a PDF document's original file.
 * Used by the PdfViewer component to load the PDF into pdfjs.
 */
export async function getPdfUrl(
  documentId: string,
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const result = await getDocumentFileUrl(documentId)
  if (!result.ok) return result
  if (result.documentType !== 'pdf') {
    return { ok: false, error: 'Not a PDF document' }
  }
  return { ok: true, url: result.url }
}

/**
 * Get a time-limited signed URL for a published PDF document.
 * Used by the /site/[slug] route for published PDF docs.
 */
export async function getPublishedPdfUrl(
  storagePath: string,
): Promise<string | null> {
  'use server'
  try {
    const admin = createAdminClient()
    const { data, error } = await admin.storage
      .from('doc-images')
      .createSignedUrl(storagePath, 3600)
    if (error || !data?.signedUrl) return null
    return data.signedUrl
  } catch {
    return null
  }
}
