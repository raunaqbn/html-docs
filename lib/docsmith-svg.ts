import * as cheerio from 'cheerio'

/**
 * Sanitizer for model-authored SVG rendered inside the Docsmith chat thread.
 *
 * Docsmith is good at hand-authoring SVG diagrams, but its output is untrusted
 * text: it is influenced by document content, attached sources, and web search
 * results, any of which a third party may control. Rendering it as markup in an
 * authenticated, same-origin panel means a prompt-injected `<script>` would run
 * with the host's session. So the markup is rebuilt from an allowlist rather
 * than filtered for known-bad patterns.
 *
 * Runs server-side, inside the tool's `execute`, so the client only ever
 * receives markup that has already been through here — and so cheerio stays out
 * of the browser bundle.
 */

/** Structural and drawing elements a static diagram legitimately needs. */
const ALLOWED_ELEMENTS = new Set([
  'svg',
  'g',
  'defs',
  'symbol',
  'use',
  'title',
  'desc',
  'path',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'text',
  'tspan',
  'textpath',
  'marker',
  'lineargradient',
  'radialgradient',
  'stop',
  'clippath',
  'mask',
  'pattern',
  'filter',
  'fegaussianblur',
  'feoffset',
  'femerge',
  'femergenode',
  'fedropshadow',
  'fecolormatrix',
  'feblend',
  'feflood',
  'fecomposite',
])

/**
 * Elements removed with their subtree rather than unwrapped.
 *
 * `foreignObject` re-opens the full HTML parser inside SVG, and the animation
 * elements can retarget an attribute at runtime — `<animate attributeName=
 * "href" to="javascript:...">` turns a static-looking document into a live one.
 * Neither has a place in a diagram.
 */
const DROPPED_SUBTREES = new Set([
  'script',
  'style',
  'foreignobject',
  'iframe',
  'image',
  'a',
  'animate',
  'animatetransform',
  'animatemotion',
  'set',
  'handler',
])

/** Attribute values that may carry script, wherever they appear. */
const DANGEROUS_VALUE = /(?:javascript|vbscript|data)\s*:/i
/** `url(...)`, `@import`, and IE `expression()` in a style attribute. */
const DANGEROUS_STYLE = /(?:url\s*\(|@import|expression\s*\()/i

const MAX_SVG_CHARS = 60_000
const MAX_ELEMENTS = 1_500

export type SvgSanitizeResult =
  | { ok: true; svg: string }
  | { ok: false; error: string }

export function sanitizeDocsmithSvg(raw: unknown): SvgSanitizeResult {
  if (typeof raw !== 'string' || !raw.trim()) {
    return { ok: false, error: 'The diagram was empty.' }
  }
  if (raw.length > MAX_SVG_CHARS) {
    return { ok: false, error: 'The diagram is too large to render in chat.' }
  }

  // xmlMode keeps SVG's case-sensitive element names (linearGradient,
  // clipPath) intact through the round trip.
  const $ = cheerio.load(raw, { xml: { xmlMode: true, decodeEntities: false } })
  const root = $('svg').first()
  if (!root.length) {
    return { ok: false, error: 'The diagram is not an SVG element.' }
  }

  let elementCount = 0

  root.find('*').addBack().each((_index, node) => {
    if (node.type !== 'tag') return
    const element = $(node)
    const name = node.name.toLowerCase()

    if (DROPPED_SUBTREES.has(name)) {
      element.remove()
      return
    }
    if (!ALLOWED_ELEMENTS.has(name)) {
      // Unknown but inert: drop the wrapper, keep whatever it contained.
      element.replaceWith(element.contents())
      return
    }

    elementCount += 1

    for (const [attribute, value] of Object.entries(node.attribs || {})) {
      const key = attribute.toLowerCase()
      const stringValue = String(value)

      // Event handlers are the whole ballgame.
      if (key.startsWith('on')) {
        element.removeAttr(attribute)
        continue
      }
      // References may point inside this document and nowhere else, which also
      // rules out pinging an external host when the diagram renders.
      if (key === 'href' || key === 'xlink:href' || key.endsWith(':href')) {
        if (!stringValue.trim().startsWith('#')) {
          element.removeAttr(attribute)
        }
        continue
      }
      if (key === 'style' && DANGEROUS_STYLE.test(stringValue)) {
        element.removeAttr(attribute)
        continue
      }
      if (DANGEROUS_VALUE.test(stringValue)) {
        element.removeAttr(attribute)
      }
    }
  })

  if (elementCount > MAX_ELEMENTS) {
    return { ok: false, error: 'The diagram has too many shapes to render.' }
  }

  // Scale to its container rather than trusting a fixed pixel width, so a wide
  // diagram cannot force the chat panel to scroll sideways.
  root.attr('width', '100%')
  root.removeAttr('height')
  const style = 'display:block;max-width:100%;height:auto'
  root.attr('style', style)
  if (!root.attr('role')) root.attr('role', 'img')

  const svg = $.xml(root)
  if (!svg.trim()) {
    return { ok: false, error: 'The diagram could not be rendered.' }
  }
  return { ok: true, svg }
}
