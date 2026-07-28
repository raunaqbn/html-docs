export interface RegionSplitParts {
  headHtml: string
  tailHtml: string
}

export type RegionSplitValidation =
  | { ok: true }
  | {
      ok: false
      reason: 'would-lose-text' | 'empty-extraction'
      originalLength: number
      splitLength: number
    }

const stripTags = (html: string) => html.replace(/<[^>]+>/g, '')

/**
 * Defensively validate a contenteditable split without rejecting a caret at
 * offset zero. In that valid case the head is empty and the full block lives
 * in the tail, producing a new empty block above the existing text.
 */
export function validateRegionSplit(
  originalContent: string,
  parts: RegionSplitParts,
): RegionSplitValidation {
  const originalText = stripTags(originalContent).trim()
  const headText = stripTags(parts.headHtml)
  const tailText = stripTags(parts.tailHtml)
  const splitLength = (headText + tailText).trim().length

  if (
    originalText.length > 8 &&
    splitLength < originalText.length / 2
  ) {
    return {
      ok: false,
      reason: 'would-lose-text',
      originalLength: originalText.length,
      splitLength,
    }
  }

  // An empty head by itself is valid: it means the caret is at the start.
  // Reject only when extraction lost both halves of a non-empty region.
  if (
    originalText.length > 0 &&
    headText.trim().length === 0 &&
    tailText.trim().length === 0
  ) {
    return {
      ok: false,
      reason: 'empty-extraction',
      originalLength: originalText.length,
      splitLength,
    }
  }

  return { ok: true }
}
