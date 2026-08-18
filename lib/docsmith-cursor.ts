/**
 * Geometry, phase, and arbitration logic for the shared Docsmith collaborator
 * cursor.
 *
 * Everything in this module is deliberately DOM-free so it can be unit-tested
 * under `node --test` (the repo has no DOM test environment). The DOM-bound
 * half — resolving a region key to an element, measuring client rects, and
 * scrolling — lives in `hooks/use-docsmith-cursor.ts`.
 *
 * The cursor is a *visible collaborator pointer*, not the operating system
 * pointer: nothing here moves the real mouse, dispatches synthetic mouse
 * events, or touches the user's DOM selection.
 */

export type DocsmithCursorPhase =
  | 'navigating'
  | 'reading'
  | 'editing'
  | 'syncing'
  | 'complete'
  | 'error'

/** A box in the *content* coordinate space of a scroll container. */
export type CursorBox = {
  x: number
  y: number
  width: number
  height: number
}

/** The subset of `DOMRect` this module needs, so tests can pass plain objects. */
export type RectLike = {
  left: number
  top: number
  width: number
  height: number
}

/** Which surface asked the cursor to move. */
export type DocsmithCursorSource = 'voice' | 'chat'

/**
 * How far along the target box the pointer sits for each phase. Reading left to
 * right mirrors how a person works through a passage, so the cursor drifting
 * rightwards reads as progress rather than as random motion.
 */
export const CURSOR_PHASE_PROGRESS: Record<DocsmithCursorPhase, number> = {
  navigating: 0.12,
  reading: 0.34,
  editing: 0.62,
  syncing: 0.82,
  complete: 0.92,
  error: 0.5,
}

const TERMINAL_PHASES: ReadonlySet<DocsmithCursorPhase> = new Set<DocsmithCursorPhase>([
  'complete',
  'error',
])

/** True while the phase represents work still in flight. */
export function isBusyPhase(phase: DocsmithCursorPhase): boolean {
  return !TERMINAL_PHASES.has(phase)
}

/** Colour intent for a phase, so overlay and remote renderers stay in step. */
export function cursorPhaseAccent(
  phase: DocsmithCursorPhase,
): 'progress' | 'success' | 'danger' {
  if (phase === 'complete') return 'success'
  if (phase === 'error') return 'danger'
  return 'progress'
}

/**
 * Where the pointer tip sits inside a target box for a given phase.
 *
 * The horizontal padding keeps the tip off the very edge of short targets; the
 * vertical term drops it onto the first text line rather than the box top.
 */
export function cursorPointForPhase(
  target: CursorBox,
  phase: DocsmithCursorPhase,
): { x: number; y: number } {
  const horizontalPadding = Math.min(24, target.width * 0.12)
  const usableWidth = Math.max(target.width - horizontalPadding * 2, 1)
  return {
    x: target.x + horizontalPadding + usableWidth * CURSOR_PHASE_PROGRESS[phase],
    y:
      target.y +
      Math.max(
        4,
        Math.min(Math.max(target.height * 0.4, 18), target.height - 6),
      ),
  }
}

/**
 * Convert a viewport-space rect into the content space of a scroll container,
 * so the overlay stays pinned to the text as the reader scrolls.
 */
export function boxFromRect(
  rect: RectLike,
  containerBounds: RectLike,
  containerScroll: { left: number; top: number },
): CursorBox {
  return {
    x: rect.left - containerBounds.left + containerScroll.left,
    y: rect.top - containerBounds.top + containerScroll.top,
    width: rect.width,
    height: rect.height,
  }
}

/** Same as `boxFromRect`, but never collapses to a zero-sized box. */
export function targetBoxFromRect(
  rect: RectLike,
  containerBounds: RectLike,
  containerScroll: { left: number; top: number },
): CursorBox {
  const box = boxFromRect(rect, containerBounds, containerScroll)
  return {
    ...box,
    width: Math.max(box.width, 1),
    height: Math.max(box.height, 1),
  }
}

/** Drop the empty rects browsers emit for collapsed or hidden ranges. */
export function visibleRects<T extends RectLike>(rects: readonly T[]): T[] {
  return rects.filter((rect) => rect.width > 0 && rect.height > 0)
}

/** Smallest rect enclosing every input rect, or null when there are none. */
export function unionRects(rects: readonly RectLike[]): RectLike | null {
  if (!rects.length) return null
  let left = Infinity
  let top = Infinity
  let right = -Infinity
  let bottom = -Infinity
  for (const rect of rects) {
    left = Math.min(left, rect.left)
    top = Math.min(top, rect.top)
    right = Math.max(right, rect.left + rect.width)
    bottom = Math.max(bottom, rect.top + rect.height)
  }
  return { left, top, width: right - left, height: bottom - top }
}

