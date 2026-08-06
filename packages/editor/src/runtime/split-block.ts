const HEADING_TAGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6'])

function hasVisibleSplitContent(html: string): boolean {
  const text = html
    .replace(/&(?:nbsp|#160|#x0*a0);/gi, '')
    .replace(/<[^>]*>/g, '')
    .trim()

  if (text.length > 0) return true

  // A heading can contain non-text media. Treat those nodes as content so
  // Enter after them is not mistaken for a split at the start of the block.
  return /<(?:audio|canvas|iframe|img|input|svg|video)\b/i.test(html)
}

export interface SplitBlockTags {
  headTag: string
  tailTag: string
}

/**
 * Resolve the semantic block tags created by Enter.
 *
 * Headings normally continue as a paragraph. At offset zero, however, the
 * entire heading is the tail: insert a paragraph before it and keep the moved
 * content as the same heading level.
 */
export function resolveSplitBlockTags(
  originalTag: string,
  headHtml: string,
  tailHtml: string,
): SplitBlockTags {
  const tag = originalTag.toLowerCase()
  const splitAtHeadingStart =
    HEADING_TAGS.has(tag) &&
    !hasVisibleSplitContent(headHtml) &&
    hasVisibleSplitContent(tailHtml)

  if (splitAtHeadingStart) {
    return { headTag: 'p', tailTag: tag }
  }

  return {
    headTag: tag,
    tailTag:
      HEADING_TAGS.has(tag) || tag === 'blockquote'
        ? 'p'
        : tag,
  }
}
