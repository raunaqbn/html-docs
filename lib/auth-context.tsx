'use client'

import { createContext, useContext, useEffect, useState, useRef } from 'react'
import { User } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/client'
import { claimDocument } from '@/lib/actions/documents'

interface AuthContextType {
  user: User | null
  loading: boolean
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  signOut: async () => {},
})

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const claimedRef = useRef(false)
  const supabase = createClient()

  useEffect(() => {
    // Get initial session
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null)
      setLoading(false)
    })

    // Listen for auth changes
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
      setLoading(false)
    })

    return () => subscription.unsubscribe()
  }, [supabase.auth])

  // When a user signs in, check localStorage for an anonymous document that
  // needs to be associated with their account. This is the safety net for
  // cases where the redirect-based claim flow (/documents/[id]?claim=true)
  // fails — e.g. Supabase strips OAuth query params, session cookie races, etc.
  useEffect(() => {
    if (!user || claimedRef.current) return

    const pendingDocId = localStorage.getItem('pendingClaimDocId')
    if (!pendingDocId) return

    claimedRef.current = true
    localStorage.removeItem('pendingClaimDocId')

    claimDocument(pendingDocId).then((ok) => {
      if (ok) {
        // If we're on the documents list (not the specific doc), redirect
        // so the user lands on their document instead of an empty dashboard.
        if (
          window.location.pathname === '/documents' ||
          window.location.pathname === '/'
        ) {
          window.location.href = `/documents/${pendingDocId}`
        }
      }
    }).catch((err) => {
      console.error('[auth] Failed to claim pending document:', err)
    })
  }, [user])

  const signOut = async () => {
    await supabase.auth.signOut()
    setUser(null)
  }

  return (
    <AuthContext.Provider value={{ user, loading, signOut }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
