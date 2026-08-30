/**
 * Custom PDF text selection engine.
 *
 * Replaces browser-native selection with a column-aware selection model
 * that understands PDF layout (like macOS Preview). Parses pdfjs
 * getTextContent() items into positioned, column-grouped structures
 * with hit-testing and reading-order traversal.
 */

// ── Types ──────────────────────────────────────────────────────────────

/** A single positioned text item with screen-coordinate bounding box. */
export interface TextItemBox {
  /** Index in the original TextContent items array */
  index: number
  /** The text string */
  str: string
  /** Screen-coordinate bounding box (relative to page container) */
  left: number
  top: number
  width: number
  height: number
  /** Which column this item belongs to (0-indexed) */
  column: number
  /** Reading-order rank (0 = first item read, N = last) */
  readingOrder: number
  /** Character offset from the start of the page's full text (in reading order) */
  charOffset: number
}

/** A detected column region on the page. */
export interface ColumnRegion {
  /** Column index (0 = leftmost) */
  index: number
  /** Left edge of the column (screen px) */
  left: number
  /** Right edge of the column (screen px) */
  right: number
}

/** The full text model for a single PDF page. */
export interface PageTextModel {
  /** Page number (1-based) */
  pageNum: number
  /** All text items in reading order */
  items: TextItemBox[]
  /** Detected columns */
  columns: ColumnRegion[]
  /** Full page text in reading order */
  fullText: string
  /** Page dimensions in screen coords */
  pageWidth: number
  pageHeight: number
}

/** Reference to a selection point. */
export interface SelectionPoint {
  /** The item index in PageTextModel.items */
  itemIndex: number
  /** Character offset within the item's str */
  charIndex: number
}

/** Result of getItemsBetween. */
export interface SelectionRange {
  /** Items in reading order between start and end */
  items: TextItemBox[]
  /** Per-item character ranges: [startChar, endChar) within each item */
  charRanges: Array<{ itemIndex: number; start: number; end: number }>
  /** The full selected text */
  text: string
  /** Anchor offset (character position in page full text) */
  anchorOffset: number
}

// ── Build model ────────────────────────────────────────────────────────

/**
 * Build a PageTextModel from pdfjs getTextContent() result.
 *
 * @param textContentItems - items from page.getTextContent().items
 * @param viewport - the scaled viewport used for rendering
 * @param pageNum - 1-based page number
 */
