'use client'

import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'

interface GoogleSignInButtonProps {
  /** Where the user should land after a successful auth round-trip. */
  redirectTo: string
}

/**
 * Google OAuth sign-in button. Shared by /auth/login and /auth/sign-up.
 *
 * Supabase handles the actual OAuth dance: we call signInWithOAuth and the
 * SDK redirects the user to Google. After consent Google sends them to
 * Supabase's callback URL (configured in Supabase Auth → URL Configuration),
 * which then redirects to OUR callback at `${origin}/auth/callback?code=…`.
 *
 * Our `/auth/callback` route reads `next` and forwards there after
 * exchanging the code for a session — so we just have to thread `redirectTo`
 * through as `next` here.
 */
export function GoogleSignInButton({ redirectTo }: GoogleSignInButtonProps) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleClick = async () => {
    setLoading(true)
    setError(null)

    const baseCallback = `${window.location.origin}/auth/callback`
    const callbackUrl =
      redirectTo !== '/'
        ? `${baseCallback}?next=${encodeURIComponent(redirectTo)}`
        : baseCallback

    // Persist the redirect destination in a cookie so the callback route can
    // recover it even if Supabase strips query params from the redirect URL
    // (which happens when the URL isn't in the "Allowed Redirect URLs" list).
    if (redirectTo !== '/') {
      document.cookie = `auth_redirect=${encodeURIComponent(redirectTo)};path=/;max-age=600;samesite=lax`
    }

    const supabase = createClient()
    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: callbackUrl,
      },
    })

    if (oauthError) {
      setError(oauthError.message)
      setLoading(false)
      // Note: on success the browser navigates away to Google so we don't
      // unset loading — keeps the button in its loading state until the
      // page swaps.
    }
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={handleClick}
        disabled={loading}
        className="w-full py-3 px-4 rounded-lg border border-border bg-background text-foreground font-medium hover:bg-muted focus:outline-none focus:ring-2 focus:ring-citron-signal focus:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-3"
      >
        {loading ? (
          <Loader2 className="size-4 animate-spin" />
        ) : (
          <GoogleGlyph className="size-5" />
        )}
        Continue with Google
      </button>
      {error && (
        <p className="text-xs text-destructive">{error}</p>
      )}
    </div>
  )
}

/**
 * Google's official "G" mark, four-color. Inlined as SVG so we don't pull
 * a brand-asset image and so it scales crisply.
 */
function GoogleGlyph({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.44c-.28 1.46-1.12 2.69-2.39 3.52v2.93h3.86c2.27-2.09 3.58-5.18 3.58-8.69z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.92l-3.86-2.93c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.11C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.35a7.21 7.21 0 010-4.7V6.54H1.29a12 12 0 000 10.92l3.98-3.11z"
      />
      <path
        fill="#EA4335"
        d="M12 4.74c1.77 0 3.35.61 4.6 1.81l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.54l3.98 3.11C6.22 6.85 8.87 4.74 12 4.74z"
      />
    </svg>
  )
}
