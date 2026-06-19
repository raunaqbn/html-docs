/**
 * Reader-mode content extractor.
 *
 * This function is serialized and injected into the target page by
 * `chrome.scripting.executeScript`, so it MUST be fully self-contained — it
 * cannot reference any module-scope imports or closures. All helpers live
 * inside it. It returns a self-contained HTML document built from the page's
 * main readable content.
 */
export function extractMainContent() {
  const pageUrl = location.href
  const pageTitle = (document.title || '').trim()

  const absolutize = (value) => {
    try {
      return new URL(value, pageUrl).href
    } catch {
      return value
    }
  }
  const esc = (s) =>
    String(s).replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]))

  // Work on a clone so we never mutate the live page.
  const root = document.documentElement.cloneNode(true)

  // Elements we always strip.
  const HARD_REMOVE = [
    'script', 'noscript', 'style', 'link', 'meta', 'template',
    'nav', 'aside', 'footer', 'form', 'iframe', 'svg', 'canvas',
    'button', 'input', 'select', 'textarea', 'object', 'embed', 'dialog',
    '[role="navigation"]', '[role="banner"]', '[role="complementary"]',
    '[role="search"]', '[role="dialog"]', '[aria-hidden="true"]', '[hidden]',
  ]
  root.querySelectorAll(HARD_REMOVE.join(',')).forEach((el) => el.remove())

  // Strip top-level site headers, but keep <header> that lives inside an
  // article/main — those usually hold the title/byline we want.
  root.querySelectorAll('header').forEach((el) => {
    if (!el.closest('article, main, [role="main"]')) el.remove()
  })

  // Class/id based junk (ads, sharing, comments, sidebars, etc).
  const JUNK =
    /(^|[\s_-])(ad|ads|advert|advertisement|promo|sponsor|share|sharing|social|comment|comments|disqus|related|recommend|recirc|newsletter|subscribe|signup|cookie|consent|gdpr|banner|popup|modal|overlay|lightbox|breadcrumb|pagination|sidebar|widget|menu|navbar|navigation|footer|masthead|skip-link|toolbar|byline-share)([\s_-]|$)/i
  root.querySelectorAll('[class],[id]').forEach((el) => {
    const sig = `${el.getAttribute('class') || ''} ${el.getAttribute('id') || ''}`
    if (JUNK.test(sig)) el.remove()
  })

  // Scoring: reward text-rich blocks, penalize link-heavy ones.
  const linkDensity = (el) => {
    const text = (el.textContent || '').trim().length || 1
    let linkLen = 0
    el.querySelectorAll('a').forEach((a) => {
      linkLen += (a.textContent || '').length
    })
    return linkLen / text
  }
  const score = (el) => {
    let s = 0
    el.querySelectorAll('p, li, blockquote, pre, h1, h2, h3, h4, figure, table').forEach((n) => {
      const len = (n.textContent || '').trim().length
      if (len > 20) s += Math.min(len, 1000)
    })
    s *= 1 - Math.min(linkDensity(el), 0.9)
    return s
  }

  let best = null
  let bestScore = 0
  root.querySelectorAll('article, main, [role="main"], section, div').forEach((el) => {
    const s = score(el)
    if (s > bestScore) {
      bestScore = s
      best = el
    }
  })

  // Fallback when nothing scored well.
  if (!best || bestScore < 200) {
    best =
      root.querySelector('article, main, [role="main"]') ||
      root.querySelector('body') ||
      root
  }

  // Un-lazy + absolutize images.
  best.querySelectorAll('img').forEach((img) => {
    const lazy =
      img.getAttribute('data-src') ||
      img.getAttribute('data-original') ||
      img.getAttribute('data-lazy-src')
    if (lazy && !img.getAttribute('src')) img.setAttribute('src', lazy)
    const src = img.getAttribute('src')
    if (src) img.setAttribute('src', absolutize(src))
    // Drop srcset/sizes to keep the payload small and predictable.
    img.removeAttribute('srcset')
    img.removeAttribute('sizes')
    img.removeAttribute('loading')
  })
  best.querySelectorAll('source').forEach((s) => s.remove())
  best.querySelectorAll('a[href]').forEach((a) =>
    a.setAttribute('href', absolutize(a.getAttribute('href'))),
  )

  // Strip event handlers and data-* attributes.
  best.querySelectorAll('*').forEach((el) => {
    ;[...el.attributes].forEach((attr) => {
      if (/^on/i.test(attr.name) || attr.name.startsWith('data-') || attr.name === 'tabindex') {
        el.removeAttribute(attr.name)
      }
    })
  })

  // Remove containers that ended up empty.
  best.querySelectorAll('div, span, section, p').forEach((el) => {
    if (!el.textContent.trim() && !el.querySelector('img, video, table, pre, hr')) {
      el.remove()
    }
  })

  const inner = best.innerHTML.trim()
  const titleText =
    pageTitle || (best.querySelector('h1, h2')?.textContent || 'Untitled Document').trim()
  const hasH1 = /<h1[\s>]/i.test(inner)
  const heading = hasH1 ? '' : `<h1>${esc(titleText)}</h1>\n`

  // Wrap in <article> for semantics, but skip the wrapper when the content
  // already starts with a top-level <article>/<main> to avoid nesting.
  const alreadyWrapped = /^<(article|main)[\s>]/i.test(inner)
  const body = alreadyWrapped
    ? `${heading}${inner}`
    : `<article>\n${heading}${inner}\n</article>`

  const html = `<!doctype html>
<html lang="${esc(document.documentElement.lang || 'en')}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(titleText)}</title>
<link rel="canonical" href="${esc(pageUrl)}">
</head>
<body>
${body}
</body>
</html>`

  return { html, title: titleText, url: pageUrl, length: inner.length }
}
