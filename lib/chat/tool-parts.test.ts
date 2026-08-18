import assert from 'node:assert/strict'
import test from 'node:test'
import type { UIMessage } from 'ai'
import { backfillToolParts } from './tool-parts'

function assistant(parts: unknown[]): UIMessage {
  return { id: 'm1', role: 'assistant', parts } as unknown as UIMessage
}

function partsOf(message: UIMessage) {
  return message.parts as unknown as Array<Record<string, unknown>>
}

test('a client tool call with no result gets a placeholder one', () => {
  // proposeEdits never returns a result — the human accepts the card instead —
  // but convertToModelMessages refuses a tool call that has none.
  const [result] = backfillToolParts([
    assistant([
      { type: 'text', text: 'Here is a tighter intro.' },
      {
        type: 'tool-proposeEdits',
        toolCallId: 'c1',
        state: 'input-available',
        input: { edits: [{ regionKey: 'r1', newHtml: 'Hi' }] },
      },
    ]),
  ])

  const parts = partsOf(result)
  assert.equal(parts.length, 2)
  assert.equal(parts[1].state, 'output-available')
  assert.deepEqual(parts[1].output, { delivered: true })
  // The arguments must survive — they are what becomes `arguments`.
  assert.ok(parts[1].input)
})

test('a tool call interrupted mid-stream is dropped, not backfilled', () => {
  // The host stopped the turn while arguments were still streaming. Backfilling
  // a result here yields a function_call with no arguments, and the provider
  // rejects the entire request: "Missing required parameter: input[N].arguments".
  const [result] = backfillToolParts([
    assistant([
      { type: 'text', text: 'Let me look at that.' },
      { type: 'tool-pointToRegion', toolCallId: 'c1', state: 'input-streaming' },
    ]),
  ])

  const parts = partsOf(result)
  assert.equal(parts.length, 1, 'the incomplete call must not be replayed')
  assert.equal(parts[0].type, 'text')
})

test('a tool part with no input at all is dropped whatever its state claims', () => {
  const [result] = backfillToolParts([
    assistant([
      { type: 'tool-proposeEdits', toolCallId: 'c1', state: 'input-available' },
      { type: 'text', text: 'ok' },
    ]),
  ])

  const parts = partsOf(result)
  assert.equal(parts.length, 1)
  assert.equal(parts[0].type, 'text')
})

test('completed calls and non-assistant messages are left alone', () => {
  const done = {
    type: 'tool-searchLibrary',
    toolCallId: 'c1',
    state: 'output-available',
    input: { query: 'slicing' },
    output: { results: [] },
  }
  const user = { id: 'u1', role: 'user', parts: [{ type: 'text', text: 'hi' }] } as unknown as UIMessage

  const [assistantResult, userResult] = backfillToolParts([assistant([done]), user])
  assert.deepEqual(partsOf(assistantResult)[0], done)
  assert.equal(userResult, user, 'untouched messages keep their identity')
})

test('message count is preserved even when every part is dropped', () => {
  // Callers index into the result by position against the original array.
  const input = [
    assistant([{ type: 'tool-pointToRegion', state: 'input-streaming' }]),
    assistant([{ type: 'text', text: 'second' }]),
  ]
  const result = backfillToolParts(input)
  assert.equal(result.length, 2)
  assert.equal(partsOf(result[0]).length, 0)
  assert.equal(partsOf(result[1]).length, 1)
})
