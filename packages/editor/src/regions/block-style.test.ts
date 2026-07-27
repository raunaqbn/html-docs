import assert from 'node:assert/strict'
import test from 'node:test'
import {
  RegionBlockStyleError,
  applyRegionBlockStyle,
} from './block-style'

test('persists the complete safe block formatting vocabulary on the shell', () => {
  const result = applyRegionBlockStyle(
    '<p data-editable-region="region-a" style="font-weight: 600">{{region-a}}</p>',
    {
      type: 'set_block_style',
      regionKey: 'region-a',
      style: {
        textAlign: 'center',
        indentPx: 80,
        lineHeight: '1.5',
        color: '#1D4ED8',
        backgroundColor: '#FEF3C7',
      },
    },
  )
  assert.match(result, /font-weight: 600/)
  assert.match(result, /text-align: center/)
  assert.match(result, /margin-left: 80px/)
  assert.match(result, /line-height: 1.5/)
  assert.match(result, /color: #1d4ed8/)
  assert.match(result, /background-color: #fef3c7/)
  assert.match(result, /\{\{region-a\}\}/)
})

test('removes block formatting without touching another region', () => {
  const result = applyRegionBlockStyle(
    [
      '<p data-editable-region="region-a" style="text-align: center; margin-left: 40px">{{region-a}}</p>',
      '<p data-editable-region="region-b" style="text-align: right">{{region-b}}</p>',
    ].join(''),
    {
      type: 'set_block_style',
      regionKey: 'region-a',
      style: { textAlign: null, indentPx: 0 },
    },
  )
  assert.doesNotMatch(result, /region-a" style=/)
  assert.match(result, /region-b" style="text-align: right"/)
})

test('rejects unsafe or out-of-bounds block formatting', () => {
  const shell = '<p data-editable-region="region-a">{{region-a}}</p>'
  assert.throws(
    () =>
      applyRegionBlockStyle(shell, {
        type: 'set_block_style',
        regionKey: 'region-a',
        style: { indentPx: 401 },
      }),
    RegionBlockStyleError,
  )
  assert.throws(
    () =>
      applyRegionBlockStyle(shell, {
        type: 'set_block_style',
        regionKey: 'region-a',
        style: { color: 'url(javascript:alert(1))' },
      }),
    RegionBlockStyleError,
  )
})
