'use client'

import { useState } from 'react'
import { Lock, Send, Check, LogIn, Loader2 } from 'lucide-react'
import Link from 'next/link'
import { requestDocumentAccess } from '@/lib/actions/access-requests'

interface RequestAccessPageProps {
  documentId: string
  documentTitle?: string | null
  ownerName?: string | null
  /** The current user, or null if not signed in. */
  user: { id: string; email: string | null } | null
  /** URL to redirect back to after sign-in. */
  returnUrl: string
}

/**
 * Full-page "You need access" screen — shown when a signed-in user
 * visits a private doc they're not a collaborator on (replaces the
 * old 404). Unsigned-in visitors see a sign-in prompt instead.
 *
 * Google Docs-style: shows the doc title, who owns it, and a
 * "Request access" button with an optional message.
 */
export function RequestAccessPage({
  documentId,
  documentTitle,
  ownerName,
  user,
  returnUrl,
}: RequestAccessPageProps) {
  const [message, setMessage] = useState('')
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
  const [errorText, setErrorText] = useState('')

  const handleRequest = async () => {
    setStatus('sending')
    setErrorText('')
    const result = await requestDocumentAccess(documentId, message)
    if (result.ok) {
      setStatus('sent')
    } else {
      setErrorText(result.error)
      setStatus('error')
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-background">
      {/* Header */}
      <header className="border-b" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto max-w-3xl px-6 py-4 flex items-center gap-2">
          <Link
            href="/"
            className="flex items-center gap-2 text-foreground hover:opacity-80 transition-opacity"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-accent">
              <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/>
              <path d="M14 2v4a2 2 0 0 0 2 2h4"/>
            </svg>
            <span className="font-semibold text-sm">HTML Docs</span>
          </Link>
        </div>
      </header>

      {/* Content */}
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-md text-center space-y-6">
          {/* Lock icon */}
          <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-muted">
            <Lock className="size-7 text-muted-foreground" />
          </div>

          {/* Title */}
          <div className="space-y-2">
            <h1 className="text-xl font-semibold">You need access</h1>
            {documentTitle && (
              <p className="text-sm text-muted-foreground">
                &ldquo;{documentTitle}&rdquo;
              </p>
            )}
            <p className="text-sm text-muted-foreground">
              {ownerName
                ? `This document is owned by ${ownerName}. Ask them for access, or request it below.`
                : 'This document is private. Request access from the owner.'}
            </p>
          </div>

          {!user ? (
            /* Not signed in — show sign-in prompt */
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Sign in to request access to this document.
              </p>
              <Link
                href={`/auth/login?redirect=${encodeURIComponent(returnUrl)}`}
                className="inline-flex items-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-deep"
              >
                <LogIn className="size-4" />
                Sign in
              </Link>
            </div>
          ) : status === 'sent' ? (
            /* Request sent */
            <div className="rounded-lg border bg-emerald-50 p-5 space-y-2" style={{ borderColor: 'var(--border)' }}>
              <div className="flex items-center justify-center gap-2 text-emerald-600">
                <Check className="size-5" />
                <span className="font-medium">Request sent</span>
              </div>
              <p className="text-sm text-muted-foreground">
                The document owner will be notified. You&apos;ll get a notification
                when they respond.
              </p>
            </div>
          ) : (
            /* Signed in — show request form */
            <div className="space-y-4">
              <div className="text-left">
                <label className="text-sm font-medium text-foreground">
                  Message <span className="text-muted-foreground font-normal">(optional)</span>
                </label>
                <textarea
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Why do you need access?"
                  rows={3}
                  className="mt-1.5 w-full resize-none rounded-lg border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-citron-signal/20 focus:border-accent"
                  style={{ borderColor: 'var(--border)' }}
                  disabled={status === 'sending'}
                />
              </div>

              {status === 'error' && errorText && (
                <p className="text-sm text-destructive">{errorText}</p>
              )}

              <button
                onClick={handleRequest}
                disabled={status === 'sending'}
                className="inline-flex items-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-deep disabled:opacity-50"
              >
                {status === 'sending' ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Send className="size-4" />
                )}
                {status === 'sending' ? 'Sending…' : 'Request Access'}
              </button>

              <p className="text-xs text-muted-foreground">
                Signed in as {user.email}
              </p>
            </div>
          )}

          <Link
            href="/documents"
            className="inline-block text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            ← Back to my documents
          </Link>
        </div>
      </div>
    </div>
  )
}
