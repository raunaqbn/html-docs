import {
  getTableContext,
  type TableCommandChange,
} from './table-operations'

const MIN_COLUMN_WIDTH = 48
const MIN_ROW_HEIGHT = 28
const EDGE_HIT_SIZE = 7

export interface TableInteractionController {
  getSelectedCells: (
    table: HTMLTableElement,
    fallback: HTMLTableCellElement,
  ) => HTMLTableCellElement[]
  clearSelection: () => void
  cleanup: () => void
}

interface TableInteractionsOptions {
  onResizeCommit: (
    regionKey: string,
    change: TableCommandChange,
  ) => void
}

interface CellDragCandidate {
  pointerId: number
  table: HTMLTableElement
  anchor: HTMLTableCellElement
  selecting: boolean
}

interface ResizeState {
  kind: 'column' | 'row'
  pointerId: number
  table: HTMLTableElement
  index: number
  startClient: number
  startSize: number
  beforeHtml: string
}

function uniqueCells(cells: HTMLTableCellElement[]) {
  return Array.from(new Set(cells))
}

/**
 * Returns the complete rectangular grid range between two cells. Merged cells
 * intersecting that range are included once; merge validation remains in the
 * table-command layer.
 */
export function getRectangularTableCells(
  table: HTMLTableElement,
  anchor: HTMLTableCellElement,
  target: HTMLTableCellElement,
): HTMLTableCellElement[] {
  const anchorContext = getTableContext(table, anchor)
  const targetContext = getTableContext(table, target)
  if (!anchorContext || !targetContext) return [target]

  const top = Math.min(anchorContext.rowIndex, targetContext.rowIndex)
  const bottom = Math.max(anchorContext.rowIndex, targetContext.rowIndex)
  const left = Math.min(anchorContext.columnIndex, targetContext.columnIndex)
  const right = Math.max(
    anchorContext.columnIndex + Math.max(1, anchor.colSpan) - 1,
    targetContext.columnIndex + Math.max(1, target.colSpan) - 1,
  )

  const selected: HTMLTableCellElement[] = []
  Array.from(table.rows).forEach((row, rowIndex) => {
    if (rowIndex < top || rowIndex > bottom) return
    let columnIndex = 0
    Array.from(row.cells).forEach((cell) => {
      const span = Math.max(1, cell.colSpan)
      const cellLeft = columnIndex
      const cellRight = columnIndex + span - 1
      if (cellRight >= left && cellLeft <= right) selected.push(cell)
      columnIndex += span
    })
  })
  return uniqueCells(selected)
}

function ensureColumnElements(
  table: HTMLTableElement,
  columnCount: number,
): HTMLTableColElement[] {
  let group = table.querySelector(':scope > colgroup')
  if (!(group instanceof table.ownerDocument.defaultView!.HTMLTableColElement)) {
    group = table.ownerDocument.createElement('colgroup')
    table.insertBefore(group, table.firstChild)
  }

  // Normalize span-based cols so each logical column has an independent
  // resize target while preserving the original col attributes and styles.
  const normalized: HTMLTableColElement[] = []
  Array.from(group.children).forEach((node) => {
    if (!(node instanceof table.ownerDocument.defaultView!.HTMLTableColElement)) {
      return
    }
    const span = Math.max(1, node.span || 1)
    node.removeAttribute('span')
    normalized.push(node)
    for (let index = 1; index < span; index += 1) {
      normalized.push(node.cloneNode(true) as HTMLTableColElement)
    }
  })
  group.replaceChildren(...normalized)

  while (normalized.length < columnCount) {
    const column = table.ownerDocument.createElement('col')
    group.appendChild(column)
    normalized.push(column)
  }
  return normalized
}

export function setTableColumnWidth(
  table: HTMLTableElement,
  columnIndex: number,
  width: number,
): boolean {
  const firstCell = table.rows[0]?.cells[0]
  if (!firstCell) return false
  const columnCount =
    getTableContext(table, firstCell)?.columnCount ?? table.rows[0].cells.length
  if (columnIndex < 0 || columnIndex >= columnCount) return false
  const columns = ensureColumnElements(table, columnCount)
  columns[columnIndex].style.width = `${Math.max(MIN_COLUMN_WIDTH, Math.round(width))}px`
  table.style.tableLayout = 'fixed'
  return true
}

export function setTableRowHeight(
  table: HTMLTableElement,
  rowIndex: number,
  height: number,
): boolean {
  const row = table.rows[rowIndex]
  if (!row) return false
  row.style.height = `${Math.max(MIN_ROW_HEIGHT, Math.round(height))}px`
  return true
}

