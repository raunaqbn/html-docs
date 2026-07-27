import 'server-only'

import { createHash } from 'node:crypto'
import * as Y from 'yjs'
import type { createAdminClient } from '@/lib/supabase/admin'
import {
  createRegionYDoc,
  isRegionYjsSafeContent,
  readRegionYjsContents,
  regionYjsMap,
  removeRegionFromYjs,
  setRegionYjsContent,
  type RegionContentMap,
} from '@/lib/region-yjs-model'

type AdminClient = ReturnType<typeof createAdminClient>

const UPDATE_PAGE_SIZE = 1_000
const REGION_PAGE_SIZE = 1_000
const MAX_UPDATE_BYTES = 1_000_000
const COMPACT_AFTER_UPDATES = 100
const SERVER_RECONCILE_ORIGIN = Symbol('region-yjs-server-reconcile')

function enabled(value: string | undefined, defaultValue: boolean): boolean {
  if (value === undefined) return defaultValue
  return ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase())
}

/**
 * Creation defaults on after the additive migration is present. A missing
 * migration fails open to the legacy region engine; an emergency environment
 * flag can disable new Yjs documents without affecting existing ones.
 */
export function canCreateRegionYjsDocument(): boolean {
  return enabled(process.env.REGION_YJS_CREATION_ENABLED, true)
}

export function isRegionYjsClientEnabled(): boolean {
  return enabled(process.env.REGION_YJS_ENABLED, true)
}

export function hashSourceHtml(source: string): string {
  return createHash('sha256').update(source).digest('hex')
}

function encodeUpdate(update: Uint8Array): string {
  return Buffer.from(update).toString('base64')
}

function decodeUpdate(value: string): Uint8Array {
  const trimmed = value.trim()
  if (
    !trimmed ||
    !/^[A-Za-z0-9+/]*={0,2}$/.test(trimmed) ||
    trimmed.length % 4 !== 0
  ) {
    throw new Error('Invalid base64 Yjs update.')
  }
  const bytes = new Uint8Array(Buffer.from(trimmed, 'base64'))
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_UPDATE_BYTES) {
    throw new Error(
      `Yjs update must be between 1 byte and ${MAX_UPDATE_BYTES} bytes.`,
    )
  }
  return bytes
}

async function fetchAllRegionRows(
  admin: AdminClient,
  documentId: string,
): Promise<Array<{ region_key: string; content: string }>> {
  const rows: Array<{ region_key: string; content: string }> = []
  let from = 0
  while (true) {
    const { data, error } = await admin
      .from('editable_regions')
      .select('region_key, content')
      .eq('document_id', documentId)
      .order('region_key', { ascending: true })
      .range(from, from + REGION_PAGE_SIZE - 1)
    if (error) throw error
    const page = (data || []) as typeof rows
    rows.push(...page)
    if (page.length < REGION_PAGE_SIZE) break
    from += REGION_PAGE_SIZE
  }
  return rows
}

async function fetchAllUpdates(
  admin: AdminClient,
  documentId: string,
): Promise<
  Array<{ id: number; update_base64: string; update_hash: string }>
> {
  const rows: Array<{
    id: number
    update_base64: string
    update_hash: string
  }> = []
  let from = 0
  while (true) {
    const { data, error } = await admin
      .from('region_yjs_updates')
      .select('id, update_base64, update_hash')
      .eq('document_id', documentId)
      .order('id', { ascending: true })
      .range(from, from + UPDATE_PAGE_SIZE - 1)
    if (error) throw error
    const page = (data || []) as typeof rows
    rows.push(...page)
    if (page.length < UPDATE_PAGE_SIZE) break
    from += UPDATE_PAGE_SIZE
  }
  return rows
}

