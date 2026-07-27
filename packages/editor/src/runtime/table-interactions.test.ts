import assert from 'node:assert/strict'
import test from 'node:test'
import { JSDOM } from 'jsdom'
import {
  getRectangularTableCells,
  setTableColumnWidth,
  setTableRowHeight,
} from './table-interactions'

function makeTable() {
  const dom = new JSDOM(`
    <table>
      <tbody>
        <tr><td>A</td><td>B</td><td>C</td></tr>
        <tr><td>D</td><td>E</td><td>F</td></tr>
        <tr><td>G</td><td>H</td><td>I</td></tr>
      </tbody>
    </table>
  `)
  return dom.window.document.querySelector('table') as HTMLTableElement
}

test('selects an empty rectangular cell range without relying on text', () => {
  const table = makeTable()
  const cells = getRectangularTableCells(
    table,
    table.rows[0].cells[1],
    table.rows[2].cells[2],
  )

  assert.deepEqual(
    cells.map((cell) => cell.textContent),
    ['B', 'C', 'E', 'F', 'H', 'I'],
  )
})

test('persists an independently resizable logical column', () => {
  const table = makeTable()
  assert.equal(setTableColumnWidth(table, 1, 176), true)

  const columns = table.querySelectorAll(':scope > colgroup > col')
  assert.equal(columns.length, 3)
  assert.equal((columns[1] as HTMLElement).style.width, '176px')
  assert.equal(table.style.tableLayout, 'fixed')
})

test('persists row height with a usable minimum', () => {
  const table = makeTable()
  assert.equal(setTableRowHeight(table, 1, 8), true)
  assert.equal(table.rows[1].style.height, '28px')

  assert.equal(setTableRowHeight(table, 1, 64), true)
  assert.equal(table.rows[1].style.height, '64px')
})
