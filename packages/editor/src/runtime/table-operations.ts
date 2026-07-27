export type TableCommand =
  | 'insertRowAbove'
  | 'insertRowBelow'
  | 'insertColumnLeft'
  | 'insertColumnRight'
  | 'moveRowUp'
  | 'moveRowDown'
  | 'moveColumnLeft'
  | 'moveColumnRight'
  | 'deleteRow'
  | 'deleteColumn'
  | 'mergeCells'
  | 'unmergeCell'
  | 'distributeRows'
  | 'distributeColumns'
  | 'toggleHeaderRow'
  | 'alignTop'
  | 'alignMiddle'
  | 'alignBottom'
  | 'setCellBackground'

export interface TableCellPosition {
  rowIndex: number
  cellIndex: number
}

export interface TableContext {
  rowIndex: number
  cellIndex: number
  columnIndex: number
  rowCount: number
  columnCount: number
  selectedCells: TableCellPosition[]
  canMerge: boolean
  isMerged: boolean
  hasMergedCells: boolean
}

export interface TableCommandChange {
  beforeHtml: string
  afterHtml: string
}

interface GridCell {
  element: HTMLTableCellElement
  rowIndex: number
  cellIndex: number
  columnIndex: number
  rowSpan: number
  colSpan: number
}

interface TableGrid {
  rows: GridCell[][]
  cells: GridCell[]
  columnCount: number
}

function buildGrid(table: HTMLTableElement): TableGrid {
  const rows: GridCell[][] = []
  const cells: GridCell[] = []
  let columnCount = 0

  Array.from(table.rows).forEach((row, rowIndex) => {
    rows[rowIndex] ||= []
    let columnIndex = 0
    Array.from(row.cells).forEach((cell, cellIndex) => {
      while (rows[rowIndex][columnIndex]) columnIndex += 1
      const rowSpan = Math.max(1, cell.rowSpan || 1)
      const colSpan = Math.max(1, cell.colSpan || 1)
      const ref: GridCell = {
        element: cell,
        rowIndex,
        cellIndex,
        columnIndex,
        rowSpan,
        colSpan,
      }
      cells.push(ref)
      for (let rowOffset = 0; rowOffset < rowSpan; rowOffset += 1) {
        rows[rowIndex + rowOffset] ||= []
        for (let columnOffset = 0; columnOffset < colSpan; columnOffset += 1) {
          rows[rowIndex + rowOffset][columnIndex + columnOffset] = ref
        }
      }
      columnIndex += colSpan
      columnCount = Math.max(columnCount, columnIndex)
    })
  })

  return { rows, cells, columnCount }
}

function cellAtPosition(
  grid: TableGrid,
  position: TableCellPosition,
): GridCell | null {
  return (
    grid.cells.find(
      (cell) =>
        cell.rowIndex === position.rowIndex &&
        cell.cellIndex === position.cellIndex,
    ) ?? null
  )
}

function selectedGridCells(
  grid: TableGrid,
  selected: TableCellPosition[],
): GridCell[] {
  const keys = new Set(
    selected.map(({ rowIndex, cellIndex }) => `${rowIndex}:${cellIndex}`),
  )
  return grid.cells.filter((cell) =>
    keys.has(`${cell.rowIndex}:${cell.cellIndex}`),
  )
}

function mergeBounds(cells: GridCell[]) {
  if (cells.length < 2) return null
  const top = Math.min(...cells.map((cell) => cell.rowIndex))
  const left = Math.min(...cells.map((cell) => cell.columnIndex))
  const bottom = Math.max(
    ...cells.map((cell) => cell.rowIndex + cell.rowSpan - 1),
  )
  const right = Math.max(
    ...cells.map((cell) => cell.columnIndex + cell.colSpan - 1),
  )
  return { top, left, bottom, right }
}

function canMergeSelection(grid: TableGrid, cells: GridCell[]): boolean {
  const bounds = mergeBounds(cells)
  if (!bounds) return false
  const selected = new Set(cells)
  for (let row = bounds.top; row <= bounds.bottom; row += 1) {
    for (let column = bounds.left; column <= bounds.right; column += 1) {
      const ref = grid.rows[row]?.[column]
      if (!ref || !selected.has(ref)) return false
    }
  }
  return true
}

