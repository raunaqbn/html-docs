'use client'

import { useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { FileText, Loader2 } from 'lucide-react'
import { GoogleSignInButton } from '@/components/auth/google-sign-in-button'
import {
  isTurnstileEnabled,
  ManagedTurnstile,
} from '@/components/auth/managed-turnstile'

export function SignUpForm() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [captchaToken, setCaptchaToken] = useState<string | null>(null)
  const [captchaAttempt, setCaptchaAttempt] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const router = useRouter()
  const searchParams = useSearchParams()
  const redirectTo = searchParams.get('redirect') || '/'

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault()

    if (isTurnstileEnabled && !captchaToken) {
      setError('Please wait for the security check to finish.')
      return
    }

    setLoading(true)
    setError(null)

    // Carry the original redirect destination through the email-confirmation
    // round-trip. The callback route reads `next` and pushes the user there
    // after exchanging the auth code, so anonymous-doc claim flows survive
    // the verification step.
    const baseCallback =
      process.env.NEXT_PUBLIC_DEV_SUPABASE_REDIRECT_URL ??
      `${window.location.origin}/auth/callback`
    const callbackUrl =
      redirectTo !== '/'
        ? `${baseCallback}?next=${encodeURIComponent(redirectTo)}`
        : baseCallback

    const supabase = createClient()
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: callbackUrl,
        captchaToken: captchaToken ?? undefined,
        data: {
          display_name: displayName || email.split('@')[0],
        },
      },
    })

    if (error) {
      setError(error.message)
      setCaptchaToken(null)
      setCaptchaAttempt((attempt) => attempt + 1)
      setLoading(false)
      return
    }

    // If the project has email confirmation disabled, signUp returns a live
    // session immediately — skip the "check your email" page and go straight
    // to where the user actually wanted to be.
    if (data.session) {
      // Full page navigation so the server sees the fresh session cookies.
      window.location.href = redirectTo
    } else {
      router.push('/auth/sign-up-success')
    }
  }

  const signInHref = `/auth/login${
    redirectTo !== '/' ? `?redirect=${encodeURIComponent(redirectTo)}` : ''
  }`

  return (
    <main className="min-h-screen bg-background flex flex-col">
      {/* Header — matches the landing page chrome */}
      <header className="border-b" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto max-w-6xl px-8 py-4 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2">
            <FileText className="size-5 text-accent" />
            <span className="font-semibold">HTML Docs</span>
          </Link>
          <Link
            href={signInHref}
            className="px-4 py-2 rounded-lg border border-border bg-card text-sm font-medium hover:bg-muted transition-colors"
          >
            Sign in
          </Link>
        </div>
      </header>

      {/* Form */}
      <div className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md">
          <div className="text-center mb-8">
            <p className="eyebrow mb-3">Get started</p>
            <h1 className="font-serif text-3xl md:text-4xl font-semibold tracking-tight leading-[1.1] mb-3">
              Create your account
            </h1>
            <p className="text-muted-foreground">
              Save your documents, share with your team, and pick up on any device.
            </p>
          </div>

          <div
            className="bg-card rounded-xl border p-8 shadow-sm"
            style={{ borderColor: 'var(--border)' }}
          >
            <GoogleSignInButton redirectTo={redirectTo} />

            {/* Divider */}
            <div className="flex items-center gap-3 my-5">
              <div className="flex-1 h-px bg-border" />
              <span className="text-xs uppercase tracking-wide text-muted-foreground">or</span>
              <div className="flex-1 h-px bg-border" />
            </div>

            <form onSubmit={handleSignUp} className="space-y-5">
              <div className="space-y-2">
                <label htmlFor="displayName" className="text-sm font-medium text-foreground">
                  Display name
                </label>
                <input
                  id="displayName"
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Your name"
                  autoComplete="name"
                  className="w-full px-4 py-3 rounded-lg border border-border bg-background text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-citron-signal focus:border-transparent transition-all"
                />
              </div>

              <div className="space-y-2">
                <label htmlFor="email" className="text-sm font-medium text-foreground">
                  Email
                </label>
                <input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  required
                  autoComplete="email"
                  className="w-full px-4 py-3 rounded-lg border border-border bg-background text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-citron-signal focus:border-transparent transition-all"
                />
              </div>

              <div className="space-y-2">
                <label htmlFor="password" className="text-sm font-medium text-foreground">
                  Password
                </label>
                <input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create a password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  className="w-full px-4 py-3 rounded-lg border border-border bg-background text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-citron-signal focus:border-transparent transition-all"
                />
                <p className="text-xs text-muted-foreground">
                  At least 6 characters.
                </p>
              </div>

              {error && (
                <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-sm">
                  {error}
                </div>
              )}

              <ManagedTurnstile
                key={captchaAttempt}
                action="signup"
                onTokenChange={setCaptchaToken}
              />

              <button
                type="submit"
                disabled={loading || (isTurnstileEnabled && !captchaToken)}
                className="w-full py-3 px-4 rounded-lg bg-accent text-accent-foreground font-medium hover:bg-accent-deep focus:outline-none focus:ring-2 focus:ring-citron-signal focus:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2"
              >
                {loading ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    Creating account...
                  </>
                ) : (
                  'Create account'
                )}
              </button>
            </form>
          </div>

          <p className="text-center mt-6 text-sm text-muted-foreground">
            Already have an account?{' '}
            <Link href={signInHref} className="rounded bg-accent-soft px-1 font-semibold text-foreground">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </main>
  )
}