async function loadRegionYDoc(
  admin: AdminClient,
  documentId: string,
): Promise<{
  ydoc: Y.Doc
  latestUpdateId: number
  updateCount: number
  generation: string
}> {
  const { data: state, error } = await admin
    .from('region_yjs_documents')
    .select('state_base64, generation, last_projected_update_id')
    .eq('document_id', documentId)
    .maybeSingle()
  if (error) throw error
  if (!state?.state_base64) {
    throw new Error('Region Yjs state is unavailable.')
  }
  if (
    typeof state.generation !== 'string' ||
    !state.generation
  ) {
    throw new Error('Region Yjs generation is unavailable.')
  }

  const ydoc = new Y.Doc()
  Y.applyUpdate(
    ydoc,
    new Uint8Array(Buffer.from(state.state_base64, 'base64')),
    'region-yjs-baseline',
  )
  const updates = await fetchAllUpdates(admin, documentId)
  for (const row of updates) {
    Y.applyUpdate(
      ydoc,
      new Uint8Array(Buffer.from(row.update_base64, 'base64')),
      'region-yjs-log',
    )
  }
  return {
    ydoc,
    latestUpdateId:
      updates.at(-1)?.id ?? (Number(state.last_projected_update_id) || 0),
    updateCount: updates.length,
    generation: state.generation,
  }
}

function rpcUnavailable(error: { code?: string; message?: string } | null) {
  if (!error) return false
  return (
    error.code === 'PGRST202' ||
    /schema cache|could not find|does not exist|region_yjs/i.test(
      error.message || '',
    )
  )
}

export async function initializeRegionYjsDocument(options: {
  admin: AdminClient
  documentId: string
  /**
   * Retained for source compatibility with callers. The baseline is always
   * rebuilt from current database rows so a concurrent legacy save cannot be
   * lost during initialization.
   */
  regions?: RegionContentMap
}): Promise<string | null> {
  if (!canCreateRegionYjsDocument()) return null

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const { data: before, error: beforeError } = await options.admin
      .from('documents')
      .select('content_revision')
      .eq('id', options.documentId)
      .maybeSingle()
    if (beforeError) {
      if (rpcUnavailable(beforeError)) {
        console.warn(
          '[region-yjs] migration unavailable; document remains on legacy region sync',
        )
        return null
      }
      throw beforeError
    }

    const expectedRevision = Number(before?.content_revision)
    if (!Number.isSafeInteger(expectedRevision)) return null
    const rows = await fetchAllRegionRows(options.admin, options.documentId)
    const { data: after, error: afterError } = await options.admin
      .from('documents')
      .select('content_revision')
      .eq('id', options.documentId)
      .maybeSingle()
    if (afterError) throw afterError
    if (Number(after?.content_revision) !== expectedRevision) continue

    const currentRegions = Object.fromEntries(
      rows.map((row) => [row.region_key, row.content]),
    )
    const ydoc = createRegionYDoc(currentRegions)
    const state = encodeUpdate(Y.encodeStateAsUpdate(ydoc))
    ydoc.destroy()

    const { data, error } = await options.admin.rpc(
      'initialize_region_yjs_document',
      {
        p_document_id: options.documentId,
        p_expected_revision: expectedRevision,
        p_state_base64: state,
      },
    )
    if (error) {
      if (rpcUnavailable(error)) {
        console.warn(
          '[region-yjs] migration unavailable; document remains on legacy region sync',
        )
        return null
      }
      throw error
    }
    if (typeof data === 'string' && data) return data
    // Null means a row changed after the stable read; rebuild and retry.
    if (data === null) continue

    // An older draft of the migration returned a boolean and did not protect
    // updates with generations. Never leave a document routed into that
    // incompatible state.
    await options.admin
      .from('documents')
      .update({ region_sync_engine: 'legacy' })
      .eq('id', options.documentId)
    return null
  }

  console.warn(
    '[region-yjs] document stayed active during initialization; keeping legacy sync',
  )
  return null
}

export async function getRegionYjsSyncState(options: {
  admin: AdminClient
  documentId: string
  stateVectorBase64?: string | null
}): Promise<{
  updateBase64: string
  latestUpdateId: number
  managedRegionKeys: string[]
  generation: string
}> {
  const { ydoc, latestUpdateId, generation } = await loadRegionYDoc(
    options.admin,
    options.documentId,
  )
  let stateVector: Uint8Array | undefined
  if (options.stateVectorBase64) {
    const value = options.stateVectorBase64.trim()
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(value) || value.length % 4 !== 0) {
      ydoc.destroy()
      throw new Error('Invalid Yjs state vector.')
    }
    stateVector = new Uint8Array(Buffer.from(value, 'base64'))
  }
  const update = Y.encodeStateAsUpdate(ydoc, stateVector)
  const managedRegionKeys = Array.from(regionYjsMap(ydoc).keys())
  ydoc.destroy()
  return {
    updateBase64: encodeUpdate(update),
    latestUpdateId,
    managedRegionKeys,
    generation,
  }
}

