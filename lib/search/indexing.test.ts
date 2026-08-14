import test from 'node:test'
import assert from 'node:assert/strict'
import { retryDelaySeconds } from './indexing'

test('index retry backoff grows and is capped at one hour', () => {
  assert.equal(retryDelaySeconds(1), 30)
  assert.equal(retryDelaySeconds(2), 60)
  assert.equal(retryDelaySeconds(5), 480)
  assert.equal(retryDelaySeconds(20), 3600)
})
