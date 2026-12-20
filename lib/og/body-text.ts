import { load } from 'cheerio'

/** Extract readable paragraphs for the document and site fallback cards. */
export function extractBodyText(html: string, maxChars = 280): string {
  const $ = load(html)
  $('script, style, nav, header, footer, aside, svg, noscript, button, input, select, textarea, form').remove()
  $('br').replaceWith(' ')

  let result = ''
  for (const paragraph of $('p')) {
    const text = $(paragraph).text().replace(/\s+/g, ' ').trim()
    if (text.length < 10) continue
    result = result ? result + ' ' + text : text
    if (result.length >= maxChars) break
  }
  return result.length > maxChars
    ? result.slice(0, maxChars).replace(/\s+\S*$/, '') + '…'
    : result
}