async function appendUpdate(
  admin: AdminClient,
  documentId: string,
  generation: string,
  updateBase64: string,
  updateHash: string,
  userId?: string | null,
  expectedRevision?: number,
): Promise<number | null> {
  const { data, error } = await admin.rpc('append_region_yjs_update', {
    p_document_id: documentId,
    p_generation: generation,
    p_update_base64: updateBase64,
    p_update_hash: updateHash,
    p_user_id: userId || null,
    p_expected_revision: expectedRevision ?? null,
  })
  if (error) throw error
  if (data === null) return null
  const id = Number(data)
  if (!Number.isFinite(id) || id <= 0) {
    throw new Error('Region Yjs update did not receive a durable log id.')
  }
  return id
}

async function projectCurrentState(
  admin: AdminClient,
  documentId: string,
  expectedGeneration?: string,
): Promise<{
  latestUpdateId: number
  managedRegions: RegionContentMap
  generation: string
}> {
  const { ydoc, latestUpdateId, updateCount, generation } = await loadRegionYDoc(
    admin,
    documentId,
  )
  if (expectedGeneration && generation !== expectedGeneration) {
    ydoc.destroy()
    throw new Error('Region Yjs generation is stale.')
  }
  const allManaged = readRegionYjsContents(ydoc)
  const compactedState =
    updateCount >= COMPACT_AFTER_UPDATES
      ? encodeUpdate(Y.encodeStateAsUpdate(ydoc))
      : null
  ydoc.destroy()

  for (const content of Object.values(allManaged)) {
    if (!isRegionYjsSafeContent(content)) {
      throw new Error(
        'A Yjs-managed region produced markup and was not projected.',
      )
    }
  }

  const rows = await fetchAllRegionRows(admin, documentId)
  const existingKeys = new Set(rows.map((row) => row.region_key))
  const managedRegions = Object.fromEntries(
    Object.entries(allManaged).filter(([key]) => existingKeys.has(key)),
  )

  if (latestUpdateId > 0) {
    const { data: projected, error } = await admin.rpc(
      'project_region_yjs_document',
      {
      p_document_id: documentId,
      p_generation: generation,
      p_through_update_id: latestUpdateId,
      p_regions: managedRegions,
      },
    )
    if (error) throw error
    if (projected === true && compactedState) {
      const { error: compactError } = await admin.rpc(
        'compact_region_yjs_document',
        {
          p_document_id: documentId,
          p_generation: generation,
          p_through_update_id: latestUpdateId,
          p_state_base64: compactedState,
        },
      )
      if (compactError) {
        // Projection is already durable; compaction is a bounded-performance
        // repair and must never turn a successful user save into an error.
        console.warn('[region-yjs] update-log compaction failed:', compactError)
      }
    }
  }
  return { latestUpdateId, managedRegions, generation }
}

