import { strict as assert } from 'node:assert'
import { test } from 'node:test'

import {
  PROMPT_HISTORY_LIMIT,
  emptyPromptHistory,
  navigateNext,
  navigatePrev,
  recordPrompt,
  resetNavigation,
} from './prompt-history'

function historyOf(...prompts: string[]) {
  return prompts.reduce(recordPrompt, emptyPromptHistory)
}

test('up walks back through prompts, newest first', () => {
  let state = historyOf('first', 'second', 'third')

  const one = navigatePrev(state, '')
  assert.equal(one?.value, 'third')
  state = one!.state

  const two = navigatePrev(state, 'third')
  assert.equal(two?.value, 'second')
  state = two!.state

  const three = navigatePrev(state, 'second')
  assert.equal(three?.value, 'first')
})

test('up past the oldest prompt is refused so the key falls through', () => {
  const state = historyOf('only')
  const first = navigatePrev(state, '')
  assert.equal(first?.value, 'only')
  assert.equal(navigatePrev(first!.state, 'only'), null)
})

test('down restores the draft that was in the box before recall started', () => {
  const state = historyOf('sent one', 'sent two')

  const up = navigatePrev(state, 'half-typed thought')
  assert.equal(up?.value, 'sent two')

  const back = navigateNext(up!.state)
  assert.equal(back?.value, 'half-typed thought')
  assert.equal(back?.state.index, 0)
})

test('down on the live draft is refused', () => {
  assert.equal(navigateNext(historyOf('a')), null)
})

test('typing abandons recall so the next up starts from the newest prompt', () => {
  const state = historyOf('alpha', 'beta')

  const up = navigatePrev(state, '')
  assert.equal(up?.value, 'beta')

  const typed = resetNavigation(up!.state)
  assert.equal(navigatePrev(typed, 'new text')?.value, 'beta')
})

test('sending resets recall to the live draft', () => {
  const state = historyOf('alpha', 'beta')
  const up = navigatePrev(state, 'draft')!.state
  const sent = recordPrompt(up, 'gamma')

  assert.equal(sent.index, 0)
  assert.equal(sent.draft, '')
  assert.equal(navigatePrev(sent, '')?.value, 'gamma')
})

test('blank prompts are not recorded but still reset recall', () => {
  const state = historyOf('alpha')
  const up = navigatePrev(state, 'draft')!.state

  const sent = recordPrompt(up, '   ')
  assert.deepEqual(sent.entries, ['alpha'])
  assert.equal(sent.index, 0)
})

test('prompts are trimmed and consecutive repeats collapse', () => {
  const state = historyOf('  same  ', 'same')
  assert.deepEqual(state.entries, ['same'])

  const alternating = historyOf('a', 'b', 'a')
  assert.deepEqual(alternating.entries, ['a', 'b', 'a'])
})

test('history is capped, dropping the oldest prompts', () => {
  const overflowing = Array.from(
    { length: PROMPT_HISTORY_LIMIT + 5 },
    (_, i) => `prompt ${i}`,
  ).reduce(recordPrompt, emptyPromptHistory)

  assert.equal(overflowing.entries.length, PROMPT_HISTORY_LIMIT)
  assert.equal(overflowing.entries[0], 'prompt 5')
  assert.equal(
    overflowing.entries[PROMPT_HISTORY_LIMIT - 1],
    `prompt ${PROMPT_HISTORY_LIMIT + 4}`,
  )
})
