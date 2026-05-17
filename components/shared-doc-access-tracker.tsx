'use client'

import { useEffect, useRef } from 'react'
import { recordSharedDocument } from '@/lib/actions/documents'

interface SharedDocAccessTrackerProps {
  documentId: string
  /** 'code' = opened via /s/<share_code>, 'link' = /d/<id>?token=... */
  method: 'link' | 'code'
}

/**
 * Renders nothing. Mounted on the /d/<id> and /s/<code> share routes
 * for signed-in non-owner viewers — fires once to record that the user
 * opened this shared doc, so it appears in their "Shared with me"
 * dashboard section.
 *
 * The parent page already gates this to signed-in non-owners; the
 * server action no-ops again for safety. recordSharedDocument is an
 * idempotent upsert, so a duplicate fire (e.g. React Strict Mode in
 * dev) is harmless.
 */
export function SharedDocAccessTracker({
  documentId,
  method,
}: SharedDocAccessTrackerProps) {
  const sent = useRef(false)

  useEffect(() => {
    if (sent.current) return
    sent.current = true
    void recordSharedDocument(documentId, method).catch(() => {
      // Convenience feature — never surface a failure to the viewer.
    })
  }, [documentId, method])

  return null
}
