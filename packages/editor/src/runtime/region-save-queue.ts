export type RegionSaveState = 'saved' | 'saving' | 'error' | 'offline'

export interface RegionSaveStatus {
  state: RegionSaveState
  pendingCount: number
  savingRegionKeys: string[]
  failedRegionKeys: string[]
  message?: string
}

export interface RegionSaveResult {
  revision?: number
}

export interface RegionSaveQueueOptions {
  save: (
    regionKey: string,
    content: string,
    expectedRevision?: number,
  ) => Promise<RegionSaveResult | void>
  initialContent?: Record<string, string>
  initialRevisions?: Record<string, number>
  debounceMs?: number
  retryBaseMs?: number
  retryMaxMs?: number
  isOnline?: () => boolean
  onSaved?: (
    regionKey: string,
    content: string,
    result: RegionSaveResult | void,
  ) => void
  onStatusChange?: (status: RegionSaveStatus) => void
}

interface QueueEntry {
  regionKey: string
  latestContent: string
  savedContent: string
  revision?: number
  timer?: ReturnType<typeof setTimeout>
  retryTimer?: ReturnType<typeof setTimeout>
  running?: Promise<void>
  retryCount: number
  error?: Error
}

/**
 * Serializes region writes and always converges on the newest local value.
 *
 * The old viewer fired independent async saves. A slow older request could
 * finish after a newer request and silently put stale text back in the row.
 * This queue permits only one in-flight write per region, retries failures
 * with bounded exponential backoff, and immediately follows an acknowledged
 * write with the newest pending value when the user typed during the request.
 */
export class RegionSaveQueue {
  private readonly entries = new Map<string, QueueEntry>()
  private readonly save: RegionSaveQueueOptions['save']
  private readonly debounceMs: number
  private readonly retryBaseMs: number
  private readonly retryMaxMs: number
  private readonly isOnline: () => boolean
  private readonly onSaved?: RegionSaveQueueOptions['onSaved']
  private readonly onStatusChange?: RegionSaveQueueOptions['onStatusChange']
  private disposed = false
  private lastStatusSignature = ''

  constructor(options: RegionSaveQueueOptions) {
    this.save = options.save
    this.debounceMs = options.debounceMs ?? 500
    this.retryBaseMs = options.retryBaseMs ?? 1_000
    this.retryMaxMs = options.retryMaxMs ?? 30_000
    this.isOnline = options.isOnline ?? (() => true)
    this.onSaved = options.onSaved
    this.onStatusChange = options.onStatusChange

    for (const [regionKey, content] of Object.entries(
      options.initialContent ?? {},
    )) {
      this.entries.set(regionKey, {
        regionKey,
        latestContent: content,
        savedContent: content,
        revision: options.initialRevisions?.[regionKey],
        retryCount: 0,
      })
    }
    this.emitStatus()
  }

  enqueue(regionKey: string, content: string): void {
    if (this.disposed) return
    const entry = this.entry(regionKey, content)
    entry.latestContent = content
    entry.error = undefined
    entry.retryCount = 0
    this.clearRetry(entry)
    this.clearDebounce(entry)

    if (entry.latestContent === entry.savedContent && !entry.running) {
      this.emitStatus()
      return
    }

    entry.timer = setTimeout(() => {
      entry.timer = undefined
      void this.run(entry)
    }, this.debounceMs)
    this.emitStatus()
  }

  /**
   * Queue a value and attempt it immediately. Resolves after the current
   * attempt (and any newer value queued while it was in flight) settles.
   * A failed attempt remains queued for automatic retry.
   */
  saveNow(regionKey: string, content: string): Promise<void> {
    if (this.disposed) return Promise.resolve()
    const entry = this.entry(regionKey, content)
    entry.latestContent = content
    entry.error = undefined
    entry.retryCount = 0
    this.clearDebounce(entry)
    this.clearRetry(entry)
    return this.run(entry)
  }

  /**
   * Reconcile a server/Realtime snapshot. Never overwrites a local pending
   * value; it only advances the acknowledged baseline for clean regions.
   */
  reconcilePersisted(
    regionKey: string,
    content: string,
    revision?: number,
  ): void {
    const existing = this.entries.get(regionKey)
    if (!existing) {
      this.entries.set(regionKey, {
        regionKey,
        latestContent: content,
        savedContent: content,
        revision,
        retryCount: 0,
      })
      this.emitStatus()
      return
    }

    if (!this.isPending(existing)) {
      existing.latestContent = content
      existing.savedContent = content
      existing.revision = revision ?? existing.revision
      existing.error = undefined
    } else if (
      revision !== undefined &&
      (existing.revision === undefined || revision > existing.revision)
    ) {
      existing.revision = revision
    }
    this.emitStatus()
  }

