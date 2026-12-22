import 'server-only'
import { BLANK_DOC_STYLESHEET } from '@/components/blocks/blank-doc-styles'
import { stripCommentHighlights } from '@html-docs/editor/mutations'
import { reconstructHtml } from '@/lib/html-parser'
import { fetchAllRegions } from '@/lib/region-rows'
import { refreshStructuredProjection } from '@/lib/structured-documents'
import type { createAdminClient } from '@/lib/supabase/admin'

/** Caller has already authorized and fetched the document shell. */
export async function renderDocumentHtml(
  client: ReturnType<typeof createAdminClient>,
  documentId: string,
  document: { editor_engine: string | null; type: string | null; html_content: string },
) {
  if (document.editor_engine === 'structured') {
    const projection = await refreshStructuredProjection(documentId, {
      admin: client,
      requireCurrent: true,
    })
    return projection?.compiled_html || ''
  }

  const regions = await fetchAllRegions(client, documentId)
  if (document.type === 'pdf' || document.type === 'audio' || document.type === 'video') {
    return regions.find(r => r.region_key === 'pdf-text' || r.region_key === 'media-metadata')?.content || ''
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

export function wrapBlankDocStylesIfNeeded(html: string): string {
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
