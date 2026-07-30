'use client'

import { useState } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { FileText, KeyRound, Loader2 } from 'lucide-react'
import { GoogleSignInButton } from '@/components/auth/google-sign-in-button'
import {
  isTurnstileEnabled,
  ManagedTurnstile,
} from '@/components/auth/managed-turnstile'

export function LoginForm() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [captchaToken, setCaptchaToken] = useState<string | null>(null)
  const [captchaAttempt, setCaptchaAttempt] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [ssoLoading, setSsoLoading] = useState(false)
  const searchParams = useSearchParams()
  const redirectTo = searchParams.get('redirect') || '/'
  const ssoRequired = searchParams.get('sso') === 'required'

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()

    if (isTurnstileEnabled && !captchaToken) {
      setError('Please wait for the security check to finish.')
      return
    }

    setLoading(true)
    setError(null)

    const supabase = createClient()
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
      options: {
        captchaToken: captchaToken ?? undefined,
      },
    })

    if (error) {
      setError(error.message)
      setCaptchaToken(null)
      setCaptchaAttempt((attempt) => attempt + 1)
      setLoading(false)
    } else {
      // Full page navigation ensures the server sees the freshly-set
      // session cookies on the very first request. router.push had a race
      // where the destination server component ran before cookies
      // propagated, bouncing the user to / instead of their document.
      window.location.href = redirectTo
    }
  }

  const signUpHref = `/auth/sign-up${
    redirectTo !== '/' ? `?redirect=${encodeURIComponent(redirectTo)}` : ''
  }`

  const handleSso = async () => {
    const domain = email.trim().toLowerCase().split('@')[1]
    if (!domain) {
      setError('Enter your company email to continue with SSO.')
      return
    }
    setSsoLoading(true)
    setError(null)
    try {
      document.cookie = `auth_redirect=${encodeURIComponent(redirectTo)}; path=/; max-age=600; samesite=lax`
      const supabase = createClient()
      const { data, error: ssoError } = await supabase.auth.signInWithSSO({
        domain,
        options: {
          redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(
            redirectTo,
          )}`,
        },
      })
      if (ssoError) throw ssoError
      if (!data?.url) throw new Error('No SSO connection was found for this company domain.')
      window.location.href = data.url
    } catch (ssoError) {
      setError(
        ssoError instanceof Error
          ? ssoError.message
          : 'Could not start company SSO.',
      )
      setSsoLoading(false)
    }
  }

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
            href={signUpHref}
            className="px-4 py-2 rounded-lg border border-border bg-card text-sm font-medium hover:bg-muted transition-colors"
          >
            Sign up
          </Link>
        </div>
      </header>

      {/* Form */}
      <div className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md">
          <div className="text-center mb-8">
            <p className="eyebrow mb-3">Welcome back</p>
            <h1 className="font-serif text-3xl md:text-4xl font-semibold tracking-tight leading-[1.1] mb-3">
              Sign in to your account
            </h1>
            <p className="text-muted-foreground">
              Pick up where you left off — your documents are waiting.
            </p>
          </div>

          <div
            className="bg-card rounded-xl border p-8 shadow-sm"
            style={{ borderColor: 'var(--border)' }}
          >
            {ssoRequired ? (
              <div className="mb-5 rounded-lg border border-accent/30 bg-accent-soft px-4 py-3 text-sm">
                <p className="font-medium">Company SSO is required</p>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">
                  Enter your company email below, then continue with company SSO.
                </p>
              </div>
            ) : null}
            <GoogleSignInButton redirectTo={redirectTo} />

            {/* Divider */}
            <div className="flex items-center gap-3 my-5">
              <div className="flex-1 h-px bg-border" />
              <span className="text-xs uppercase tracking-wide text-muted-foreground">or</span>
              <div className="flex-1 h-px bg-border" />
            </div>

            <form onSubmit={handleLogin} className="space-y-5">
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

              <button
                type="button"
                onClick={handleSso}
                disabled={ssoLoading || !email.trim()}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-border bg-card px-4 py-2.5 text-sm font-semibold transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
              >
                {ssoLoading ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <KeyRound className="size-4" />
                )}
                Continue with company SSO
              </button>

              <div className="flex items-center gap-3">
                <div className="h-px flex-1 bg-border" />
                <span className="text-[11px] text-muted-foreground">or use a password</span>
                <div className="h-px flex-1 bg-border" />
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
                  placeholder="Your password"
                  required
                  autoComplete="current-password"
                  className="w-full px-4 py-3 rounded-lg border border-border bg-background text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-citron-signal focus:border-transparent transition-all"
                />
              </div>

              {error && (
                <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-sm">
                  {error}
                </div>
              )}

              <ManagedTurnstile
                key={captchaAttempt}
                action="login"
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
                    Signing in...
                  </>
                ) : (
                  'Sign in'
                )}
              </button>
            </form>
          </div>

          <p className="text-center mt-6 text-sm text-muted-foreground">
            Don&apos;t have an account?{' '}
            <Link href={signUpHref} className="rounded bg-accent-soft px-1 font-semibold text-foreground">
              Sign up
            </Link>
          </p>
        </div>
      </div>
    </main>
  )
}