  retryAll(): void {
    if (this.disposed) return
    for (const entry of this.entries.values()) {
      if (!this.isPending(entry)) continue
      entry.error = undefined
      entry.retryCount = 0
      this.clearDebounce(entry)
      this.clearRetry(entry)
      void this.run(entry)
    }
    this.emitStatus()
  }

  async flushAll(): Promise<void> {
    if (this.disposed) return
    const attempts: Promise<void>[] = []
    for (const entry of this.entries.values()) {
      if (!this.isPending(entry)) continue
      this.clearDebounce(entry)
      this.clearRetry(entry)
      attempts.push(this.flushEntry(entry))
    }
    await Promise.all(attempts)
  }

  /**
   * Stop retrying selected values because a higher-level atomic mutation is
   * about to persist their current contents. This is intentionally explicit:
   * ordinary callers should never discard a pending user edit.
   */
  discard(regionKeys: Iterable<string>): void {
    for (const regionKey of regionKeys) {
      const entry = this.entries.get(regionKey)
      if (!entry || entry.running) continue
      this.clearDebounce(entry)
      this.clearRetry(entry)
      entry.savedContent = entry.latestContent
      entry.error = undefined
      entry.retryCount = 0
    }
    this.emitStatus()
  }

  getStatus(): RegionSaveStatus {
    const pending = [...this.entries.values()].filter((entry) =>
      this.isPending(entry),
    )
    const savingRegionKeys = pending
      .filter((entry) => Boolean(entry.running))
      .map((entry) => entry.regionKey)
    const failed = pending.filter((entry) => Boolean(entry.error))
    const offline = pending.length > 0 && !this.isOnline()

    if (offline) {
      return {
        state: 'offline',
        pendingCount: pending.length,
        savingRegionKeys,
        failedRegionKeys: failed.map((entry) => entry.regionKey),
        message: 'Offline — changes are safe on this device and will retry.',
      }
    }
    if (failed.length > 0) {
      return {
        state: 'error',
        pendingCount: pending.length,
        savingRegionKeys,
        failedRegionKeys: failed.map((entry) => entry.regionKey),
        message:
          failed[0].error?.message ||
          'A change could not be saved. Retrying automatically.',
      }
    }
    if (pending.length > 0) {
      return {
        state: 'saving',
        pendingCount: pending.length,
        savingRegionKeys,
        failedRegionKeys: [],
      }
    }
    return {
      state: 'saved',
      pendingCount: 0,
      savingRegionKeys: [],
      failedRegionKeys: [],
    }
  }

  dispose(): void {
    this.disposed = true
    for (const entry of this.entries.values()) {
      this.clearDebounce(entry)
      this.clearRetry(entry)
    }
  }

  private entry(regionKey: string, initialContent: string): QueueEntry {
    const existing = this.entries.get(regionKey)
    if (existing) return existing
    const entry: QueueEntry = {
      regionKey,
      latestContent: initialContent,
      savedContent: '',
      retryCount: 0,
    }
    this.entries.set(regionKey, entry)
    return entry
  }

  private isPending(entry: QueueEntry): boolean {
    return (
      entry.latestContent !== entry.savedContent ||
      Boolean(entry.running) ||
      Boolean(entry.timer) ||
      Boolean(entry.retryTimer) ||
      Boolean(entry.error)
    )
  }

  private run(entry: QueueEntry): Promise<void> {
    if (this.disposed) return Promise.resolve()
    if (entry.running) return entry.running
    if (entry.latestContent === entry.savedContent) {
      entry.error = undefined
      this.emitStatus()
      return Promise.resolve()
    }

    const content = entry.latestContent
    const expectedRevision = entry.revision
    const attempt = (async () => {
      try {
        const result = await this.save(
          entry.regionKey,
          content,
          expectedRevision,
        )
        entry.savedContent = content
        if (result?.revision !== undefined) entry.revision = result.revision
        entry.error = undefined
        entry.retryCount = 0
        this.onSaved?.(entry.regionKey, content, result)
      } catch (error) {
        entry.error =
          error instanceof Error ? error : new Error('Region save failed')
        entry.retryCount += 1
      } finally {
        entry.running = undefined

        if (entry.error) {
          this.scheduleRetry(entry)
        } else if (entry.latestContent !== entry.savedContent) {
          // The user typed while this request was in flight. Preserve request
          // ordering by starting the latest value only after this one settled.
          void this.run(entry)
        }
        this.emitStatus()
      }
    })()
    entry.running = attempt
    this.emitStatus()
    return attempt
  }

