'use client'

import { useState, useEffect, type ReactNode } from 'react'

/**
 * Lazy-loads the AuthProvider so the full Supabase client bundle (~56KB
 * compressed) is split into a separate chunk loaded after initial paint.
 *
 * Children render immediately — before the provider loads, useAuth()
 * falls back to its default context (user=null, loading=true), which
 * is the correct initial state anyway. Once the chunk arrives, the
 * real AuthProvider takes over and resolves the session.
 */
export function LazyAuthProvider({ children }: { children: ReactNode }) {
  const [Provider, setProvider] =
    useState<React.ComponentType<{ children: ReactNode }> | null>(null)

  useEffect(() => {
    import('@/lib/auth-context').then((mod) => {
      setProvider(() => mod.AuthProvider)
    })
  }, [])

  if (!Provider) {
    return <>{children}</>
  }

  return <Provider>{children}</Provider>
}
