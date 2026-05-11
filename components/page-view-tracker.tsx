'use client'

import { useEffect, useRef } from 'react'
import { usePathname } from 'next/navigation'

const VISITOR_KEY = 'html-docs-visitor-id'

function getOrCreateVisitorId(): string {
  try {
    let id = localStorage.getItem(VISITOR_KEY)
    if (!id) {
      id =
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `v-${Math.random().toString(36).slice(2)}-${Date.now()}`
      localStorage.setItem(VISITOR_KEY, id)
    }
    return id
  } catch {
    // Private mode / storage disabled — fall back to a per-tab id.
    return `eph-${Math.random().toString(36).slice(2)}`
  }
}

/**
 * Mounted once in the root layout. Fires a POST to /api/track whenever
 * `pathname` changes. We rely on Next's client router to keep `usePathname`
 * up to date; full page loads also trigger an effect on initial mount.
 *
 * Skipped paths: anything under /admin (so the admin's own visits don't
 * inflate the stats) and the /api routes themselves (which never render).
 */
export function PageViewTracker() {
  const pathname = usePathname()
  // Avoid double-firing for the same path within one mount cycle (React 18
  // Strict Mode runs effects twice in dev, and we don't want duplicates).
  const lastSentRef = useRef<string | null>(null)

  useEffect(() => {
    if (!pathname) return
    if (pathname.startsWith('/admin')) return
    if (pathname.startsWith('/api/')) return
    if (lastSentRef.current === pathname) return
    lastSentRef.current = pathname

    const visitorId = getOrCreateVisitorId()

    fetch('/api/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: pathname, visitor_id: visitorId }),
      // `keepalive` lets the request finish even if the user navigates away
      // mid-flight (e.g. clicked a link the moment the page rendered).
      keepalive: true,
    })
      .then(async (res) => {
        // Log unconditionally so you can verify in DevTools whether the
        // tracker is firing AND whether the server side is happy. If the
        // dashboard shows 0 page views, the answer to "why?" is in here.
        if (res.ok) {
          console.log('[v0] tracked page view', pathname)
        } else {
          const body = await res.json().catch(() => ({}))
          console.warn('[v0] track failed', { status: res.status, ...body })
        }
      })
      .catch((err) => {
        console.warn('[v0] track network error', err)
      })
  }, [pathname])

  return null
}
