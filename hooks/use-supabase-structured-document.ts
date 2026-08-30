'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import * as Y from 'yjs'
import { prosemirrorJSONToYDoc } from 'y-prosemirror'
import { structuredSchema } from '@html-docs/editor/structured/schema'
import type { StructuredDocumentProjection } from '@html-docs/editor/structured/types'
import { createClient } from '@/lib/supabase/client'
import { yjsUpdateChangesDocument } from '@/lib/yjs-update-novelty'

const REMOTE_UPDATE_ORIGIN = Symbol('supabase-structured-remote')
const SAVE_DEBOUNCE_MS = 180
// Owners/collaborators normally receive the committed DB-trigger broadcast.
// Link guests deliberately use the authorized HTTP catch-up path, so keep its
// fallback tight enough that shared editing still feels live.
const RECONNECT_POLL_MS = 2_000

export type StructuredSyncStatus =
  | 'connecting'
  | 'connected'
  | 'saving'
  | 'error'

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000))
  }
  return btoa(binary)
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}

function initialYDoc(projection: StructuredDocumentProjection): Y.Doc {
  if (projection.yjs_state) {
    const ydoc = new Y.Doc()
    Y.applyUpdate(
      ydoc,
      base64ToBytes(projection.yjs_state),
      REMOTE_UPDATE_ORIGIN,
    )
    return ydoc
  }
  return prosemirrorJSONToYDoc(
    structuredSchema,
    projection.content,
    'default',
  )
}

function applyRemoteUpdate(ydoc: Y.Doc, update: Uint8Array): boolean {
  if (!yjsUpdateChangesDocument(ydoc, update)) return false
  Y.applyUpdate(ydoc, update, REMOTE_UPDATE_ORIGIN)
  return true
}

