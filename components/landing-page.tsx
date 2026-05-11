'use client'

import { useEffect, useState, useCallback } from 'react'
import {
  FileText,
  Sparkles,
  MessageSquare,
  Users,
  Eye,
  Copy,
  Check,
  ArrowRight,
  Loader2,
  Link2,
  FileCode2,
  Upload,
} from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ImportDialog } from '@/components/import-dialog'
import { UserMenu } from '@/components/user-menu'
import { importDocument } from '@/lib/actions/documents'

// Example prompt for users to copy.
const EXAMPLE_PROMPT = `Generate a complete HTML document for [your topic]. Use inline CSS only, no external dependencies. Make it self-contained and ready to render.`

/**
 * Marketing landing page shown to anonymous visitors. Authenticated users
 * are redirected server-side to /documents in app/page.tsx, so this
 * component never has to handle the signed-in state.
 */
export function LandingPage() {
  const router = useRouter()
  const [copiedPrompt, setCopiedPrompt] = useState(false)
  const [showImportDialog, setShowImportDialog] = useState(false)
  const [prefillHtml, setPrefillHtml] = useState('')
  const [showPasteToast, setShowPasteToast] = useState(false)
  const [heroUrl, setHeroUrl] = useState('')
  const [heroUrlLoading, setHeroUrlLoading] = useState(false)
  const [heroUrlError, setHeroUrlError] = useState('')
  const [heroHtml, setHeroHtml] = useState('')
  const [heroHtmlLoading, setHeroHtmlLoading] = useState(false)

  const handleHeroImport = useCallback(async () => {
    if (!heroUrl) return
    setHeroUrlLoading(true)
    setHeroUrlError('')
    try {
      const response = await fetch(`/api/fetch-url?url=${encodeURIComponent(heroUrl)}`)
      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        throw new Error(data.error || 'Failed to fetch URL')
      }
      const data = await response.json()
      const doc = await importDocument(data.html, new URL(heroUrl).hostname.replace('www.', ''))
      // Remember the doc so we can claim it after the user signs in.
      localStorage.setItem('pendingClaimDocId', doc.id)
      // Send to the shared view — no sign-in required
      router.push(`/d/${doc.id}`)
    } catch (err) {
      const msg = err instanceof Error ? err.message : ''
      setHeroUrlError(msg || 'Unable to fetch this URL. Try uploading or pasting HTML instead.')
    } finally {
      setHeroUrlLoading(false)
    }
  }, [heroUrl, router])

  const handleHeroHtmlImport = useCallback(async () => {
    if (!heroHtml) return
    setHeroHtmlLoading(true)
    try {
      const doc = await importDocument(heroHtml)
      localStorage.setItem('pendingClaimDocId', doc.id)
      router.push(`/d/${doc.id}`)
    } catch (err) {
      console.error('Failed to import HTML:', err)
    } finally {
      setHeroHtmlLoading(false)
    }
  }, [heroHtml, router])

  const handleHeroFileUpload = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = async (ev) => {
      const html = ev.target?.result as string
      if (!html) return
      setHeroHtmlLoading(true)
      try {
        const doc = await importDocument(html, file.name.replace(/\.html?$/i, ''))
        localStorage.setItem('pendingClaimDocId', doc.id)
        router.push(`/d/${doc.id}`)
      } catch (err) {
        console.error('Failed to import file:', err)
      } finally {
        setHeroHtmlLoading(false)
      }
    }
    reader.readAsText(file)
  }, [router])

  // Paste-to-import detection
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const text = e.clipboardData?.getData('text') || ''
      if (
        text.includes('<!DOCTYPE') ||
        text.includes('<html') ||
        (text.includes('<') &&
          text.includes('>') &&
          (text.includes('<div') ||
            text.includes('<p>') ||
            text.includes('<h1') ||
            text.includes('<head') ||
            text.includes('<body')))
      ) {
        e.preventDefault()
        setPrefillHtml(text)
        setShowImportDialog(true)
        setShowPasteToast(true)
        setTimeout(() => setShowPasteToast(false), 3000)
      }
    }

    document.addEventListener('paste', handlePaste)
    return () => document.removeEventListener('paste', handlePaste)
  }, [])

  const handleCopyPrompt = async () => {
    await navigator.clipboard.writeText(EXAMPLE_PROMPT)
    setCopiedPrompt(true)
    setTimeout(() => setCopiedPrompt(false), 2000)
  }

  return (
    <main className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto max-w-6xl px-8 py-4 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2">
            <FileText className="size-5 text-accent" />
            <span className="font-semibold">HTML Docs</span>
          </Link>
          <UserMenu />
        </div>
      </header>

      {/* Paste Toast */}
      {showPasteToast && (
        <div className="fixed top-4 right-4 z-50 bg-card border border-border shadow-lg rounded-lg px-4 py-3 flex items-center gap-3 animate-in slide-in-from-top-2">
          <div className="size-8 rounded-full bg-accent/10 flex items-center justify-center">
            <Sparkles className="size-4 text-accent" />
          </div>
          <p className="text-sm">Looks like HTML — ready to import?</p>
        </div>
      )}

      {/* Hero Section */}
      <section className="border-b" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto max-w-6xl px-8 py-16 md:py-24">
          <div className="grid md:grid-cols-2 gap-12 items-center">
            {/* Left: Copy */}
            <div>
              <p className="eyebrow mb-4">AI-GENERATED DOCS, MADE COLLABORATIVE</p>
              <h1 className="font-serif text-4xl md:text-5xl font-semibold tracking-tight leading-[1.1] mb-6">
                Edit HTML from Claude like a Google Doc.
              </h1>
              <p className="text-lg text-muted-foreground mb-8 max-w-lg">
                Paste any HTML from Claude, ChatGPT, or Gemini. Edit, comment, and
                collaborate with your team in real time — no code, no setup.
              </p>
              <div className="grid grid-cols-3 gap-3 max-w-lg">
                {/* 1. Paste URL */}
                <div className="flex flex-col gap-2 rounded-xl bg-muted/50 p-4">
                  <div className="flex items-center gap-2 mb-1">
                    <Link2 className="size-4 text-accent" />
                    <span className="text-sm font-medium">Paste URL</span>
                  </div>
                  <input
                    type="url"
                    placeholder="https://example.com"
                    value={heroUrl}
                    onChange={(e) => { setHeroUrl(e.target.value); setHeroUrlError('') }}
                    onKeyDown={(e) => { if (e.key === 'Enter') handleHeroImport() }}
                    className="w-full px-3 py-2 rounded-lg bg-background text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-accent flex-1"
                  />
                  {heroUrlError && (
                    <p className="text-xs text-destructive">{heroUrlError}</p>
                  )}
                  <button
                    onClick={handleHeroImport}
                    disabled={!heroUrl || heroUrlLoading}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-accent text-accent-foreground hover:bg-accent/90 transition-colors text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed mt-auto"
                  >
                    {heroUrlLoading ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <>
                        Go
                        <ArrowRight className="size-4" />
                      </>
                    )}
                  </button>
                </div>

                {/* 2. Paste HTML */}
                <div className="flex flex-col gap-2 rounded-xl bg-muted/50 p-4">
                  <div className="flex items-center gap-2 mb-1">
                    <FileCode2 className="size-4 text-accent" />
                    <span className="text-sm font-medium">Paste HTML</span>
                  </div>
                  <textarea
                    placeholder="Paste code from Claude, ChatGPT, etc."
                    value={heroHtml}
                    onChange={(e) => setHeroHtml(e.target.value)}
                    rows={2}
                    className="w-full px-3 py-2 rounded-lg bg-background text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-accent resize-none font-mono flex-1"
                  />
                  <button
                    onClick={handleHeroHtmlImport}
                    disabled={!heroHtml || heroHtmlLoading}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-accent text-accent-foreground hover:bg-accent/90 transition-colors text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed mt-auto"
                  >
                    {heroHtmlLoading ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <>
                        Go
                        <ArrowRight className="size-4" />
                      </>
                    )}
                  </button>
                </div>

                {/* 3. Upload file */}
                <div className="flex flex-col gap-2 rounded-xl bg-muted/50 p-4">
                  <div className="flex items-center gap-2 mb-1">
                    <Upload className="size-4 text-accent" />
                    <span className="text-sm font-medium">Upload file</span>
                  </div>
                  <div
                    className="flex-1 flex flex-col items-center justify-center rounded-lg border-2 border-dashed border-muted-foreground/20 hover:border-accent/50 hover:bg-accent/5 transition-colors cursor-pointer py-4"
                    onClick={() => document.getElementById('hero-file-upload')?.click()}
                  >
                    <Upload className="size-5 text-muted-foreground mb-1" />
                    <p className="text-xs text-muted-foreground">.html / .htm</p>
                  </div>
                  <button
                    onClick={() => document.getElementById('hero-file-upload')?.click()}
                    disabled={heroHtmlLoading}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-accent text-accent-foreground hover:bg-accent/90 transition-colors text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed mt-auto"
                  >
                    {heroHtmlLoading ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <>
                        Upload
                        <ArrowRight className="size-4" />
                      </>
                    )}
                  </button>
                </div>
                <input
                  id="hero-file-upload"
                  type="file"
                  accept=".html,.htm,text/html"
                  className="hidden"
                  onChange={handleHeroFileUpload}
                />
              </div>

              {/* Hidden import dialog for paste-to-import detection */}
              <ImportDialog
                open={showImportDialog}
                onOpenChange={setShowImportDialog}
                prefillHtml={prefillHtml}
                onImport={() => setPrefillHtml('')}
                hideTrigger
              />
            </div>

            {/* Right: Illustration */}
            <div className="relative hidden md:block">
              <div
                className="relative bg-card rounded-xl border shadow-lg overflow-hidden"
                style={{ borderColor: 'var(--border)' }}
              >
                <div
                  className="p-4 border-b bg-muted/30"
                  style={{ borderColor: 'var(--border)' }}
                >
                  <div className="flex items-center gap-2 mb-3">
                    <div className="size-6 rounded-full bg-[#d97757]" />
                    <span className="text-xs font-medium text-muted-foreground">Claude</span>
                  </div>
                  <div className="bg-muted rounded-lg p-3">
                    <code className="text-xs text-muted-foreground font-mono">
                      {'<html><head>...'}
                      <span className="animate-pulse">|</span>
                    </code>
                  </div>
                </div>

                <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-10">
                  <div className="size-10 rounded-full bg-accent text-accent-foreground flex items-center justify-center shadow-lg">
                    <ArrowRight className="size-5" />
                  </div>
                </div>

                <div className="p-4 bg-white">
                  <div className="flex items-center gap-2 mb-3">
                    <FileText className="size-4 text-accent" />
                    <span className="text-xs font-medium">My Document</span>
                  </div>
                  <div className="space-y-2">
                    <div className="h-4 bg-foreground/80 rounded w-3/4" />
                    <div className="h-3 bg-muted-foreground/30 rounded w-full" />
                    <div className="h-3 bg-muted-foreground/30 rounded w-5/6" />
                  </div>
                  <div className="mt-4 flex items-center gap-2">
                    <div className="flex -space-x-2">
                      <div className="size-6 rounded-full bg-blue-500 border-2 border-white flex items-center justify-center text-[10px] text-white font-medium">
                        A
                      </div>
                      <div className="size-6 rounded-full bg-green-500 border-2 border-white flex items-center justify-center text-[10px] text-white font-medium">
                        B
                      </div>
                    </div>
                    <span className="text-[10px] text-muted-foreground">2 collaborators</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="border-b" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto max-w-6xl px-8 py-16">
          <div className="grid md:grid-cols-3 gap-8 md:gap-12">
            <div>
              <div className="flex items-center gap-3 mb-4">
                <div className="size-8 rounded-full bg-accent/10 flex items-center justify-center text-sm font-semibold text-accent">
                  1
                </div>
                <h3 className="font-serif text-lg font-semibold">Generate HTML with any AI</h3>
              </div>
              <p className="text-muted-foreground text-sm leading-relaxed mb-4">
                Ask Claude, ChatGPT, or Gemini to make a webpage, report, resume,
                landing page, or anything else.
              </p>
              <button
                onClick={handleCopyPrompt}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-muted hover:bg-muted/80 transition-colors text-xs font-medium"
              >
                {copiedPrompt ? (
                  <>
                    <Check className="size-3 text-green-600" />
                    Copied!
                  </>
                ) : (
                  <>
                    <Copy className="size-3" />
                    Copy example prompt
                  </>
                )}
              </button>
            </div>

            <div>
              <div className="flex items-center gap-3 mb-4">
                <div className="size-8 rounded-full bg-accent/10 flex items-center justify-center text-sm font-semibold text-accent">
                  2
                </div>
                <h3 className="font-serif text-lg font-semibold">Import to this editor</h3>
              </div>
              <p className="text-muted-foreground text-sm leading-relaxed">
                Click Import HTML and paste your code, or upload an .html file. Your
                document is ready in seconds.
              </p>
            </div>

            <div>
              <div className="flex items-center gap-3 mb-4">
                <div className="size-8 rounded-full bg-accent/10 flex items-center justify-center text-sm font-semibold text-accent">
                  3
                </div>
                <h3 className="font-serif text-lg font-semibold">Edit and collaborate</h3>
              </div>
              <p className="text-muted-foreground text-sm leading-relaxed">
                Make changes, leave comments, share a link. Everyone sees updates
                live — just like Google Docs.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Reassurance Row */}
      <section className="border-b" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto max-w-6xl px-8 py-6">
          <div className="flex flex-wrap items-center justify-center gap-6 md:gap-12 text-sm text-muted-foreground">
            <div className="flex items-center gap-2">
              <Users className="size-4 text-accent" />
              <span>Real-time multiplayer cursors</span>
            </div>
            <div className="flex items-center gap-2">
              <MessageSquare className="size-4 text-accent" />
              <span>Comments and version history</span>
            </div>
            <div className="flex items-center gap-2">
              <Eye className="size-4 text-accent" />
              <span>No account required to view</span>
            </div>
          </div>
        </div>
      </section>
    </main>
  )
}