export async function persistRegionYjsUpdate(options: {
  admin: AdminClient
  documentId: string
  updateBase64: string
  generation: string
  userId?: string | null
  expectedRevision?: number
}): Promise<{ updateHash: string; latestUpdateId: number }> {
  const bytes = decodeUpdate(options.updateBase64)
  const updateHash = createHash('sha256').update(bytes).digest('hex')

  // Re-read and revalidate on a revision race. Two peers can legitimately
  // begin from the same state; the second update must merge onto the first,
  // not become an offline outbox item until the user edits again.
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const { ydoc, generation } = await loadRegionYDoc(
      options.admin,
      options.documentId,
    )
    if (generation !== options.generation) {
      ydoc.destroy()
      throw new Error('Region Yjs generation is stale.')
    }
    Y.applyUpdate(ydoc, bytes, 'region-yjs-validate')
    const after = readRegionYjsContents(ydoc)
    ydoc.destroy()

    const existingRows = await fetchAllRegionRows(
      options.admin,
      options.documentId,
    )
    const existingKeys = new Set(existingRows.map((row) => row.region_key))
    for (const [key, content] of Object.entries(after)) {
      if (!existingKeys.has(key)) {
        throw new Error(`Yjs update referenced unknown region "${key}".`)
      }
      if (!isRegionYjsSafeContent(content)) {
        throw new Error(
          `Region "${key}" contains markup and must use legacy HTML persistence.`,
        )
      }
    }

    let expectedRevision = options.expectedRevision
    if (expectedRevision === undefined) {
      const { data: revisionRow, error: revisionError } = await options.admin
        .from('documents')
        .select('content_revision')
        .eq('id', options.documentId)
        .maybeSingle()
      if (revisionError) throw revisionError
      const value = Number(revisionRow?.content_revision)
      if (!Number.isSafeInteger(value)) {
        throw new Error('Region Yjs document revision is unavailable.')
      }
      expectedRevision = value
    }

    const appendedId = await appendUpdate(
      options.admin,
      options.documentId,
      generation,
      options.updateBase64,
      updateHash,
      options.userId,
      expectedRevision,
    )
    if (appendedId === null) {
      if (options.expectedRevision !== undefined) break
      continue
    }
    const projection = await projectCurrentState(
      options.admin,
      options.documentId,
      generation,
    )
    return {
      updateHash,
      latestUpdateId: projection.latestUpdateId,
    }
  }

  throw new Error('Region Yjs revision changed before the update was saved.')
}

async function capturedUpdate(
  ydoc: Y.Doc,
  mutate: () => void,
): Promise<Uint8Array | null> {
  const updates: Uint8Array[] = []
  const listener = (update: Uint8Array, origin: unknown) => {
    if (origin === SERVER_RECONCILE_ORIGIN) updates.push(update)
  }
  ydoc.on('update', listener)
  ydoc.transact(mutate, SERVER_RECONCILE_ORIGIN)
  ydoc.off('update', listener)
  return updates.length > 0 ? Y.mergeUpdates(updates) : null
}

/**
 * Server-side content writers (agent block API, discrete server actions)
 * enter the same Yjs log when the payload is safe. Rich markup explicitly
 * leaves the Yjs map and the caller then uses the legacy row update.
 */
export async function persistRegionContentThroughYjs(options: {
  admin: AdminClient
  documentId: string
  regionKey: string
  content: string
  userId?: string | null
  expectedContent?: string
}): Promise<'managed' | 'legacy' | 'conflict'> {
  const { data: document, error } = await options.admin
    .from('documents')
    .select('region_sync_engine, content_revision')
    .eq('id', options.documentId)
    .maybeSingle()
  if (error) throw error
  if (document?.region_sync_engine !== 'yjs') return 'legacy'

  try {
    const { ydoc, generation } = await loadRegionYDoc(
      options.admin,
      options.documentId,
    )
    const currentContent = readRegionYjsContents(ydoc)[options.regionKey]
    if (
      options.expectedContent !== undefined &&
      currentContent !== options.expectedContent
    ) {
      ydoc.destroy()
      return 'conflict'
    }
    const safe = isRegionYjsSafeContent(options.content)
    const update = await capturedUpdate(ydoc, () => {
      if (safe) {
        setRegionYjsContent(
          ydoc,
          options.regionKey,
          options.content,
          SERVER_RECONCILE_ORIGIN,
        )
      } else {
        removeRegionFromYjs(
          ydoc,
          options.regionKey,
          SERVER_RECONCILE_ORIGIN,
        )
      }
    })
    ydoc.destroy()

    if (update) {
      await persistRegionYjsUpdate({
        admin: options.admin,
        documentId: options.documentId,
        updateBase64: encodeUpdate(update),
        generation,
        userId: options.userId,
        expectedRevision:
          options.expectedContent !== undefined &&
          Number.isSafeInteger(Number(document.content_revision))
            ? Number(document.content_revision)
            : undefined,
      })
    }
    return safe ? 'managed' : 'legacy'
  } catch (yjsError) {
    if (
      options.expectedContent !== undefined &&
      yjsError instanceof Error &&
      /revision changed before the update was saved/i.test(yjsError.message)
    ) {
      return 'conflict'
    }
    // The additive layer must never make the canonical HTML row uneditable.
    // A durable downgrade fences off its update log before the caller writes
    // through the long-standing editable_regions path.
    console.error(
      '[region-yjs] region save failed; downgrading to legacy sync:',
      yjsError,
    )
    const { error: downgradeError } = await options.admin
      .from('documents')
      .update({ region_sync_engine: 'legacy' })
      .eq('id', options.documentId)
      .eq('region_sync_engine', 'yjs')
    if (downgradeError) throw downgradeError
    return 'legacy'
  }
}