export function useSupabaseStructuredDocument(options: {
  documentId: string
  projection: StructuredDocumentProjection
  editable: boolean
}) {
  // A projection is only the bootstrap snapshot. Parent refreshes can replace
  // that object while this editor is mounted; rebuilding the Y.Doc in response
  // destroys/recreates the Collaboration editor and can briefly roll typed
  // text back to the older projection. Keep one Y.Doc for the document's
  // lifetime and let state-vector catch-up apply newer server state to it.
  const ydoc = useMemo(
    () => initialYDoc(options.projection),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [options.documentId],
  )
  const [ready, setReady] = useState(false)
  const [serverEditable, setServerEditable] = useState(false)
  const [status, setStatus] = useState<StructuredSyncStatus>('connecting')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const serverEditableRef = useRef(false)

  useEffect(() => {
    let cancelled = false
    let saveTimer: ReturnType<typeof setTimeout> | null = null
    let retryTimer: ReturnType<typeof setTimeout> | null = null
    let pollTimer: ReturnType<typeof setInterval> | null = null
    let catchUpPromise: Promise<void> | null = null
    let lastStateFetchAt = 0
    const pendingUpdates: Uint8Array[] = []
    const supabase = createClient()

    serverEditableRef.current = false

    const stateUrl = (withVector: boolean) => {
      const vector = withVector
        ? bytesToBase64(Y.encodeStateVector(ydoc))
        : null
      return `/api/structured-documents/${options.documentId}/state${
        vector ? `?stateVector=${encodeURIComponent(vector)}` : ''
      }`
    }

    const fetchCurrentState = async (withVector: boolean) => {
      lastStateFetchAt = Date.now()
      const response = await fetch(stateUrl(withVector), {
        cache: 'no-store',
        credentials: 'same-origin',
      })
      if (!response.ok) {
        throw new Error(
          response.status === 403
            ? 'You no longer have access to this document.'
            : 'Supabase could not load the latest document state.',
        )
      }
      const payload = (await response.json()) as {
        update?: string
        editable?: boolean
      }
      if (payload.update) {
        applyRemoteUpdate(ydoc, base64ToBytes(payload.update))
      }
      const canEdit = Boolean(payload.editable) && options.editable
      serverEditableRef.current = canEdit
      if (!cancelled) {
        setServerEditable(canEdit)
        setReady(true)
        if (pendingUpdates.length === 0) setStatus('connected')
        setErrorMessage(null)
      }
    }

    const catchUp = () => {
      if (cancelled || document.visibilityState === 'hidden') {
        return Promise.resolve()
      }
      if (Date.now() - lastStateFetchAt < RECONNECT_POLL_MS) {
        return Promise.resolve()
      }
      if (catchUpPromise) return catchUpPromise
      catchUpPromise = fetchCurrentState(true).finally(() => {
        catchUpPromise = null
      })
      return catchUpPromise
    }

    const catchUpWhenVisible = () => {
      if (document.visibilityState !== 'visible') return
      void catchUp().catch((error) => {
        if (cancelled) return
        setStatus('error')
        setErrorMessage(
          error instanceof Error
            ? error.message
            : 'Supabase synchronization is unavailable.',
        )
      })
    }

    const flush = async () => {
      if (
        cancelled ||
        pendingUpdates.length === 0 ||
        !serverEditableRef.current
      ) {
        return
      }
      const batch = Y.mergeUpdates(pendingUpdates.splice(0))
      if (!cancelled) setStatus('saving')

      try {
        const response = await fetch(
          `/api/structured-documents/${options.documentId}/state`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ update: bytesToBase64(batch) }),
          },
        )
        if (!response.ok) {
          const body = (await response.json().catch(() => null)) as {
            error?: string
          } | null
          throw new Error(body?.error || 'Supabase could not save this edit.')
        }
        if (!cancelled) {
          setStatus(pendingUpdates.length > 0 ? 'saving' : 'connected')
          setErrorMessage(null)
        }
        if (pendingUpdates.length > 0) {
          saveTimer = setTimeout(() => void flush(), SAVE_DEBOUNCE_MS)
        }
      } catch (error) {
        pendingUpdates.unshift(batch)
        if (!cancelled) {
          setStatus('error')
          setErrorMessage(
            error instanceof Error
              ? error.message
              : 'Supabase could not save this edit.',
          )
          retryTimer = setTimeout(() => void flush(), 1_500)
        }
      }
    }

    const onYDocUpdate = (update: Uint8Array, origin: unknown) => {
      if (origin === REMOTE_UPDATE_ORIGIN || !serverEditableRef.current) return
      pendingUpdates.push(update)
      if (!cancelled) setStatus('saving')
      if (saveTimer) clearTimeout(saveTimer)
      saveTimer = setTimeout(() => void flush(), SAVE_DEBOUNCE_MS)
    }
    ydoc.on('update', onYDocUpdate)

    const channel = supabase.channel(`structured:${options.documentId}`, {
      config: {
        private: true,
        broadcast: { self: false, ack: false },
      },
    })
    channel
      .on(
        'broadcast',
        { event: 'yjs-update' },
        (message: { payload?: { update?: unknown } }) => {
          const payload = message.payload
          if (typeof payload?.update !== 'string') return
          try {
            applyRemoteUpdate(ydoc, base64ToBytes(payload.update))
          } catch {
            // The polling catch-up path repairs malformed/missed broadcasts.
          }
        },
      )

    void (async () => {
      await supabase.realtime.setAuth().catch(() => {
        // Private Broadcast is an optimization. Authorized polling remains
        // the reconnect and access-controlled source of truth.
      })
      if (!cancelled) channel.subscribe()

      try {
        await fetchCurrentState(false)
        if (cancelled) return
        pollTimer = setInterval(catchUpWhenVisible, RECONNECT_POLL_MS)
        document.addEventListener('visibilitychange', catchUpWhenVisible)
      } catch (error) {
        if (cancelled) return
        setStatus('error')
        setErrorMessage(
          error instanceof Error
            ? error.message
            : 'Supabase synchronization is unavailable.',
        )
      }
    })()

    return () => {
      cancelled = true
      if (saveTimer) clearTimeout(saveTimer)
      if (retryTimer) clearTimeout(retryTimer)
      if (pollTimer) clearInterval(pollTimer)
      document.removeEventListener('visibilitychange', catchUpWhenVisible)
      ydoc.off('update', onYDocUpdate)
      void supabase.removeChannel(channel)

      if (pendingUpdates.length > 0 && serverEditableRef.current) {
        const batch = Y.mergeUpdates(pendingUpdates)
        void fetch(`/api/structured-documents/${options.documentId}/state`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          keepalive: true,
          body: JSON.stringify({ update: bytesToBase64(batch) }),
        })
      }
    }
  }, [options.documentId, options.editable, ydoc])

  return {
    ydoc,
    ready,
    editable: options.editable && serverEditable,
    status,
    errorMessage,
  }
}