export function getTableContext(
  table: HTMLTableElement,
  target: HTMLTableCellElement,
  selectedElements: HTMLTableCellElement[] = [target],
): TableContext | null {
  const grid = buildGrid(table)
  const targetRef = grid.cells.find((cell) => cell.element === target)
  if (!targetRef) return null

  const selected = grid.cells.filter((cell) =>
    selectedElements.includes(cell.element),
  )
  const selectedCells = (selected.length ? selected : [targetRef]).map(
    ({ rowIndex, cellIndex }) => ({ rowIndex, cellIndex }),
  )

  return {
    rowIndex: targetRef.rowIndex,
    cellIndex: targetRef.cellIndex,
    columnIndex: targetRef.columnIndex,
    rowCount: table.rows.length,
    columnCount: grid.columnCount,
    selectedCells,
    canMerge: canMergeSelection(grid, selected.length ? selected : [targetRef]),
    isMerged: targetRef.rowSpan > 1 || targetRef.colSpan > 1,
    hasMergedCells: grid.cells.some(
      (cell) => cell.rowSpan > 1 || cell.colSpan > 1,
    ),
  }
}

function createCell(
  table: HTMLTableElement,
  row: HTMLTableRowElement,
): HTMLTableCellElement {
  const inHeader = row.parentElement?.tagName === 'THEAD'
  return table.ownerDocument.createElement(inHeader ? 'th' : 'td')
}

function insertRow(
  table: HTMLTableElement,
  context: TableContext,
  below: boolean,
) {
  const targetRow = table.rows[context.rowIndex]
  if (!targetRow) return false
  const grid = buildGrid(table)
  const boundary = context.rowIndex + (below ? 1 : 0)
  const crossing = grid.cells.filter(
    (cell) =>
      cell.rowIndex < boundary &&
      cell.rowIndex + cell.rowSpan > boundary,
  )
  const coveredColumns = new Set<number>()
  crossing.forEach((cell) => {
    cell.element.rowSpan += 1
    for (
      let column = cell.columnIndex;
      column < cell.columnIndex + cell.colSpan;
      column += 1
    ) {
      coveredColumns.add(column)
    }
  })
  const row = table.ownerDocument.createElement('tr')
  for (let index = 0; index < context.columnCount; index += 1) {
    if (!coveredColumns.has(index)) row.appendChild(createCell(table, targetRow))
  }
  if (below) targetRow.after(row)
  else targetRow.before(row)
  return true
}

function insertColumn(
  table: HTMLTableElement,
  context: TableContext,
  right: boolean,
) {
  const grid = buildGrid(table)
  const target = cellAtPosition(grid, context)
  if (!target) return false
  const boundary = right
    ? target.columnIndex + target.colSpan
    : target.columnIndex
  const crossing = grid.cells.filter(
    (cell) =>
      cell.columnIndex < boundary &&
      cell.columnIndex + cell.colSpan > boundary,
  )
  const crossingSet = new Set(crossing)
  crossing.forEach((cell) => {
    cell.element.colSpan += 1
  })
  Array.from(table.rows).forEach((_row, rowIndex) => {
    const covering = grid.rows[rowIndex]?.[boundary]
    if (covering && crossingSet.has(covering)) return
    insertCellAtColumn(
      table,
      rowIndex,
      boundary,
      table.rows[rowIndex].parentElement?.tagName === 'THEAD' ? 'th' : 'td',
    )
  })
  return true
}

function moveColumn(
  table: HTMLTableElement,
  context: TableContext,
  direction: -1 | 1,
) {
  if (context.hasMergedCells) return false
  const from = context.columnIndex
  const to = from + direction
  if (to < 0 || to >= context.columnCount) return false
  Array.from(table.rows).forEach((row) => {
    const source = row.cells[from]
    const target = row.cells[to]
    if (!source || !target) return
    if (direction < 0) target.before(source)
    else target.after(source)
  })
  return true
}