export function buildPageTextModel(
  textContentItems: Array<{
    str?: string
    transform?: number[]
    width?: number
    height?: number
    hasEOL?: boolean
  }>,
  viewport: { scale: number; width: number; height: number; viewBox: number[]; transform?: number[] },
  pageNum: number,
): PageTextModel {
  // Step 1: Convert each text item to screen-coordinate bounding boxes
  // We use the viewport transform matrix to match exactly what pdfjs TextLayer does.
  // The viewport.transform is a 6-element CSS matrix [a, b, c, d, e, f] that maps
  // PDF user-space coords to CSS pixel coords (with Y-flip baked in).
  const rawItems: Array<TextItemBox & { _pdfY: number }> = []

  const vt = viewport.transform // [a, b, c, d, e, f]
  const scale = viewport.scale

  for (let i = 0; i < textContentItems.length; i++) {
    const item = textContentItems[i]
    if (!item.str || item.str.trim() === '' || !item.transform) continue

    const tx = item.transform
    // tx: [scaleX, skewY, skewX, scaleY, translateX, translateY]
    const fontSize = Math.abs(tx[3]) || Math.abs(tx[0]) || 12
    const pdfX = tx[4]
    const pdfY = tx[5]

    let screenLeft: number
    let screenTop: number
    const screenWidth = (item.width ?? 0) * scale
    const screenHeight = fontSize * scale

    if (vt) {
      // Apply the viewport transform: same as CSS matrix(a,b,c,d,e,f)
      // point transform: x' = a*x + c*y + e, y' = b*x + d*y + f
      screenLeft = vt[0] * pdfX + vt[2] * pdfY + vt[4]
      // The transform gives us the baseline Y; subtract font height to get top edge
      screenTop = vt[1] * pdfX + vt[3] * pdfY + vt[5] - screenHeight
    } else {
      // Fallback: manual conversion
      screenLeft = pdfX * scale
      screenTop = viewport.height - (pdfY * scale) - screenHeight
    }

    if (screenWidth <= 0 || screenHeight <= 0) continue

    rawItems.push({
      index: i,
      str: item.str,
      left: screenLeft,
      top: screenTop,
      width: screenWidth,
      height: screenHeight,
      column: 0,
      readingOrder: 0,
      charOffset: 0,
      _pdfY: pdfY,
    })
  }

  if (rawItems.length === 0) {
    return {
      pageNum,
      items: [],
      columns: [],
      fullText: '',
      pageWidth: viewport.width,
      pageHeight: viewport.height,
    }
  }

  // Step 2: Detect columns
  const columns = detectColumns(rawItems, viewport.width)

  if (columns.length > 1) {
    console.log(`[pdf-selection] Page ${pageNum}: detected ${columns.length} columns`, columns.map(c => `[${Math.round(c.left)}-${Math.round(c.right)}]`).join(' '))
  }

  // Step 3: Assign columns to items
  for (const item of rawItems) {
    const itemCenterX = item.left + item.width / 2
    let bestCol = 0
    let bestDist = Infinity
    for (const col of columns) {
      const colCenter = (col.left + col.right) / 2
      const dist = Math.abs(itemCenterX - colCenter)
      if (dist < bestDist) {
        bestDist = dist
        bestCol = col.index
      }
    }
    item.column = bestCol
  }

  // Step 4: Establish reading order
  // Sort by column first, then top-to-bottom, then left-to-right within a line
  const lineThreshold = 4 // pixels - items within this Y-distance are on the same line

  const sorted = [...rawItems].sort((a, b) => {
    // Column first
    if (a.column !== b.column) return a.column - b.column
    // Then Y (top to bottom) with line grouping
    const yDiff = a.top - b.top
    if (Math.abs(yDiff) > lineThreshold) return yDiff
    // Same line: left to right
    return a.left - b.left
  })

  // Assign reading order and character offsets
  let charOffset = 0
  const items: TextItemBox[] = sorted.map((item, order) => {
    const result: TextItemBox = {
      index: item.index,
      str: item.str,
      left: item.left,
      top: item.top,
      width: item.width,
      height: item.height,
      column: item.column,
      readingOrder: order,
      charOffset,
    }
    charOffset += item.str.length
    return result
  })

  const fullText = items.map(it => it.str).join('')

  return {
    pageNum,
    items,
    columns,
    fullText,
    pageWidth: viewport.width,
    pageHeight: viewport.height,
  }
}

// ── Column detection ───────────────────────────────────────────────────

/**
 * Detect column boundaries by finding vertical gaps in text coverage.
 * Works for single-column, two-column, and multi-column layouts.
 */
