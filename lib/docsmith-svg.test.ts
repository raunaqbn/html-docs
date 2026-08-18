import assert from 'node:assert/strict'
import test from 'node:test'
import { sanitizeDocsmithSvg } from './docsmith-svg'

function sanitized(raw: string) {
  const result = sanitizeDocsmithSvg(raw)
  assert.equal(result.ok, true, `expected sanitizable svg, got: ${JSON.stringify(result)}`)
  return result.ok ? result.svg : ''
}

test('a legitimate diagram survives sanitization', () => {
  const svg = sanitized(
    `<svg viewBox="0 0 200 100" xmlns="http://www.w3.org/2000/svg">
       <defs><linearGradient id="g"><stop offset="0" stop-color="#0b4f6c"/></linearGradient></defs>
       <rect x="10" y="10" width="80" height="40" rx="6" fill="url(#g)" stroke="#0b4f6c"/>
       <text x="20" y="35" font-size="12" fill="#07384d">STACK</text>
       <path d="M10 60 L90 60" stroke-width="2"/>
     </svg>`,
  )

  // Case-sensitive SVG element names must survive the round trip.
  assert.match(svg, /linearGradient/)
  assert.match(svg, /<rect/)
  assert.match(svg, /STACK/)
  assert.match(svg, /viewBox="0 0 200 100"/)
  // A fill referencing a local gradient is the normal case and must not be
  // mistaken for a dangerous url() — that check applies to style only.
  assert.match(svg, /fill="url\(#g\)"/)
})

test('script vectors are removed', () => {
  const svg = sanitized(
    `<svg viewBox="0 0 10 10">
       <script>alert(1)</script>
       <rect width="10" height="10" onload="alert(2)" onclick="alert(3)"/>
       <foreignObject><body xmlns="http://www.w3.org/1999/xhtml"><img src=x onerror="alert(4)"/></body></foreignObject>
       <a href="javascript:alert(5)"><text>click</text></a>
       <animate attributeName="href" to="javascript:alert(6)"/>
     </svg>`,
  )

  assert.doesNotMatch(svg, /<script/i)
  assert.doesNotMatch(svg, /onload/i)
  assert.doesNotMatch(svg, /onclick/i)
  assert.doesNotMatch(svg, /onerror/i)
  assert.doesNotMatch(svg, /foreignObject/i)
  assert.doesNotMatch(svg, /javascript:/i)
  assert.doesNotMatch(svg, /<animate/i)
  // The harmless shape is kept.
  assert.match(svg, /<rect/)
})

test('external references and style escapes are stripped', () => {
  const svg = sanitized(
    `<svg viewBox="0 0 10 10">
       <use href="https://evil.example/x.svg#a"/>
       <use xlink:href="#local"/>
       <image href="https://evil.example/pixel.png"/>
       <rect style="fill:red;background:url(https://evil.example/track.png)"/>
       <circle style="fill:blue" r="3"/>
     </svg>`,
  )

  assert.doesNotMatch(svg, /evil\.example/)
  assert.doesNotMatch(svg, /<image/i)
  // A local reference is legitimate and stays.
  assert.match(svg, /#local/)
  // The safe half of a style attribute is not worth preserving if the whole
  // attribute is suspect, but a clean style survives untouched.
  assert.match(svg, /fill:blue/)
})

test('non-svg and oversized input is refused rather than rendered', () => {
  assert.equal(sanitizeDocsmithSvg('').ok, false)
  assert.equal(sanitizeDocsmithSvg('   ').ok, false)
  assert.equal(sanitizeDocsmithSvg(null).ok, false)
  assert.equal(sanitizeDocsmithSvg('<div>not a diagram</div>').ok, false)

  const huge = `<svg viewBox="0 0 10 10">${'<rect/>'.repeat(20_000)}</svg>`
  assert.equal(sanitizeDocsmithSvg(huge).ok, false)
})

test('the rendered diagram is constrained to its container', () => {
  const svg = sanitized('<svg viewBox="0 0 800 600" width="800" height="600"><rect/></svg>')
  assert.match(svg, /width="100%"/)
  assert.doesNotMatch(svg, /height="600"/)
  assert.match(svg, /max-width:100%/)
  assert.match(svg, /role="img"/)
})
