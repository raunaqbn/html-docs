import assert from 'node:assert/strict'
import test from 'node:test'
import { chatSessionTitle, matchingChatPreview } from './session-display'

test('chatSessionTitle removes repetitive creation boilerplate', () => {
  assert.equal(
    chatSessionTitle('Can you create a detailed document on how to put on muscle and come up with a 3 day split?'),
    'How to put on muscle and come up with a 3 day split',
  )
  assert.equal(
    chatSessionTitle('make a doc that captures feedback from the interview'),
    'Captures feedback from the interview',
  )
  assert.equal(chatSessionTitle('Can you access all the docs in my library?'), 'Access all the docs in my library')
})

test('chatSessionTitle keeps ambiguous prompts intact and bounds long titles', () => {
  assert.equal(chatSessionTitle('Can you create a doc with this'), 'Create a doc with this')
  assert.ok(chatSessionTitle(`Create a report about ${'very long material '.repeat(10)}`).length <= 73)
})

test('matchingChatPreview exposes the matching message context', () => {
  const preview = matchingChatPreview(
    `Opening context ${'before '.repeat(12)}Hawaii itinerary with two days in Kauai and a return flight ${'after '.repeat(20)}`,
    'Hawaii itinerary',
  )
  assert.match(preview, /Hawaii itinerary/)
  assert.match(preview, /return flight/)
  assert.ok(preview.endsWith('…'))
  assert.equal(matchingChatPreview('No match here', 'Hawaii'), '')
})