function detectColumns(
  items: Array<{ left: number; width: number; top: number; height: number }>,
  pageWidth: number,
): ColumnRegion[] {
  if (items.length === 0) {
    return [{ index: 0, left: 0, right: pageWidth }]
  }

  // Filter out full-width items (titles, headers, footnotes) before
  // building the histogram.  These span most of the page and pollute
  // the gap region in multi-column layouts.
  const widthThreshold = pageWidth * 0.6
  const narrowItems = items.filter(item => item.width < widthThreshold)

  // Use narrow items for gap detection; fall back to all items if
  // everything is wide (single-column doc or unusual layout).
  const histItems = narrowItems.length >= items.length * 0.3 ? narrowItems : items

  // Build a horizontal coverage histogram
  // Divide the page width into bins and count how many text items cover each bin
  const binCount = 200
  const binWidth = pageWidth / binCount
  const bins = new Array(binCount).fill(0)

  for (const item of histItems) {
    const startBin = Math.max(0, Math.floor(item.left / binWidth))
    const endBin = Math.min(binCount - 1, Math.floor((item.left + item.width) / binWidth))
    for (let b = startBin; b <= endBin; b++) {
      bins[b]++
    }
  }

  // Find the maximum coverage to set a threshold
  const maxCoverage = Math.max(...bins)
  if (maxCoverage === 0) {
    return [{ index: 0, left: 0, right: pageWidth }]
  }

  // Find gaps: runs of bins with low coverage
  // Only consider gaps in the middle 80% of the page (avoid margins)
  const marginBins = Math.floor(binCount * 0.1)
  // Use 15% of max as threshold (was 5%, too tight for papers with
  // a few full-width elements like titles/abstracts)
  const gapThreshold = Math.max(1, maxCoverage * 0.15)
  const minGapBins = 2 // minimum gap width (~1% of page width)

  const gaps: Array<{ startBin: number; endBin: number; center: number; width: number }> = []
  let gapStart = -1

  for (let b = marginBins; b < binCount - marginBins; b++) {
    if (bins[b] < gapThreshold) {
      if (gapStart === -1) gapStart = b
    } else {
      if (gapStart !== -1) {
        const gapLen = b - gapStart
        if (gapLen >= minGapBins) {
          gaps.push({
            startBin: gapStart,
            endBin: b - 1,
            center: ((gapStart + b - 1) / 2) * binWidth,
            width: gapLen * binWidth,
          })
        }
        gapStart = -1
      }
    }
  }
  // Close trailing gap
  if (gapStart !== -1) {
    const gapLen = (binCount - marginBins) - gapStart
    if (gapLen >= minGapBins) {
      gaps.push({
        startBin: gapStart,
        endBin: binCount - marginBins - 1,
        center: ((gapStart + binCount - marginBins - 1) / 2) * binWidth,
        width: gapLen * binWidth,
      })
    }
  }

  // No significant gaps → single column
  if (gaps.length === 0) {
    return [{ index: 0, left: 0, right: pageWidth }]
  }

  // For two-column papers, pick the strongest gap if multiple are found
  // (e.g. one real column gap plus minor noise gaps)
  // Sort by gap width descending, keep only gaps that are at least 30%
  // as wide as the widest
  if (gaps.length > 1) {
    gaps.sort((a, b) => b.width - a.width)
    const maxGapWidth = gaps[0].width
    const significantGaps = gaps.filter(g => g.width >= maxGapWidth * 0.3)
    gaps.length = 0
    gaps.push(...significantGaps)
    // Re-sort by center position (left to right) for correct column ordering
    gaps.sort((a, b) => a.center - b.center)
  }

  // Build column regions from gaps
  const columnBoundaries = [0, ...gaps.map(g => g.center), pageWidth]
  const columns: ColumnRegion[] = []
  for (let i = 0; i < columnBoundaries.length - 1; i++) {
    columns.push({
      index: i,
      left: columnBoundaries[i],
      right: columnBoundaries[i + 1],
    })
  }

  return columns
}

// ── Hit testing ────────────────────────────────────────────────────────

/**
 * Find which text item is at (x, y) in page-relative screen coords.
 * Returns the item index in model.items or -1 if nothing found.
 *
 * Uses a generous vertical tolerance so clicking between lines still
 * finds the nearest item.
 */
export function hitTest(model: PageTextModel, x: number, y: number): number {
  if (model.items.length === 0) return -1

  let bestIndex = -1
  let bestDist = Infinity

  for (let i = 0; i < model.items.length; i++) {
    const item = model.items[i]
    // Expand hit zone vertically by half the line height
    const vPad = item.height * 0.5
    const hPad = 2

    if (
      x >= item.left - hPad &&
      x <= item.left + item.width + hPad &&
      y >= item.top - vPad &&
      y <= item.top + item.height + vPad
    ) {
      // Use distance to item center as tiebreaker
      const cx = item.left + item.width / 2
      const cy = item.top + item.height / 2
      const dist = Math.hypot(x - cx, y - cy)
      if (dist < bestDist) {
        bestDist = dist
        bestIndex = i
      }
    }
  }

  // If no direct hit, find nearest item within reasonable range
  if (bestIndex === -1) {
    const maxRange = 30 // px
    for (let i = 0; i < model.items.length; i++) {
      const item = model.items[i]
      const cx = item.left + item.width / 2
      const cy = item.top + item.height / 2
      const dist = Math.hypot(x - cx, y - cy)
      if (dist < maxRange && dist < bestDist) {
        bestDist = dist
        bestIndex = i
      }
    }
  }

  return bestIndex
}

/**
 * Find the character index within an item at an x-coordinate.
 * Divides the item width evenly across characters.
 */