function insertCellAtColumn(
  table: HTMLTableElement,
  rowIndex: number,
  columnIndex: number,
  tagName: 'th' | 'td',
) {
  const row = table.rows[rowIndex]
  if (!row) return
  const grid = buildGrid(table)
  const before = grid.cells.find(
    (cell) =>
      cell.rowIndex === rowIndex && cell.columnIndex > columnIndex,
  )
  const cell = table.ownerDocument.createElement(tagName)
  if (before) row.insertBefore(cell, before.element)
  else row.appendChild(cell)
}

function mergeCells(table: HTMLTableElement, context: TableContext) {
  const grid = buildGrid(table)
  const cells = selectedGridCells(grid, context.selectedCells)
  if (!canMergeSelection(grid, cells)) return false
  const bounds = mergeBounds(cells)
  if (!bounds) return false
  const ordered = [...cells].sort(
    (a, b) => a.rowIndex - b.rowIndex || a.columnIndex - b.columnIndex,
  )
  const anchor = ordered[0]
  const contents = ordered
    .map((cell) => cell.element.innerHTML.trim())
    .filter(Boolean)
  anchor.element.innerHTML = contents.join('<br>')
  anchor.element.rowSpan = bounds.bottom - bounds.top + 1
  anchor.element.colSpan = bounds.right - bounds.left + 1
  ordered.slice(1).forEach((cell) => cell.element.remove())
  return true
}

function unmergeCell(table: HTMLTableElement, context: TableContext) {
  const grid = buildGrid(table)
  const target = cellAtPosition(grid, context)
  if (!target || (target.rowSpan === 1 && target.colSpan === 1)) return false
  const { rowIndex, columnIndex, rowSpan, colSpan } = target
  const tagName = target.element.tagName.toLowerCase() as 'th' | 'td'
  target.element.rowSpan = 1
  target.element.colSpan = 1
  for (let row = rowIndex; row < rowIndex + rowSpan; row += 1) {
    for (
      let column = columnIndex;
      column < columnIndex + colSpan;
      column += 1
    ) {
      if (row === rowIndex && column === columnIndex) continue
      insertCellAtColumn(table, row, column, tagName)
    }
  }
  return true
}

function selectedElements(table: HTMLTableElement, context: TableContext) {
  const grid = buildGrid(table)
  const selected = selectedGridCells(grid, context.selectedCells)
  return (selected.length ? selected : [cellAtPosition(grid, context)])
    .filter((cell): cell is GridCell => Boolean(cell))
    .map((cell) => cell.element)
}