function closestCellFromEvent(event: Event): HTMLTableCellElement | null {
  for (const node of event.composedPath()) {
    if (
      node instanceof Element &&
      (node.tagName === 'TD' || node.tagName === 'TH')
    ) {
      return node as HTMLTableCellElement
    }
  }
  return null
}

function tableForCell(
  cell: HTMLTableCellElement | null,
): HTMLTableElement | null {
  return cell?.closest<HTMLTableElement>('table[data-editable-region]') ?? null
}

function makeOverlay(
  document: Document,
  cursor: string,
): HTMLDivElement {
  const overlay = document.createElement('div')
  Object.assign(overlay.style, {
    display: 'none',
    position: 'fixed',
    zIndex: '2147483000',
    cursor,
    boxSizing: 'border-box',
  })
  return overlay
}

export function setupTableInteractions(
  shadowRoot: ShadowRoot,
  { onResizeCommit }: TableInteractionsOptions,
): TableInteractionController {
  const document = shadowRoot.ownerDocument
  const view = document.defaultView
  if (!view) {
    return {
      getSelectedCells: (_table, fallback) => [fallback],
      clearSelection: () => {},
      cleanup: () => {},
    }
  }

  const selectionOverlay = makeOverlay(document, 'default')
  Object.assign(selectionOverlay.style, {
    pointerEvents: 'none',
    border: '2px solid rgb(35, 131, 226)',
    borderRadius: '2px',
    background: 'rgba(35, 131, 226, 0.10)',
  })

  const columnHandle = makeOverlay(document, 'col-resize')
  Object.assign(columnHandle.style, {
    width: `${EDGE_HIT_SIZE * 2}px`,
    background:
      'linear-gradient(to right, transparent 6px, rgb(35, 131, 226) 6px, rgb(35, 131, 226) 8px, transparent 8px)',
  })

  const rowHandle = makeOverlay(document, 'row-resize')
  Object.assign(rowHandle.style, {
    height: `${EDGE_HIT_SIZE * 2}px`,
    background:
      'linear-gradient(to bottom, transparent 6px, rgb(35, 131, 226) 6px, rgb(35, 131, 226) 8px, transparent 8px)',
  })

  // Keep transient affordances outside the shadow tree so export/snapshot
  // code that serializes shadowRoot.innerHTML can never persist them.
  document.body.append(selectionOverlay, columnHandle, rowHandle)

  let selected:
    | {
        table: HTMLTableElement
        anchor: HTMLTableCellElement
        cells: HTMLTableCellElement[]
      }
    | null = null
  let dragCandidate: CellDragCandidate | null = null
  let resize: ResizeState | null = null
  let hoveredColumn:
    | {
        table: HTMLTableElement
        columnIndex: number
        cell: HTMLTableCellElement
      }
    | null = null
  let hoveredRow:
    | {
        table: HTMLTableElement
        rowIndex: number
        row: HTMLTableRowElement
      }
    | null = null

  const hideHandles = () => {
    columnHandle.style.display = 'none'
    rowHandle.style.display = 'none'
    hoveredColumn = null
    hoveredRow = null
  }

  const clearSelection = () => {
    selected = null
    selectionOverlay.style.display = 'none'
  }

  const renderSelection = (
    table: HTMLTableElement,
    anchor: HTMLTableCellElement,
    cells: HTMLTableCellElement[],
  ) => {
    const rects = cells.map((cell) => cell.getBoundingClientRect())
    if (!rects.length) {
      clearSelection()
      return
    }
    const left = Math.min(...rects.map((rect) => rect.left))
    const top = Math.min(...rects.map((rect) => rect.top))
    const right = Math.max(...rects.map((rect) => rect.right))
    const bottom = Math.max(...rects.map((rect) => rect.bottom))
    Object.assign(selectionOverlay.style, {
      display: 'block',
      left: `${left}px`,
      top: `${top}px`,
      width: `${right - left}px`,
      height: `${bottom - top}px`,
    })
    selected = { table, anchor, cells }
  }

  const cellAtPoint = (
    clientX: number,
    clientY: number,
  ): HTMLTableCellElement | null => {
    const node = shadowRoot.elementFromPoint?.(clientX, clientY)
    return node instanceof Element
      ? node.closest<HTMLTableCellElement>('th, td')
      : null
  }

  const showColumnHandle = (
    table: HTMLTableElement,
    cell: HTMLTableCellElement,
  ) => {
    const context = getTableContext(table, cell)
    if (!context) return
    const tableRect = table.getBoundingClientRect()
    const cellRect = cell.getBoundingClientRect()
    const columnIndex =
      context.columnIndex + Math.max(1, cell.colSpan) - 1
    hoveredColumn = { table, columnIndex, cell }
    hoveredRow = null
    rowHandle.style.display = 'none'
    Object.assign(columnHandle.style, {
      display: 'block',
      left: `${cellRect.right - EDGE_HIT_SIZE}px`,
      top: `${tableRect.top}px`,
      height: `${tableRect.height}px`,
    })
  }

  const showRowHandle = (
    table: HTMLTableElement,
    cell: HTMLTableCellElement,
  ) => {
    const row = cell.parentElement as HTMLTableRowElement | null
    if (!row) return
    const rowIndex = Array.from(table.rows).indexOf(row)
    if (rowIndex < 0) return
    const tableRect = table.getBoundingClientRect()
    const rowRect = row.getBoundingClientRect()
    hoveredRow = { table, rowIndex, row }
    hoveredColumn = null
    columnHandle.style.display = 'none'
    Object.assign(rowHandle.style, {
      display: 'block',
      left: `${tableRect.left}px`,
      top: `${rowRect.bottom - EDGE_HIT_SIZE}px`,
      width: `${tableRect.width}px`,
    })
  }

  const handleShadowPointerMove = (event: PointerEvent) => {
    if (resize || dragCandidate?.selecting || event.buttons !== 0) return
    const cell = closestCellFromEvent(event)
    const table = tableForCell(cell)
    if (!cell || !table) {
      if (
        event.target !== columnHandle &&
        event.target !== rowHandle
      ) {
        hideHandles()
      }
      return
    }
    const rect = cell.getBoundingClientRect()
    const leftDistance = Math.abs(rect.left - event.clientX)
    const rightDistance = Math.abs(rect.right - event.clientX)
    const topDistance = Math.abs(rect.top - event.clientY)
    const bottomDistance = Math.abs(rect.bottom - event.clientY)
    const nearestVertical = Math.min(leftDistance, rightDistance)
    const nearestHorizontal = Math.min(topDistance, bottomDistance)
    if (nearestVertical <= EDGE_HIT_SIZE && nearestVertical <= nearestHorizontal) {
      if (leftDistance < rightDistance) {
        const previousCell = cell.previousElementSibling
        if (
          previousCell instanceof
          table.ownerDocument.defaultView!.HTMLTableCellElement
        ) {
          showColumnHandle(table, previousCell)
        } else {
          hideHandles()
        }
        return
      }
      showColumnHandle(table, cell)
    } else if (nearestHorizontal <= EDGE_HIT_SIZE) {
      if (topDistance < bottomDistance) {
        const row = cell.parentElement as HTMLTableRowElement | null
        const rowIndex = row ? Array.from(table.rows).indexOf(row) : -1
        const previousRow = rowIndex > 0 ? table.rows[rowIndex - 1] : null
        const previousCell =
          previousRow?.cells[Math.min(cell.cellIndex, previousRow.cells.length - 1)]
        if (previousCell) {
          showRowHandle(table, previousCell)
        } else {
          hideHandles()
        }
        return
      }
      showRowHandle(table, cell)
    } else {
      hideHandles()
    }
  }

  const handleShadowPointerDown = (event: PointerEvent) => {
    if (event.button !== 0 || resize) return
    const cell = closestCellFromEvent(event)
    const table = tableForCell(cell)
    if (!cell || !table) {
      clearSelection()
      dragCandidate = null
      return
    }

    hideHandles()
    if (event.shiftKey && selected?.table === table) {
      event.preventDefault()
      const cells = getRectangularTableCells(table, selected.anchor, cell)
      renderSelection(table, selected.anchor, cells)
      dragCandidate = null
      return
    }

    clearSelection()
    dragCandidate = {
      pointerId: event.pointerId,
      table,
      anchor: cell,
      selecting: false,
    }
  }

  const handleWindowPointerMove = (event: PointerEvent) => {
    if (resize && event.pointerId === resize.pointerId) {
      event.preventDefault()
      const delta =
        (resize.kind === 'column' ? event.clientX : event.clientY) -
        resize.startClient
      if (resize.kind === 'column') {
        setTableColumnWidth(
          resize.table,
          resize.index,
          resize.startSize + delta,
        )
        const tableRect = resize.table.getBoundingClientRect()
        Object.assign(columnHandle.style, {
          left: `${event.clientX - EDGE_HIT_SIZE}px`,
          top: `${tableRect.top}px`,
          height: `${tableRect.height}px`,
        })
      } else {
        setTableRowHeight(
          resize.table,
          resize.index,
          resize.startSize + delta,
        )
        const tableRect = resize.table.getBoundingClientRect()
        Object.assign(rowHandle.style, {
          left: `${tableRect.left}px`,
          top: `${event.clientY - EDGE_HIT_SIZE}px`,
          width: `${tableRect.width}px`,
        })
      }
      return
    }

    if (
      !dragCandidate ||
      event.pointerId !== dragCandidate.pointerId ||
      (event.buttons & 1) === 0
    ) {
      return
    }
    const cell = cellAtPoint(event.clientX, event.clientY)
    if (!cell || tableForCell(cell) !== dragCandidate.table) return
    if (!dragCandidate.selecting && cell === dragCandidate.anchor) return

    dragCandidate.selecting = true
    event.preventDefault()
    ;(
      shadowRoot as ShadowRoot & {
        getSelection?: () => Selection | null
      }
    ).getSelection?.()?.removeAllRanges()
    view.getSelection()?.removeAllRanges()
    const cells = getRectangularTableCells(
      dragCandidate.table,
      dragCandidate.anchor,
      cell,
    )
    renderSelection(dragCandidate.table, dragCandidate.anchor, cells)
  }

  const finishResize = () => {
    if (!resize) return
    const { table, beforeHtml } = resize
    const afterHtml = table.innerHTML
    if (afterHtml !== beforeHtml) {
      const regionKey = table.dataset.editableRegion
      if (regionKey) {
        onResizeCommit(regionKey, { beforeHtml, afterHtml })
      }
    }
    resize = null
    hideHandles()
  }

  const handleWindowPointerUp = (event: PointerEvent) => {
    if (resize?.pointerId === event.pointerId) {
      finishResize()
      return
    }
    if (dragCandidate?.pointerId === event.pointerId) {
      dragCandidate = null
    }
  }

  const handleColumnResizeStart = (event: PointerEvent) => {
    if (!hoveredColumn) return
    event.preventDefault()
    event.stopPropagation()
    clearSelection()
    const cellRect = hoveredColumn.cell.getBoundingClientRect()
    resize = {
      kind: 'column',
      pointerId: event.pointerId,
      table: hoveredColumn.table,
      index: hoveredColumn.columnIndex,
      startClient: event.clientX,
      startSize:
        cellRect.width / Math.max(1, hoveredColumn.cell.colSpan),
      beforeHtml: hoveredColumn.table.innerHTML,
    }
  }

  const handleRowResizeStart = (event: PointerEvent) => {
    if (!hoveredRow) return
    event.preventDefault()
    event.stopPropagation()
    clearSelection()
    resize = {
      kind: 'row',
      pointerId: event.pointerId,
      table: hoveredRow.table,
      index: hoveredRow.rowIndex,
      startClient: event.clientY,
      startSize: hoveredRow.row.getBoundingClientRect().height,
      beforeHtml: hoveredRow.table.innerHTML,
    }
  }

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') clearSelection()
  }

  const handleViewportChange = () => {
    hideHandles()
    if (selected) {
      renderSelection(selected.table, selected.anchor, selected.cells)
    }
  }

  shadowRoot.addEventListener(
    'pointermove',
    handleShadowPointerMove as EventListener,
  )
  shadowRoot.addEventListener(
    'pointerdown',
    handleShadowPointerDown as EventListener,
    true,
  )
  view.addEventListener('pointermove', handleWindowPointerMove)
  view.addEventListener('pointerup', handleWindowPointerUp)
  view.addEventListener('pointercancel', handleWindowPointerUp)
  view.addEventListener('scroll', handleViewportChange, true)
  view.addEventListener('resize', handleViewportChange)
  columnHandle.addEventListener('pointerdown', handleColumnResizeStart)
  rowHandle.addEventListener('pointerdown', handleRowResizeStart)
  shadowRoot.addEventListener('keydown', handleKeyDown as EventListener)

  return {
    getSelectedCells: (table, fallback) =>
      selected?.table === table && selected.cells.includes(fallback)
        ? selected.cells
        : [fallback],
    clearSelection,
    cleanup: () => {
      shadowRoot.removeEventListener(
        'pointermove',
        handleShadowPointerMove as EventListener,
      )
      shadowRoot.removeEventListener(
        'pointerdown',
        handleShadowPointerDown as EventListener,
        true,
      )
      view.removeEventListener('pointermove', handleWindowPointerMove)
      view.removeEventListener('pointerup', handleWindowPointerUp)
      view.removeEventListener('pointercancel', handleWindowPointerUp)
      view.removeEventListener('scroll', handleViewportChange, true)
      view.removeEventListener('resize', handleViewportChange)
      columnHandle.removeEventListener(
        'pointerdown',
        handleColumnResizeStart,
      )
      rowHandle.removeEventListener('pointerdown', handleRowResizeStart)
      shadowRoot.removeEventListener('keydown', handleKeyDown as EventListener)
      selectionOverlay.remove()
      columnHandle.remove()
      rowHandle.remove()
    },
  }
}
