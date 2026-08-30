import assert from 'node:assert/strict'
import test from 'node:test'
import { JSDOM } from 'jsdom'
import { serializeCheckboxChange } from './checkbox-state'

function makeRegion(html: string) {
  const dom = new JSDOM(
    `<div data-editable-region="region-checklist">${html}</div>`,
  )
  const region = dom.window.document.querySelector(
    '[data-editable-region="region-checklist"]',
  ) as HTMLElement
  const checkbox = region.querySelector(
    'input[type="checkbox"]',
  ) as HTMLInputElement
  return { region, checkbox }
}

test('serializes a newly checked imported checkbox', () => {
  const { region, checkbox } = makeRegion(
    '<label><input type="checkbox"> Complete task</label>',
  )

  checkbox.checked = true
  const content = serializeCheckboxChange(region, checkbox)

  assert.match(content ?? '', /<input type="checkbox" checked="">/)
})

test('removes a stale checked attribute when an imported checkbox is cleared', () => {
  const { region, checkbox } = makeRegion(
    '<label><input type="checkbox" checked> Complete task</label>',
  )

  checkbox.checked = false
  const content = serializeCheckboxChange(region, checkbox)

  assert.doesNotMatch(content ?? '', /checked/)
})

test('only serializes a checkbox through its nearest editable region', () => {
  const dom = new JSDOM(`
    <section data-editable-region="region-outer">
      <div data-editable-region="region-inner">
        <input type="checkbox">
      </div>
    </section>
  `)
  const outer = dom.window.document.querySelector(
    '[data-editable-region="region-outer"]',
  ) as HTMLElement
  const checkbox = outer.querySelector(
    'input[type="checkbox"]',
  ) as HTMLInputElement

  checkbox.checked = true

  assert.equal(serializeCheckboxChange(outer, checkbox), null)
  assert.equal(checkbox.hasAttribute('checked'), false)
})

test('ignores changes from non-checkbox controls', () => {
  const dom = new JSDOM(
    '<p data-editable-region="region-text"><input type="text"></p>',
  )
  const region = dom.window.document.querySelector(
    '[data-editable-region="region-text"]',
  ) as HTMLElement
  const input = region.querySelector('input') as HTMLInputElement

  assert.equal(serializeCheckboxChange(region, input), null)
})