/**
 * Reconcile Yjs after an atomic shell/row mutation or snapshot restore.
 * Existing region keys remain unchanged, so comment anchors are unaffected.
 */
export async function reconcileRegionYjsFromDatabase(
  admin: AdminClient,
  documentId: string,
): Promise<boolean> {
  const { data: document, error } = await admin
    .from('documents')
    .select('region_sync_engine')
    .eq('id', documentId)
    .maybeSingle()
  if (error) throw error
  if (document?.region_sync_engine !== 'yjs') return false

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const { data: before, error: beforeError } = await admin
      .from('documents')
      .select('content_revision')
      .eq('id', documentId)
      .maybeSingle()
    if (beforeError) throw beforeError
    const expectedRevision = Number(before?.content_revision)
    if (!Number.isSafeInteger(expectedRevision)) {
      throw new Error('Region Yjs document revision is unavailable.')
    }

    const rows = await fetchAllRegionRows(admin, documentId)
    const current = Object.fromEntries(
      rows.map((row) => [row.region_key, row.content]),
    )
    const currentKeys = new Set(Object.keys(current))
    const { ydoc, generation } = await loadRegionYDoc(admin, documentId)
    const { data: after, error: afterError } = await admin
      .from('documents')
      .select('content_revision')
      .eq('id', documentId)
      .maybeSingle()
    if (afterError) {
      ydoc.destroy()
      throw afterError
    }
    if (Number(after?.content_revision) !== expectedRevision) {
      ydoc.destroy()
      continue
    }

    const update = await capturedUpdate(ydoc, () => {
      for (const key of Array.from(regionYjsMap(ydoc).keys())) {
        const content = current[key]
        if (!currentKeys.has(key) || !isRegionYjsSafeContent(content)) {
          removeRegionFromYjs(ydoc, key, SERVER_RECONCILE_ORIGIN)
        }
      }
      for (const [key, content] of Object.entries(current)) {
        if (isRegionYjsSafeContent(content)) {
          setRegionYjsContent(
            ydoc,
            key,
            content,
            SERVER_RECONCILE_ORIGIN,
          )
        }
      }
    })
    ydoc.destroy()
    if (!update) return false

    try {
      await persistRegionYjsUpdate({
        admin,
        documentId,
        updateBase64: encodeUpdate(update),
        generation,
        expectedRevision,
      })
      return true
    } catch (persistError) {
      if (
        persistError instanceof Error &&
        /revision changed/i.test(persistError.message)
      ) {
        continue
      }
      throw persistError
    }
  }
  throw new Error('Region Yjs reconciliation stayed busy after four attempts.')
}

/**
 * Structural writes are already durable by the time reconciliation runs.
 * If the additive CRDT cannot be brought forward, fail safely onto the
 * canonical editable_regions path instead of leaving two divergent sources.
 */
export async function reconcileRegionYjsOrDowngrade(
  admin: AdminClient,
  documentId: string,
  context: string,
): Promise<boolean> {
  try {
    return await reconcileRegionYjsFromDatabase(admin, documentId)
  } catch (error) {
    console.error(
      `[region-yjs] ${context} reconciliation failed; downgrading to legacy sync:`,
      error,
    )
    const { error: downgradeError } = await admin
      .from('documents')
      .update({ region_sync_engine: 'legacy' })
      .eq('id', documentId)
      .eq('region_sync_engine', 'yjs')
    if (downgradeError) {
      console.error('[region-yjs] legacy downgrade failed:', downgradeError)
    }
    return false
  }
}