  private async flushEntry(entry: QueueEntry): Promise<void> {
    while (!this.disposed) {
      this.clearDebounce(entry)
      this.clearRetry(entry)
      await this.run(entry)
      if (entry.running) await entry.running
      if (entry.error || entry.latestContent === entry.savedContent) return
    }
  }

  private scheduleRetry(entry: QueueEntry): void {
    if (this.disposed || entry.retryTimer) return
    const exponent = Math.max(0, entry.retryCount - 1)
    const delay = Math.min(
      this.retryMaxMs,
      this.retryBaseMs * 2 ** exponent,
    )
    entry.retryTimer = setTimeout(() => {
      entry.retryTimer = undefined
      void this.run(entry)
    }, delay)
  }

  private clearDebounce(entry: QueueEntry): void {
    if (!entry.timer) return
    clearTimeout(entry.timer)
    entry.timer = undefined
  }

  private clearRetry(entry: QueueEntry): void {
    if (!entry.retryTimer) return
    clearTimeout(entry.retryTimer)
    entry.retryTimer = undefined
  }

  private emitStatus(): void {
    const status = this.getStatus()
    const signature = JSON.stringify(status)
    if (signature === this.lastStatusSignature) return
    this.lastStatusSignature = signature
    this.onStatusChange?.(status)
  }
}

export interface RegionDraft {
  content: string
  baseContent: string
  updatedAt: number
}

type RegionDraftDocument = Record<string, RegionDraft>

const DRAFT_PREFIX = 'html-docs:region-drafts:v1:'
const MAX_DRAFT_AGE_MS = 7 * 24 * 60 * 60 * 1_000
const MAX_DRAFT_DOCUMENT_CHARS = 1_500_000

function draftStorageKey(documentId: string): string {
  return `${DRAFT_PREFIX}${documentId}`
}

export function loadRegionDrafts(
  storage: Pick<Storage, 'getItem' | 'removeItem'>,
  documentId: string,
  now = Date.now(),
): RegionDraftDocument {
  const key = draftStorageKey(documentId)
  try {
    const raw = storage.getItem(key)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as RegionDraftDocument
    const valid = Object.fromEntries(
      Object.entries(parsed).filter(
        ([regionKey, draft]) =>
          /^region-[a-z0-9]+$/i.test(regionKey) &&
          typeof draft?.content === 'string' &&
          typeof draft?.baseContent === 'string' &&
          typeof draft?.updatedAt === 'number' &&
          now - draft.updatedAt <= MAX_DRAFT_AGE_MS,
      ),
    )
    if (Object.keys(valid).length === 0) storage.removeItem(key)
    return valid
  } catch {
    storage.removeItem(key)
    return {}
  }
}

export function storeRegionDraft(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  documentId: string,
  regionKey: string,
  draft: RegionDraft,
): void {
  if (!/^region-[a-z0-9]+$/i.test(regionKey)) return
  const key = draftStorageKey(documentId)
  try {
    const existing = storage.getItem(key)
    const parsed = existing
      ? (JSON.parse(existing) as RegionDraftDocument)
      : {}
    parsed[regionKey] = draft

    // localStorage is deliberately a crash-recovery buffer, not another
    // database. Bound one document's draft payload and retain the most recent
    // blocks if a very large paste approaches the browser quota.
    let serialized = JSON.stringify(parsed)
    if (serialized.length > MAX_DRAFT_DOCUMENT_CHARS) {
      const newest = Object.entries(parsed)
        .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
      const bounded: RegionDraftDocument = {}
      for (const [candidateKey, candidate] of newest) {
        bounded[candidateKey] = candidate
        const next = JSON.stringify(bounded)
        if (next.length > MAX_DRAFT_DOCUMENT_CHARS) {
          delete bounded[candidateKey]
          break
        }
        serialized = next
      }
    }
    storage.setItem(key, serialized)
  } catch {
    // Storage may be unavailable (private mode, policy, quota). The in-memory
    // save queue still protects ordering and retry behavior.
  }
}

export function removeRegionDraft(
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>,
  documentId: string,
  regionKey: string,
): void {
  const key = draftStorageKey(documentId)
  try {
    const raw = storage.getItem(key)
    if (!raw) return
    const parsed = JSON.parse(raw) as RegionDraftDocument
    delete parsed[regionKey]
    if (Object.keys(parsed).length === 0) storage.removeItem(key)
    else storage.setItem(key, JSON.stringify(parsed))
  } catch {
    storage.removeItem(key)
  }
}
