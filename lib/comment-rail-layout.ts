export type CommentRailItem = {
  id: string
  /** Position relative to the scrollable rail, not the document. */
  anchorTop: number | null
  height: number
}

export const COMMENT_RAIL_GAP = 12

/** Keep every thread reachable, with anchor alignment only where space permits. */
export function layoutCommentRail(items: CommentRailItem[], viewportHeight: number) {
  const ordered = [...items].sort((a, b) =>
    (a.anchorTop ?? Infinity) - (b.anchorTop ?? Infinity),
  )
  let remainingHeight = ordered.reduce((sum, item) => sum + item.height, 0)
    + Math.max(0, ordered.length - 1) * COMMENT_RAIL_GAP
  let cursor = 0

  return ordered.map((item) => {
    // Anchors outside the viewport dock in the list instead of disappearing.
    const desiredTop = item.anchorTop != null && item.anchorTop < viewportHeight
      ? Math.max(0, item.anchorTop)
      : 0
    // Reserve room for subsequent cards. When the list is taller than the
    // viewport, remove empty anchor gaps and let the entire list scroll.
    const latestTop = Math.max(0, viewportHeight - remainingHeight)
    const top = Math.max(cursor, Math.min(desiredTop, latestTop))
    const spaceBefore = top - cursor
    cursor = top + item.height + COMMENT_RAIL_GAP
    remainingHeight -= item.height + COMMENT_RAIL_GAP
    return { ...item, top, spaceBefore }
  })
}
