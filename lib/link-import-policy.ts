const HTML_DOCS_HOSTS = new Set(['html-docs.com', 'www.html-docs.com'])

/**
 * Published HTML-Docs pages are already self-contained document artifacts.
 * Running them through article extraction removes their authored CSS, SVGs,
 * hero, and navigation, so preserve the complete payload instead.
 */
export function shouldPreserveFullLinkedHtml(url: string): boolean {
  try {
    const parsed = new URL(url)
    return (
      ['http:', 'https:'].includes(parsed.protocol) &&
      HTML_DOCS_HOSTS.has(parsed.hostname.toLowerCase()) &&
      /^\/site\/[^/]+(?:\/.*)?$/.test(parsed.pathname)
    )
  } catch {
    return false
  }
}