export function charIndexAtX(item: TextItemBox, x: number): number {
  if (!item.str || item.str.length === 0) return 0
  const relX = x - item.left
  const charWidth = item.width / item.str.length
  const idx = Math.round(relX / charWidth)
  return Math.max(0, Math.min(idx, item.str.length))
}

/**
 * Column-constrained hit test.
 *
 * Finds the nearest item in the same column as `anchorColumn`.
 * If the cursor is within that column's horizontal bounds, only items in
 * that column are considered.  If the cursor is clearly in a different
 * column AND the drag has moved past the bottom (or top) of the anchor
 * column, the selection is allowed to extend into the next column.
 *
 * For the common case (dragging within a column), this prevents
 * cross-column jumps entirely.
 */
export function hitTestInColumn(
  model: PageTextModel,
  x: number,
  y: number,
  anchorColumn: number,
): number {
  if (model.items.length === 0) return -1

  // Gather items that belong to the anchor column
  const colItems = model.items
    .map((item, idx) => ({ item, idx }))
    .filter(({ item }) => item.column === anchorColumn)

  if (colItems.length === 0) return hitTest(model, x, y)

  // Find the column region for the anchor
  const colRegion = model.columns.find(c => c.index === anchorColumn)

  // If the cursor X is within the anchor column's horizontal bounds
  // (with some padding), constrain to that column
  const colPad = 20 // px tolerance
  const cursorInAnchorCol = colRegion
    ? x >= colRegion.left - colPad && x <= colRegion.right + colPad
    : true

  if (cursorInAnchorCol) {
    // Find nearest item in the anchor column only
    let bestIdx = -1
    let bestDist = Infinity

    for (const { item, idx } of colItems) {
      const vPad = item.height * 0.5
      // Check if y is near this item's vertical range
      if (y >= item.top - vPad && y <= item.top + item.height + vPad) {
        const cx = item.left + item.width / 2
        const dist = Math.abs(x - cx)
        if (dist < bestDist) {
          bestDist = dist
          bestIdx = idx
        }
      }
    }

    // If no vertical match, find the closest item by Y in the column
    if (bestIdx === -1) {
      for (const { item, idx } of colItems) {
        const cy = item.top + item.height / 2
        const dist = Math.abs(y - cy)
        if (dist < bestDist) {
          bestDist = dist
          bestIdx = idx
        }
      }
    }

    if (bestIdx >= 0) return bestIdx
  }

  // Cursor is outside the anchor column -- for multi-column layouts,
  // do NOT cross into another column during drag. Clamp to the edge
  // item of the anchor column instead.
  const isMultiColumn = model.columns.length > 1

  const anchorColBottom = colItems.reduce(
    (max, { item }) => Math.max(max, item.top + item.height),
    0,
  )
  const anchorColTop = colItems.reduce(
    (min, { item }) => Math.min(min, item.top),
    Infinity,
  )

  if (!isMultiColumn && (y > anchorColBottom + 20 || y < anchorColTop - 20)) {
    // Single-column doc: allow unconstrained hit test past column bounds
    return hitTest(model, x, y)
  }

  // Multi-column: stay in anchor column, pick last or first item
  if (y > anchorColBottom) {
    return colItems[colItems.length - 1].idx
  }
  if (y < anchorColTop) {
    return colItems[0].idx
  }

  // Shouldn't reach here, but fallback to nearest in column
  return colItems[0].idx
}

// ── Selection range ────────────────────────────────────────────────────

/**
 * Get all items between two selection points, following reading order.
 * If start and end are in the same column, stays within that column.
 * If they span columns, follows reading order across columns.
 */