export function applyTableCommand(
  table: HTMLTableElement,
  context: TableContext,
  command: TableCommand,
  value?: string,
): boolean {
  const targetRow = table.rows[context.rowIndex]
  const grid = buildGrid(table)
  const target = cellAtPosition(grid, context)
  if (!target || !targetRow) return false

  switch (command) {
    case 'insertRowAbove':
      return insertRow(table, context, false)
    case 'insertRowBelow':
      return insertRow(table, context, true)
    case 'insertColumnLeft':
      return insertColumn(table, context, false)
    case 'insertColumnRight':
      return insertColumn(table, context, true)
    case 'moveRowUp': {
      if (context.hasMergedCells || context.rowIndex === 0) return false
      table.rows[context.rowIndex - 1].before(targetRow)
      return true
    }
    case 'moveRowDown': {
      if (
        context.hasMergedCells ||
        context.rowIndex >= table.rows.length - 1
      ) {
        return false
      }
      table.rows[context.rowIndex + 1].after(targetRow)
      return true
    }
    case 'moveColumnLeft':
      return moveColumn(table, context, -1)
    case 'moveColumnRight':
      return moveColumn(table, context, 1)
    case 'deleteRow':
      if (table.rows.length <= 1) return false
      grid.cells
        .filter(
          (cell) =>
            cell.rowIndex < context.rowIndex &&
            cell.rowIndex + cell.rowSpan > context.rowIndex,
        )
        .forEach((cell) => {
          cell.element.rowSpan -= 1
        })
      grid.cells
        .filter(
          (cell) =>
            cell.rowIndex === context.rowIndex && cell.rowSpan > 1,
        )
        .sort((a, b) => a.columnIndex - b.columnIndex)
        .forEach((cell) => {
          const nextRow = table.rows[context.rowIndex + 1]
          if (!nextRow) return
          cell.element.rowSpan -= 1
          const before = grid.cells.find(
            (candidate) =>
              candidate.rowIndex === context.rowIndex + 1 &&
              candidate.columnIndex > cell.columnIndex,
          )
          if (before) nextRow.insertBefore(cell.element, before.element)
          else nextRow.appendChild(cell.element)
        })
      targetRow.remove()
      return true
    case 'deleteColumn':
      if (context.columnCount <= 1) return false
      Array.from(
        new Set(
          grid.rows
            .map((row) => row[context.columnIndex])
            .filter((cell): cell is GridCell => Boolean(cell)),
        ),
      ).forEach((cell) => {
        if (cell.colSpan > 1) cell.element.colSpan -= 1
        else cell.element.remove()
      })
      return true
    case 'mergeCells':
      return mergeCells(table, context)
    case 'unmergeCell':
      return unmergeCell(table, context)
    case 'distributeRows': {
      const height = Math.max(
        36,
        ...Array.from(table.rows).map((row) => row.getBoundingClientRect().height),
      )
      Array.from(table.rows).forEach((row) => {
        row.style.height = `${Math.ceil(height)}px`
      })
      return true
    }
    case 'distributeColumns': {
      if (context.columnCount === 0) return false
      table.style.tableLayout = 'fixed'
      const width = `${100 / context.columnCount}%`
      Array.from(table.rows).forEach((row) => {
        Array.from(row.cells).forEach((cell) => {
          cell.style.width = width
        })
      })
      return true
    }
    case 'toggleHeaderRow': {
      const firstRow = table.rows[0]
      if (!firstRow) return false
      const makeHeader = Array.from(firstRow.cells).some(
        (cell) => cell.tagName !== 'TH',
      )
      Array.from(firstRow.cells).forEach((cell) => {
        const replacement = table.ownerDocument.createElement(
          makeHeader ? 'th' : 'td',
        )
        for (const attribute of Array.from(cell.attributes)) {
          replacement.setAttribute(attribute.name, attribute.value)
        }
        replacement.innerHTML = cell.innerHTML
        cell.replaceWith(replacement)
      })
      if (makeHeader) {
        const head =
          table.tHead ??
          table.insertBefore(
            table.ownerDocument.createElement('thead'),
            table.firstChild,
          )
        head.appendChild(firstRow)
      } else {
        const body =
          table.tBodies[0] ??
          table.appendChild(table.ownerDocument.createElement('tbody'))
        body.insertBefore(firstRow, body.firstChild)
        if (table.tHead && table.tHead.rows.length === 0) {
          table.tHead.remove()
        }
      }
      return true
    }
    case 'alignTop':
    case 'alignMiddle':
    case 'alignBottom': {
      const alignment =
        command === 'alignTop'
          ? 'top'
          : command === 'alignMiddle'
            ? 'middle'
            : 'bottom'
      selectedElements(table, context).forEach((cell) => {
        cell.style.verticalAlign = alignment
      })
      return true
    }
    case 'setCellBackground':
      if (!value) return false
      selectedElements(table, context).forEach((cell) => {
        cell.style.backgroundColor = value
      })
      return true
  }
}

/**
 * Applies any table command through one change-tracking boundary. Consumers
 * use the before/after snapshot to register one structural undo entry before
 * persisting the new table HTML.
 */
export function applyTrackedTableCommand(
  table: HTMLTableElement,
  context: TableContext,
  command: TableCommand,
  value: string | undefined,
  onChange: (change: TableCommandChange) => void,
): boolean {
  const beforeHtml = table.innerHTML
  const changed = applyTableCommand(table, context, command, value)
  if (!changed) return false
  onChange({ beforeHtml, afterHtml: table.innerHTML })
  return true
}
