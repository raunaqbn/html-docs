'use client'

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js'
import { useRouter } from 'next/navigation'
import { AuthContext } from '@/lib/auth-context'

/**
 * Keeps one stable provider around the application while loading Supabase
 * after first paint. The previous implementation inserted a new provider
 * above the already-rendered app after the dynamic import completed. React
 * therefore unmounted and rebuilt the entire route, repeating effects,
 * analytics, image decoding, and expensive editor initialization.
 */
export function LazyAuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter()
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const claimedRef = useRef(false)

  useEffect(() => {
    let active = true
    let unsubscribe: (() => void) | undefined

    void import('@/lib/supabase/client').then(({ createClient }) => {
      if (!active) return
      const supabase = createClient()

      void supabase.auth.getSession().then(
        ({ data: { session } }: { data: { session: Session | null } }) => {
          if (!active) return
          setUser(session?.user ?? null)
          setLoading(false)
        },
      )

      const { data } = supabase.auth.onAuthStateChange(
        (_event: AuthChangeEvent, session: Session | null) => {
          if (!active) return
          setUser(session?.user ?? null)
          setLoading(false)
        },
      )
      unsubscribe = () => data.subscription.unsubscribe()
    })

    return () => {
      active = false
      unsubscribe?.()
    }
  }, [])

  useEffect(() => {
    if (!user || claimedRef.current) return

    const pendingDocId = localStorage.getItem('pendingClaimDocId')
    if (!pendingDocId) return

    claimedRef.current = true
    localStorage.removeItem('pendingClaimDocId')

    void import('@/lib/actions/documents')
      .then(({ claimDocument }) => claimDocument(pendingDocId))
      .then((ok) => {
        if (
          ok &&
          (window.location.pathname === '/documents' ||
            window.location.pathname === '/')
        ) {
          router.replace(`/documents/${pendingDocId}`)
        }
      })
      .catch((error) => {
        console.error('[auth] Failed to claim pending document:', error)
      })
  }, [router, user])

  const signOut = useCallback(async () => {
    const { createClient } = await import('@/lib/supabase/client')
    await createClient().auth.signOut()
    setUser(null)
  }, [])

  const value = useMemo(
    () => ({ user, loading, signOut }),
    [loading, signOut, user],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
