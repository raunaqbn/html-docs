/**
 * Server-side Tailwind precompile pass for imported HTML.
 *
 * Why this exists: imported HTML almost always pulls Tailwind utilities from
 * `cdn.tailwindcss.com`. That script works by scanning `document` for class
 * names and injecting generated CSS into `<head>`. Our viewer renders the
 * doc inside a shadow DOM, which is invisible to `document.querySelectorAll`
 * — so the CDN script runs but emits no useful styles.
 *
 * This module detects the CDN script at import time, runs Tailwind v4 against
 * the literal class names found in the HTML via the `@source inline(…)`
 * directive, and replaces the script with a `<style>` block holding the
 * generated CSS. End result: the shadow DOM gets real, scoped Tailwind CSS.
 *
 * Known limitation: classes added during editing (e.g. user pastes new HTML
 * with `bg-red-500` that wasn't in the original) won't be in the generated
 * CSS until the document is re-imported. The long-term fix is to render the
 * document in a sandboxed iframe instead of shadow DOM — tracked as future
 * work; not addressed here.
 */

import path from 'path'
import postcss from 'postcss'
import tailwindPlugin from '@tailwindcss/postcss'

// Match <script src="…tailwindcss…"> with either closing tag style.
const TAILWIND_CDN_REGEX =
  /<script\b[^>]*\bsrc\s*=\s*["'][^"']*tailwindcss[^"']*["'][^>]*>\s*<\/script>|<script\b[^>]*\bsrc\s*=\s*["'][^"']*tailwindcss[^"']*["'][^>]*\/>/gi

// Catches both HTML `class="…"` attributes and JS `className = "…"` /
// `className="…"` patterns inside <script> blocks (template literals,
// assignments). Without the `(?:Name)?` branch, classes set dynamically by
// inline scripts — common in JS-driven SPAs — never make it into the
// precompiled CSS, so dynamically-created elements render unstyled.
const CLASS_ATTR_REGEX = /class(?:Name)?\s*=\s*["']([^"']+)["']/gi

function extractClassNames(html: string): Set<string> {
  const classes = new Set<string>()
  let match: RegExpExecArray | null
  while ((match = CLASS_ATTR_REGEX.exec(html)) !== null) {
    for (const name of match[1].split(/\s+/)) {
      // Tailwind classes never contain whitespace or " or '. Skip empties
      // and anything that would break out of the @source inline string.
      if (name && !name.includes('"') && !name.includes("'")) {
        classes.add(name)
      }
    }
  }
  CLASS_ATTR_REGEX.lastIndex = 0
  return classes
}

/**
 * If the HTML pulls Tailwind from the CDN, compile its used classes
 * server-side and replace the script with the generated CSS. Otherwise
 * return the HTML unchanged.
 *
 * Errors are swallowed and logged — a failed compile must not block import.
 */
export async function precompileTailwindForHtml(html: string): Promise<string> {
  if (!TAILWIND_CDN_REGEX.test(html)) {
    return html
  }
  TAILWIND_CDN_REGEX.lastIndex = 0

  const classes = extractClassNames(html)
  if (classes.size === 0) {
    // Nothing to compile — drop the dead script and move on.
    return html.replace(TAILWIND_CDN_REGEX, '')
  }

  const classList = Array.from(classes).join(' ')
  const inputCss = `@import "tailwindcss";\n@source inline("${classList}");\n`

  try {
    // PostCSS needs a real `from` path so @tailwindcss/postcss can resolve
    // `@import "tailwindcss"` against the project's node_modules. With
    // `from: undefined`, resolution falls back to the parent of cwd and
    // fails silently — the catch below would swallow it and ship the
    // original CDN script, which then can't see anything inside the
    // shadow DOM at render time. The file doesn't need to exist; only the
    // directory it lives in matters for module resolution.
    const result = await postcss([tailwindPlugin()]).process(inputCss, {
      from: path.join(process.cwd(), 'tailwind-precompile.css'),
    })
    const generatedCss = result.css

    return html.replace(
      TAILWIND_CDN_REGEX,
      `<style data-tw-precompiled="true">${generatedCss}</style>`,
    )
  } catch (error) {
    console.error('[v0] Tailwind precompile failed:', error)
    // Leave the original script in place — at worst the user gets the same
    // broken-styling result as before this feature existed.
    return html
  }
}
