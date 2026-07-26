import { test } from 'node:test'
import assert from 'node:assert/strict'
import { describeDocumentBlocks } from './block-api-shape'

test('describeDocumentBlocks returns ordered, typed, atomic blocks', () => {
  const shell = [
    '<main>',
    '<h2 data-editable-region="region-heading1">{{region-heading1}}</h2>',
    '<div data-editable-region="region-html111" data-html-block="true">{{region-html111}}</div>',
    '<figure data-editable-region="region-image11">{{region-image11}}</figure>',
    '<ul><li data-editable-region="region-list111">{{region-list111}}</li></ul>',
    '</main>',
  ].join('')
  const blocks = describeDocumentBlocks(shell, {
    'region-heading1': 'Overview',
    'region-html111': '<svg viewBox="0 0 20 20"><circle r="5"/></svg>',
    'region-image11': '<img src="https://example.com/a.png" alt="" />',
    'region-list111': 'First',
  })

  assert.deepEqual(
    blocks.map(({ position, region_key, type, atomic }) => ({
      position,
      region_key,
      type,
      atomic,
    })),
    [
      {
        position: 0,
        region_key: 'region-heading1',
        type: 'h2',
        atomic: false,
      },
      {
        position: 1,
        region_key: 'region-html111',
        type: 'html',
        atomic: true,
      },
      {
        position: 2,
        region_key: 'region-image11',
        type: 'image',
        atomic: true,
      },
      {
        position: 3,
        region_key: 'region-list111',
        type: 'bullet',
        atomic: false,
      },
    ],
  )
})

test('describeDocumentBlocks ignores nested editor markers', () => {
  const blocks = describeDocumentBlocks(
    '<div data-editable-region="region-outer111">' +
      '<span data-editable-region="region-inner111"></span>' +
      '{{region-outer111}}</div>',
    {
      'region-outer111': 'Outer',
      'region-inner111': 'Inner',
    },
  )
  assert.deepEqual(blocks.map((block) => block.region_key), ['region-outer111'])
})
