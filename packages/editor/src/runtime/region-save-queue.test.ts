import assert from 'node:assert/strict'
import test from 'node:test'
import {
  RegionSaveQueue,
  loadRegionDrafts,
  removeRegionDraft,
  storeRegionDraft,
} from './region-save-queue'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

test('serializes writes and converges on the newest value', async () => {
  const first = deferred<void>()
  const writes: string[] = []
  const queue = new RegionSaveQueue({
    initialContent: { 'region-one': '' },
    debounceMs: 0,
    save: async (_key, content) => {
      writes.push(content)
      if (writes.length === 1) await first.promise
    },
  })

  const firstAttempt = queue.saveNow('region-one', 'older')
  queue.enqueue('region-one', 'newest')
  assert.deepEqual(writes, ['older'])

  first.resolve()
  await firstAttempt
  await queue.flushAll()
  assert.deepEqual(writes, ['older', 'newest'])
  assert.equal(queue.getStatus().state, 'saved')
  queue.dispose()
})

test('keeps a failed write pending and retries it', async () => {
  let attempts = 0
  const queue = new RegionSaveQueue({
    initialContent: { 'region-one': 'before' },
    debounceMs: 0,
    retryBaseMs: 5,
    retryMaxMs: 5,
    save: async () => {
      attempts += 1
      if (attempts === 1) throw new Error('network down')
    },
  })

  await queue.saveNow('region-one', 'after')
  assert.equal(queue.getStatus().state, 'error')
  await new Promise((resolve) => setTimeout(resolve, 15))
  assert.equal(attempts, 2)
  assert.equal(queue.getStatus().state, 'saved')
  queue.dispose()
})

test('flush drains content queued while an older request is in flight', async () => {
  const first = deferred<void>()
  const writes: string[] = []
  const queue = new RegionSaveQueue({
    initialContent: { 'region-one': '' },
    save: async (_key, content) => {
      writes.push(content)
      if (writes.length === 1) await first.promise
    },
  })
  void queue.saveNow('region-one', 'one')
  queue.enqueue('region-one', 'two')
  const flushed = queue.flushAll()
  first.resolve()
  await flushed
  assert.deepEqual(writes, ['one', 'two'])
  assert.equal(queue.getStatus().state, 'saved')
})

test('flush keeps a failed save pending for an explicit Done barrier', async () => {
  const queue = new RegionSaveQueue({
    initialContent: { 'region-one': '' },
    retryBaseMs: 60_000,
    retryMaxMs: 60_000,
    save: async () => {
      throw new Error('row is not available')
    },
  })

  queue.enqueue('region-one', 'typed before Done')
  await queue.flushAll()

  assert.equal(queue.getStatus().state, 'error')
  assert.equal(queue.getStatus().pendingCount, 1)
  queue.dispose()
})

test('discard cancels a failed value before an atomic structural write', async () => {
  let attempts = 0
  const queue = new RegionSaveQueue({
    initialContent: { 'region-one': '' },
    retryBaseMs: 5,
    retryMaxMs: 5,
    save: async () => {
      attempts += 1
      throw new Error('offline')
    },
  })
  await queue.saveNow('region-one', 'marker')
  queue.discard(['region-one'])
  await new Promise((resolve) => setTimeout(resolve, 15))
  assert.equal(attempts, 1)
  assert.equal(queue.getStatus().state, 'saved')
})

test('passes the acknowledged revision to the next serialized write', async () => {
  const expected: Array<number | undefined> = []
  let revision = 3
  const queue = new RegionSaveQueue({
    initialContent: { 'region-one': 'before' },
    initialRevisions: { 'region-one': revision },
    debounceMs: 0,
    save: async (_key, _content, expectedRevision) => {
      expected.push(expectedRevision)
      revision += 1
      return { revision }
    },
  })

  await queue.saveNow('region-one', 'one')
  await queue.saveNow('region-one', 'two')
  assert.deepEqual(expected, [3, 4])
  queue.dispose()
})

test('draft storage expires invalid records and removes acknowledgements', () => {
  const values = new Map<string, string>()
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value)
    },
    removeItem: (key: string) => {
      values.delete(key)
    },
  } as Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

  storeRegionDraft(storage, 'doc-one', 'region-one', {
    content: 'draft',
    baseContent: 'before',
    updatedAt: 10_000,
  })
  assert.equal(
    loadRegionDrafts(storage, 'doc-one', 10_001)['region-one'].content,
    'draft',
  )

  removeRegionDraft(storage, 'doc-one', 'region-one')
  assert.deepEqual(loadRegionDrafts(storage, 'doc-one', 10_001), {})

  storeRegionDraft(storage, 'doc-one', 'region-old', {
    content: 'expired',
    baseContent: '',
    updatedAt: 1,
  })
  const eightDays = 8 * 24 * 60 * 60 * 1_000
  assert.deepEqual(loadRegionDrafts(storage, 'doc-one', eightDays), {})
})
