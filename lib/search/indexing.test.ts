import test from 'node:test'
import assert from 'node:assert/strict'
import {
  chunkText,
  repairUnpairedSurrogates,
  retryDelaySeconds,
} from './indexing'

test('index retry backoff grows and is capped at one hour', () => {
  assert.equal(retryDelaySeconds(1), 30)
  assert.equal(retryDelaySeconds(2), 60)
  assert.equal(retryDelaySeconds(5), 480)
  assert.equal(retryDelaySeconds(20), 3600)
})

test('knowledge chunks normalize text and overlap at stable word boundaries', () => {
  const chunks = chunkText(
    'alpha   beta gamma delta epsilon zeta eta theta iota kappa lambda',
    { maxChars: 24, overlap: 6 },
  )

  assert.ok(chunks.length > 1)
  assert.ok(chunks.every((chunk) => chunk.length <= 24))
  assert.equal(chunks[0], 'alpha beta gamma delta')
  assert.match(chunks[1], /^delta epsilon/)
  assert.equal(chunks.join(' ').includes('  '), false)
})

test('knowledge chunks reject options that could stall the indexer', () => {
  assert.throws(() => chunkText('content', { maxChars: 10, overlap: 10 }))
  assert.throws(() => chunkText('content', { maxChars: 1 }))
})

test('knowledge indexing repairs malformed surrogate halves but preserves emoji', () => {
  const validEmoji = '\ud83d\ude80'
  assert.equal(
    repairUnpairedSurrogates(`before\udc00middle\ud800after ${validEmoji}`),
    `before\ufffdmiddle\ufffdafter ${validEmoji}`,
  )
})

test('knowledge chunks never split a valid emoji surrogate pair', () => {
  const chunks = chunkText('a\ud83d\ude80b', { maxChars: 2, overlap: 0 })
  assert.deepEqual(chunks, ['a', '\ud83d\ude80', 'b'])
  assert.equal(
    chunks.every((chunk) => !/[\ud800-\udfff]/u.test(chunk.replace(/\ud83d\ude80/u, ''))),
    true,
  )
})
