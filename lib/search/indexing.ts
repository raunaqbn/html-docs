export function retryDelaySeconds(attempt: number): number {
  return Math.min(60 * 60, 30 * 2 ** Math.max(0, attempt - 1))
}

/**
 * Split normalized document text into overlapping embedding passages.
 *
 * The default 2,000-character window is roughly 500 English tokens. A
 * 200-character overlap keeps a sentence near a boundary available to both
 * neighboring chunks without duplicating too much of the index. Boundaries
 * prefer whitespace so words are never cut when a nearby break exists.
 */
export function chunkText(
  text: string,
  opts: { maxChars?: number; overlap?: number } = {},
): string[] {
  const maxChars = opts.maxChars ?? 2000
  const overlap = opts.overlap ?? 200
  if (!Number.isFinite(maxChars) || maxChars < 2) {
    throw new Error('maxChars must be at least 2')
  }
  if (!Number.isFinite(overlap) || overlap < 0 || overlap >= maxChars) {
    throw new Error('overlap must be between 0 and maxChars - 1')
  }

  const clean = repairUnpairedSurrogates(text).replace(/\s+/g, ' ').trim()
  if (!clean) return []
  if (clean.length <= maxChars) return [clean]

  const chunks: string[] = []
  let start = 0
  while (start < clean.length) {
    let end = Math.min(start + maxChars, clean.length)
    if (end < clean.length) {
      const boundary = clean.lastIndexOf(' ', end)
      if (boundary > start + maxChars * 0.6) end = boundary
      // JavaScript indexes strings as UTF-16 code units. Never put a chunk
      // boundary between the high and low halves of an astral symbol.
      const previousCode = clean.charCodeAt(end - 1)
      const nextCode = clean.charCodeAt(end)
      if (
        previousCode >= 0xd800 &&
        previousCode <= 0xdbff &&
        nextCode >= 0xdc00 &&
        nextCode <= 0xdfff
      ) {
        end -= 1
      }
    }
    chunks.push(clean.slice(start, end).trim())
    if (end >= clean.length) break
    let nextStart = Math.max(end - overlap, start + 1)
    const codeBeforeStart = clean.charCodeAt(nextStart - 1)
    const codeAtStart = clean.charCodeAt(nextStart)
    if (
      nextStart > start + 1 &&
      codeBeforeStart >= 0xd800 &&
      codeBeforeStart <= 0xdbff &&
      codeAtStart >= 0xdc00 &&
      codeAtStart <= 0xdfff
    ) {
      nextStart -= 1
    }
    start = nextStart
  }
  return chunks
}

/**
 * PostgreSQL's JSON parser rejects unpaired UTF-16 surrogate halves even
 * though JavaScript strings can contain them. Imported HTML occasionally
 * carries one from a damaged source export. Replace only malformed halves;
 * valid surrogate pairs (emoji and other astral characters) remain intact.
 */
export function repairUnpairedSurrogates(value: string): string {
  let repaired = ''
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index)
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1)
      if (next >= 0xdc00 && next <= 0xdfff) {
        repaired += value[index] + value[index + 1]
        index += 1
      } else {
        repaired += '\ufffd'
      }
      continue
    }
    if (code >= 0xdc00 && code <= 0xdfff) {
      repaired += '\ufffd'
      continue
    }
    repaired += value[index]
  }
  return repaired
}
