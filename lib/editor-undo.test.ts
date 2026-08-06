import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildRegionSnapshot,
  updateCharacterUndoTracking,
} from './editor-undo'

test('structural snapshots prefer pending text over stale React rows', () => {
  const snapshot = buildRegionSnapshot(
    [
      { region_key: 'region-a', content: 'saved sentence' },
      { region_key: 'region-b', content: 'unchanged' },
    ],
    { 'region-a': 'saved sentence plus newly typed words' },
  )

  assert.deepEqual(snapshot, [
    {
      region_key: 'region-a',
      content: 'saved sentence plus newly typed words',
    },
    { region_key: 'region-b', content: 'unchanged' },
  ])
})

test('explicit pre-mutation content overrides a pending edit', () => {
  const snapshot = buildRegionSnapshot(
    [{ region_key: 'region-a', content: 'saved' }],
    { 'region-a': 'pending' },
    { 'region-a': 'exact table content before command' },
  )

  assert.equal(snapshot[0]?.content, 'exact table content before command')
})

test('native undo hands control back after restoring the structural baseline', () => {
  const baselines = new Map<string, string>()
  const active = new Set<string>()

  assert.equal(
    updateCharacterUndoTracking(
      baselines,
      active,
      { regionKey: 'region-a', content: 'hello!', inputType: 'insertText' },
      'hello',
    ),
    true,
  )
  assert.equal(
    updateCharacterUndoTracking(
      baselines,
      active,
      { regionKey: 'region-a', content: 'hello', inputType: 'historyUndo' },
      'hello!',
    ),
    false,
  )
  assert.equal(
    updateCharacterUndoTracking(
      baselines,
      active,
      { regionKey: 'region-a', content: 'hello!', inputType: 'historyRedo' },
      'hello',
    ),
    true,
  )
})

test('browser placeholder markup counts as an empty native-undo baseline', () => {
  const baselines = new Map<string, string>()
  const active = new Set<string>()

  updateCharacterUndoTracking(
    baselines,
    active,
    { regionKey: 'region-a', content: 'typed', inputType: 'insertText' },
    '',
  )
  assert.equal(
    updateCharacterUndoTracking(
      baselines,
      active,
      {
        regionKey: 'region-a',
        content: '<div><br></div>',
        inputType: 'historyUndo',
      },
      'typed',
    ),
    false,
  )
})

test('native undo remains active until every edited region reaches baseline', () => {
  const baselines = new Map<string, string>()
  const active = new Set<string>()

  updateCharacterUndoTracking(
    baselines,
    active,
    { regionKey: 'region-a', content: 'A1', inputType: 'insertText' },
    'A',
  )
  updateCharacterUndoTracking(
    baselines,
    active,
    { regionKey: 'region-b', content: 'B1', inputType: 'insertText' },
    'B',
  )
  assert.equal(
    updateCharacterUndoTracking(
      baselines,
      active,
      { regionKey: 'region-a', content: 'A', inputType: 'historyUndo' },
      'A1',
    ),
    true,
  )
  assert.equal(
    updateCharacterUndoTracking(
      baselines,
      active,
      { regionKey: 'region-b', content: 'B', inputType: 'historyUndo' },
      'B1',
    ),
    false,
  )
})