export function getSelectionRange(
  model: PageTextModel,
  startItemIdx: number,
  startCharIdx: number,
  endItemIdx: number,
  endCharIdx: number,
): SelectionRange | null {
  if (model.items.length === 0) return null
  if (startItemIdx < 0 || endItemIdx < 0) return null

  // Items are already in reading order in model.items
  // Ensure start <= end in reading order
  let sIdx = startItemIdx
  let sChar = startCharIdx
  let eIdx = endItemIdx
  let eChar = endCharIdx

  if (sIdx > eIdx || (sIdx === eIdx && sChar > eChar)) {
    // Swap
    ;[sIdx, eIdx] = [eIdx, sIdx]
    ;[sChar, eChar] = [eChar, sChar]
  }

  const selectedItems: TextItemBox[] = []
  const charRanges: Array<{ itemIndex: number; start: number; end: number }> = []
  const textParts: string[] = []
  let anchorOffset = -1

  for (let i = sIdx; i <= eIdx; i++) {
    const item = model.items[i]
    const start = i === sIdx ? sChar : 0
    const end = i === eIdx ? eChar : item.str.length

    if (start >= end && i !== sIdx && i !== eIdx) continue
    if (start === end && sIdx === eIdx) continue

    selectedItems.push(item)
    charRanges.push({ itemIndex: i, start, end })
    textParts.push(item.str.slice(start, end))

    if (anchorOffset === -1) {
      anchorOffset = item.charOffset + start
    }
  }

  const text = textParts.join('')
  if (!text.trim()) return null

  return {
    items: selectedItems,
    charRanges,
    text,
    anchorOffset: anchorOffset >= 0 ? anchorOffset : 0,
  }
}

// ── Selection highlight rectangles ─────────────────────────────────────

/** A rectangle to render as a selection or comment highlight. */
export interface HighlightRect {
  left: number
  top: number
  width: number
  height: number
}

/**
 * Compute highlight rectangles for a selection range.
 * Merges adjacent items on the same line into single rectangles.
 */
export function getHighlightRects(
  model: PageTextModel,
  charRanges: Array<{ itemIndex: number; start: number; end: number }>,
): HighlightRect[] {
  if (charRanges.length === 0) return []

  const rects: HighlightRect[] = []
  let currentRect: HighlightRect | null = null
  const lineThreshold = 4

  for (const range of charRanges) {
    const item = model.items[range.itemIndex]
    if (!item) continue

    // Calculate the sub-item rect based on character range
    const charWidth = item.str.length > 0 ? item.width / item.str.length : item.width
    const left = item.left + range.start * charWidth
    const width = (range.end - range.start) * charWidth
    const top = item.top
    const height = item.height

    if (
      currentRect &&
      Math.abs(top - currentRect.top) < lineThreshold &&
      left <= currentRect.left + currentRect.width + 4 // small gap tolerance
    ) {
      // Merge into current rect (extend right edge)
      const newRight = Math.max(currentRect.left + currentRect.width, left + width)
      currentRect.width = newRight - currentRect.left
      // Use tallest height
      currentRect.height = Math.max(currentRect.height, height)
      // Use topmost top
      currentRect.top = Math.min(currentRect.top, top)
    } else {
      // Start new rect
      if (currentRect) rects.push(currentRect)
      currentRect = { left, top, width, height }
    }
  }

  if (currentRect) rects.push(currentRect)
  return rects
}

// ── Comment highlight support ──────────────────────────────────────────

/**
 * Find the char ranges for a comment highlight by matching selectedText
 * against the model's full text.
 */
export function findCommentHighlightRanges(
  model: PageTextModel,
  selectedText: string,
  anchorOffset?: number,
): Array<{ itemIndex: number; start: number; end: number }> | null {
  if (!selectedText || model.items.length === 0) return null

  // Prefer the stored character offset so repeated phrases highlight the
  // exact passage that was commented on. Older comments have no offset and
  // retain the original first-match behavior.
  const anchoredIndex =
    typeof anchorOffset === 'number' &&
    anchorOffset >= 0 &&
    model.fullText.slice(anchorOffset, anchorOffset + selectedText.length) === selectedText
      ? anchorOffset
      : -1
  const idx = anchoredIndex >= 0 ? anchoredIndex : model.fullText.indexOf(selectedText)
  if (idx === -1) return null

  const endIdx = idx + selectedText.length
  const ranges: Array<{ itemIndex: number; start: number; end: number }> = []

  for (let i = 0; i < model.items.length; i++) {
    const item = model.items[i]
    const itemStart = item.charOffset
    const itemEnd = itemStart + item.str.length

    if (itemEnd <= idx) continue // before selection
    if (itemStart >= endIdx) break // past selection

    const start = Math.max(0, idx - itemStart)
    const end = Math.min(item.str.length, endIdx - itemStart)
    if (start < end) {
      ranges.push({ itemIndex: i, start, end })
    }
  }

  return ranges.length > 0 ? ranges : null
}
