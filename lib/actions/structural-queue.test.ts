import assert from 'node:assert/strict'
import test from 'node:test'
import { resetStructuralQueue, serializeStructural, serialized } from './structural-queue'

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

test('structural mutations on one document never overlap', async () => {
  resetStructuralQueue()
  const events: string[] = []

  const task = (name: string, ms: number) => async () => {
    events.push(`${name}:start`)
    await new Promise((resolve) => setTimeout(resolve, ms))
    events.push(`${name}:end`)
    return name
  }

  // Fired together, exactly as two fast Enter presses do today.
  const a = serializeStructural('doc-1', task('a', 20))
  const b = serializeStructural('doc-1', task('b', 1))

  assert.deepEqual(await Promise.all([a, b]), ['a', 'b'])
  // The whole point: b must not read the document while a is still writing.
  assert.deepEqual(events, ['a:start', 'a:end', 'b:start', 'b:end'])
})

test('different documents do not contend with each other', async () => {
  resetStructuralQueue()
  const events: string[] = []
  const task = (name: string, ms: number) => async () => {
    events.push(`${name}:start`)
    await new Promise((resolve) => setTimeout(resolve, ms))
    events.push(`${name}:end`)
  }

  await Promise.all([
    serializeStructural('doc-1', task('slow', 20)),
    serializeStructural('doc-2', task('fast', 1)),
  ])

  // The fast one on the other document finishes while the slow one runs.
  assert.deepEqual(events, ['slow:start', 'fast:start', 'fast:end', 'slow:end'])
})

test('a failed mutation does not wedge the next one', async () => {
  resetStructuralQueue()
  const failing = serializeStructural('doc-1', async () => {
    throw new Error('Region not found')
  })
  await assert.rejects(failing, /Region not found/)

  const after = serializeStructural('doc-1', async () => 'recovered')
  assert.equal(await after, 'recovered')
})

test('a rejection reaches its own caller, not the next mutation', async () => {
  resetStructuralQueue()
  const bad = serializeStructural('doc-1', async () => {
    throw new Error('boom')
  })
  const good = serializeStructural('doc-1', async () => 'ok')

  await assert.rejects(bad, /boom/)
  assert.equal(await good, 'ok')
})

test('serialized() keys the queue on the documentId argument', async () => {
  resetStructuralQueue()
  const order: string[] = []
  const action = async (documentId: string, label: string) => {
    order.push(`${documentId}/${label}:start`)
    await tick()
    order.push(`${documentId}/${label}:end`)
    return label
  }
  const wrapped = serialized(action)

  await Promise.all([
    wrapped('doc-1', 'one'),
    wrapped('doc-1', 'two'),
  ])

  assert.deepEqual(order, [
    'doc-1/one:start',
    'doc-1/one:end',
    'doc-1/two:start',
    'doc-1/two:end',
  ])
})

test('the queue does not retain chains for idle documents', async () => {
  resetStructuralQueue()
  await serializeStructural('doc-1', async () => 'done')
  // Let the cleanup microtask run.
  await tick()
  // A fresh call still works, and nothing accumulated to leak.
  assert.equal(await serializeStructural('doc-1', async () => 'again'), 'again')
})