/**
 * Clamp a model-supplied character range into something addressable.
 *
 * Docsmith proposes offsets against text it read earlier, so they can overshoot
 * a block that has since been edited. Returning null (rather than a clamped
 * empty range) lets callers fall back to outlining the whole block, which is
 * always truthful, instead of highlighting an arbitrary zero-width spot.
 */
export function normalizeCursorRange(
  range: { from?: number | null; to?: number | null } | null | undefined,
  textLength: number,
): { from: number; to: number } | null {
  if (!range) return null
  const { from, to } = range
  if (typeof from !== 'number' || typeof to !== 'number') return null
  if (!Number.isFinite(from) || !Number.isFinite(to)) return null
  const limit = Math.max(0, textLength)
  const start = Math.max(0, Math.min(limit, Math.floor(Math.min(from, to))))
  const end = Math.max(0, Math.min(limit, Math.ceil(Math.max(from, to))))
  if (end <= start) return null
  return { from: start, to: end }
}

/** A position inside a list of text chunks: which chunk, and how far into it. */
export type ChunkBoundary = { chunk: number; offset: number }

/**
 * Translate a range expressed in *collapsed* text into positions in the raw
 * text chunks it came from.
 *
 * Docsmith is shown each block as `textContent.replace(/\s+/g, ' ').trim()`
 * (see `lib/ai/document-context.ts`), so the offsets it proposes count
 * collapsed characters. The DOM stores the original whitespace — every newline
 * and indent run between tags — so counting raw text-node characters lands
 * somewhere else entirely, and the error compounds through the block. Measured
 * on a real document, 28 of 325 blocks disagreed, by up to 40 characters.
 *
 * This walks the same collapse rule the model was shown and records where each
 * collapsed character actually lives, so a highlight lands on the text Docsmith
 * is talking about.
 */
export function mapCollapsedRange(
  chunks: readonly string[],
  from: number,
  to: number,
): { start: ChunkBoundary; end: ChunkBoundary } | null {
  if (!Number.isFinite(from) || !Number.isFinite(to)) return null
  if (from < 0 || to <= from) return null

  // One entry per collapsed character, holding its span in the raw text.
  const positions: Array<{
    startChunk: number
    startOffset: number
    endChunk: number
    endOffset: number
  }> = []
  let run: { chunk: number; offset: number } | null = null
  let emittedAny = false

  for (let chunk = 0; chunk < chunks.length; chunk += 1) {
    const text = chunks[chunk]
    for (let offset = 0; offset < text.length; offset += 1) {
      if (/\s/.test(text[offset])) {
        // Leading whitespace is trimmed away, so it addresses nothing.
        if (emittedAny && !run) run = { chunk, offset }
        continue
      }
      if (run) {
        // A whitespace run collapses to one space, anchored at its first char.
        positions.push({
          startChunk: run.chunk,
          startOffset: run.offset,
          endChunk: run.chunk,
          endOffset: run.offset + 1,
        })
        run = null
      }
      positions.push({
        startChunk: chunk,
        startOffset: offset,
        endChunk: chunk,
        endOffset: offset + 1,
      })
      emittedAny = true
    }
  }

  const start = positions[from]
  // Offsets are proposed against text read earlier, so an overshooting end is
  // clamped rather than rejected; only a start past the end is unusable.
  const last = positions[Math.min(to, positions.length) - 1]
  if (!start || !last) return null
  return {
    start: { chunk: start.startChunk, offset: start.startOffset },
    end: { chunk: last.endChunk, offset: last.endOffset },
  }
}

/**
 * Voice outranks typed chat: when Docsmith is mid-sentence about a block, a
 * background chat request must not yank the cursor away. The hold only applies
 * while the holder is actually working — once it settles on `complete`/`error`
 * the other surface may take over, which is how typed chat "resumes control
 * when voice work finishes".
 */
export const CURSOR_SOURCE_PRIORITY: Record<DocsmithCursorSource, number> = {
  chat: 0,
  voice: 1,
}

export function canCursorSourceTakeOver(
  holder: { source: DocsmithCursorSource; phase: DocsmithCursorPhase } | null,
  incoming: DocsmithCursorSource,
): boolean {
  if (!holder) return true
  if (holder.source === incoming) return true
  if (!isBusyPhase(holder.phase)) return true
  return CURSOR_SOURCE_PRIORITY[incoming] > CURSOR_SOURCE_PRIORITY[holder.source]
}

/**
 * Monotonic token guard for cancelling stale cursor animations.
 *
 * A move is asynchronous (smooth scroll, wait, re-measure). If a second move
 * starts meanwhile, the first must not write its now-wrong geometry when it
 * wakes up. Callers claim a token before starting and check `isCurrent` after
 * every await.
 */
export type CursorSequence = {
  claim: () => number
  isCurrent: (token: number) => boolean
  cancel: () => void
}

export function createCursorSequence(): CursorSequence {
  let current = 0
  return {
    claim: () => ++current,
    isCurrent: (token: number) => token === current,
    cancel: () => {
      current += 1
    },
  }
}
