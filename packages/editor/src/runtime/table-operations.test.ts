import assert from 'node:assert/strict'
import test from 'node:test'
import { JSDOM } from 'jsdom'
import {
  applyTableCommand,
  applyTrackedTableCommand,
  getTableContext,
  type TableCellPosition,
  type TableCommandChange,
} from './table-operations'

function makeTable() {
  const dom = new JSDOM(`
    <table>
      <thead><tr><th>A</th><th>B</th><th>C</th></tr></thead>
      <tbody>
        <tr><td>1</td><td>2</td><td>3</td></tr>
        <tr><td>4</td><td>5</td><td>6</td></tr>
      </tbody>
    </table>
  `)
  return dom.window.document.querySelector('table') as HTMLTableElement
}

function contextFor(
  table: HTMLTableElement,
  rowIndex: number,
  cellIndex: number,
  selected: TableCellPosition[] = [{ rowIndex, cellIndex }],
) {
  const target = table.rows[rowIndex].cells[cellIndex]
  const selectedElements = selected.map(
    (position) => table.rows[position.rowIndex].cells[position.cellIndex],
  )
  const context = getTableContext(table, target, selectedElements)
  assert.ok(context)
  return context
}

test('inserts and deletes rows and columns around the active cell', () => {
  const table = makeTable()
  assert.equal(
    applyTableCommand(table, contextFor(table, 1, 1), 'insertRowBelow'),
    true,
  )
  assert.equal(table.rows.length, 4)
  assert.equal(table.rows[2].cells.length, 3)

  assert.equal(
    applyTableCommand(table, contextFor(table, 1, 1), 'insertColumnRight'),
    true,
  )
  assert.equal(table.rows[0].cells.length, 4)
  assert.equal(table.rows[1].cells.length, 4)

  assert.equal(
    applyTableCommand(table, contextFor(table, 1, 2), 'deleteColumn'),
    true,
  )
  assert.equal(table.rows[0].cells.length, 3)
  assert.equal(
    applyTableCommand(table, contextFor(table, 2, 0), 'deleteRow'),
    true,
  )
  assert.equal(table.rows.length, 3)
})

test('moves rows and columns without losing their content', () => {
  const table = makeTable()
  assert.equal(
    applyTableCommand(table, contextFor(table, 2, 0), 'moveRowUp'),
    true,
  )
  assert.equal(table.rows[1].cells[0].textContent, '4')

  assert.equal(
    applyTableCommand(table, contextFor(table, 1, 2), 'moveColumnLeft'),
    true,
  )
  assert.deepEqual(
    Array.from(table.rows[1].cells).map((cell) => cell.textContent),
    ['4', '6', '5'],
  )
})

test('merges a rectangular selection and can unmerge it again', () => {
  const table = makeTable()
  const selected = [
    { rowIndex: 1, cellIndex: 0 },
    { rowIndex: 1, cellIndex: 1 },
    { rowIndex: 2, cellIndex: 0 },
    { rowIndex: 2, cellIndex: 1 },
  ]
  const mergeContext = contextFor(table, 1, 0, selected)
  assert.equal(mergeContext.canMerge, true)
  assert.equal(applyTableCommand(table, mergeContext, 'mergeCells'), true)
  assert.equal(table.rows[1].cells[0].rowSpan, 2)
  assert.equal(table.rows[1].cells[0].colSpan, 2)
  assert.equal(table.rows[1].cells[0].textContent, '1245')

  const unmergeContext = contextFor(table, 1, 0)
  assert.equal(unmergeContext.isMerged, true)
  assert.equal(
    applyTableCommand(table, unmergeContext, 'unmergeCell'),
    true,
  )
  assert.equal(table.rows[1].cells.length, 3)
  assert.equal(table.rows[2].cells.length, 3)
})

test('row and column insertion remain available after cells are merged', () => {
  const table = makeTable()
  const mergeContext = contextFor(table, 1, 0, [
    { rowIndex: 1, cellIndex: 0 },
    { rowIndex: 1, cellIndex: 1 },
  ])
  assert.equal(applyTableCommand(table, mergeContext, 'mergeCells'), true)

  const mergedContext = contextFor(table, 1, 0)
  assert.equal(
    applyTableCommand(table, mergedContext, 'insertRowBelow'),
    true,
  )
  assert.equal(table.rows.length, 4)
  assert.equal(
    applyTableCommand(
      table,
      contextFor(table, 1, 0),
      'insertColumnRight',
    ),
    true,
  )
  assert.equal(getTableContext(table, table.rows[0].cells[0])?.columnCount, 4)
})

test('toggles a real header section and applies cell formatting', () => {
  const table = makeTable()
  assert.equal(
    applyTableCommand(table, contextFor(table, 0, 0), 'toggleHeaderRow'),
    true,
  )
  assert.equal(table.tHead, null)
  assert.equal(table.rows[0].cells[0].tagName, 'TD')

  const selected = [
    { rowIndex: 0, cellIndex: 0 },
    { rowIndex: 0, cellIndex: 1 },
  ]
  assert.equal(
    applyTableCommand(
      table,
      contextFor(table, 0, 0, selected),
      'setCellBackground',
      '#ffeeaa',
    ),
    true,
  )
  assert.equal(table.rows[0].cells[0].style.backgroundColor, 'rgb(255, 238, 170)')
  assert.equal(table.rows[0].cells[1].style.backgroundColor, 'rgb(255, 238, 170)')
})

test('tracks a table command as one reversible before/after change', () => {
  const table = makeTable()
  const changes: TableCommandChange[] = []

  assert.equal(
    applyTrackedTableCommand(
      table,
      contextFor(table, 2, 0),
      'moveRowUp',
      undefined,
      (change) => changes.push(change),
    ),
    true,
  )
  assert.equal(changes.length, 1)
  assert.match(changes[0].beforeHtml, /<td>1<\/td>/)
  assert.equal(changes[0].afterHtml, table.innerHTML)
  assert.notEqual(changes[0].beforeHtml, changes[0].afterHtml)

  table.innerHTML = changes[0].beforeHtml
  assert.equal(table.rows[1].cells[0].textContent, '1')
  assert.equal(table.rows[2].cells[0].textContent, '4')
})

test('does not create undo history for a rejected table command', () => {
  const table = makeTable()
  let tracked = false

  assert.equal(
    applyTrackedTableCommand(
      table,
      contextFor(table, 0, 0),
      'moveRowUp',
      undefined,
      () => {
        tracked = true
      },
    ),
    false,
  )
  assert.equal(tracked, false)
})
