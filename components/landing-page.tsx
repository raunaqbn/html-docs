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
  Presentation,
} from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ImportDialog } from '@/components/import-dialog'
import { UserMenu } from '@/components/user-menu'
import { importDocument, importGoogleDoc, importGoogleSlides } from '@/lib/actions/documents'

// Example prompt for users to copy.
const EXAMPLE_PROMPT = `Generate a complete HTML document for [your topic]. Use inline CSS only, no external dependencies. Make it self-contained and ready to render.`
const GOOGLE_DOC_IMPORT_STEPS = [
  'Exporting the shared Google Doc.',
  'Cleaning the document structure.',
  'Redesigning it into a polished HTML Doc. This can take 2-5 minutes.',
  'Importing editable regions.',
]
const GOOGLE_SLIDES_IMPORT_STEPS = [
  'Exporting the shared Google Slides deck.',
  'Extracting the slide text and deck sequence.',
  'Redesigning it into a polished HTML Doc. This can take 2-5 minutes.',
  'Importing editable regions.',
]

function isGoogleDocsUrl(value: string): boolean {
  try {
    const parsed = new URL(value)
    return parsed.hostname === 'docs.google.com' && /^\/document\/d\/[^/]+/.test(parsed.pathname)
  } catch {
    return false
  }
}

function isGoogleSlidesUrl(value: string): boolean {
  try {
    const parsed = new URL(value)
    return parsed.hostname === 'docs.google.com' && /^\/presentation\/d\/[^/]+/.test(parsed.pathname)
  } catch {
    return false
  }
}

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
  const [heroGoogleDocUrl, setHeroGoogleDocUrl] = useState('')
  const [heroGoogleDocLoading, setHeroGoogleDocLoading] = useState(false)
  const [heroGoogleDocError, setHeroGoogleDocError] = useState('')
  const [heroGoogleDocStep, setHeroGoogleDocStep] = useState(0)
  const [heroImportKind, setHeroImportKind] = useState<'google-doc' | 'google-slides' | 'url' | 'html' | 'upload' | null>(null)

  useEffect(() => {
    if (!heroGoogleDocLoading) return

    setHeroGoogleDocStep(0)
    const steps = heroImportKind === 'google-slides' ? GOOGLE_SLIDES_IMPORT_STEPS : GOOGLE_DOC_IMPORT_STEPS
    const interval = window.setInterval(() => {
      setHeroGoogleDocStep((step) => Math.min(step + 1, steps.length - 1))
    }, 18_000)

    return () => window.clearInterval(interval)
  }, [heroGoogleDocLoading, heroImportKind])

  const handleHeroGoogleDocImport = useCallback(async () => {
    if (!heroGoogleDocUrl) return
    const isDoc = isGoogleDocsUrl(heroGoogleDocUrl)
    const isSlides = isGoogleSlidesUrl(heroGoogleDocUrl)
    if (!isDoc && !isSlides) {
      setHeroGoogleDocError('Paste a Google Docs or Google Slides link.')
      return
    }

    setHeroGoogleDocLoading(true)
    setHeroImportKind(isSlides ? 'google-slides' : 'google-doc')
    setHeroGoogleDocError('')
    try {
      const result = isSlides
        ? await importGoogleSlides(heroGoogleDocUrl)
        : await importGoogleDoc(heroGoogleDocUrl)
      if (!result.ok) throw new Error(result.error)
      localStorage.setItem('pendingClaimDocId', result.document.id)
      router.push(`/documents/${result.document.id}`)
    } catch (err) {
      const msg = err instanceof Error ? err.message : ''
      setHeroGoogleDocError(msg || 'Unable to convert this Google Doc.')
    } finally {
      setHeroGoogleDocLoading(false)
      setHeroImportKind(null)
    }
  }, [heroGoogleDocUrl, router])

  const handleHeroImport = useCallback(async () => {
    if (!heroUrl) return
    setHeroUrlLoading(true)
    setHeroImportKind('url')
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
      router.push(`/documents/${doc.id}`)
    } catch (err) {
      const msg = err instanceof Error ? err.message : ''
      setHeroUrlError(msg || 'Unable to fetch this URL. Try uploading or pasting HTML instead.')
    } finally {
      setHeroUrlLoading(false)
      setHeroImportKind(null)
    }
  }, [heroUrl, router])

  const handleHeroHtmlImport = useCallback(async () => {
    if (!heroHtml) return
    setHeroHtmlLoading(true)
    setHeroImportKind('html')
    try {
      const doc = await importDocument(heroHtml)
      localStorage.setItem('pendingClaimDocId', doc.id)
      router.push(`/documents/${doc.id}`)
    } catch (err) {
      console.error('Failed to import HTML:', err)
    } finally {
      setHeroHtmlLoading(false)
      setHeroImportKind(null)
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
      setHeroImportKind('upload')
      try {
        const doc = await importDocument(html, file.name.replace(/\.html?$/i, ''))
        localStorage.setItem('pendingClaimDocId', doc.id)
        router.push(`/documents/${doc.id}`)
      } catch (err) {
        console.error('Failed to import file:', err)
      } finally {
        setHeroHtmlLoading(false)
        setHeroImportKind(null)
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

  const heroImportDialog = (() => {
    switch (heroImportKind) {
      case 'google-doc':
        return {
          title: 'Converting Google Doc',
          description: 'AI document conversion can take 2-5 minutes for larger docs.',
          status: GOOGLE_DOC_IMPORT_STEPS[heroGoogleDocStep],
        }
      case 'google-slides':
        return {
          title: 'Converting Google Slides',
          description: 'AI deck conversion can take 2-5 minutes for larger decks.',
          status: GOOGLE_SLIDES_IMPORT_STEPS[heroGoogleDocStep],
        }
      case 'url':
        return {
          title: 'Importing web page',
          description: 'Fetching the page and preparing an editable HTML Doc.',
          status: 'Resolving assets, cleaning the HTML, and creating editable regions.',
        }
      case 'html':
        return {
          title: 'Importing HTML',
          description: 'Turning pasted HTML into an editable collaborative document.',
          status: 'Parsing the document and creating editable regions.',
        }
      case 'upload':
        return {
          title: 'Importing uploaded file',
          description: 'Reading the file and preparing your editable HTML Doc.',
          status: 'Parsing the HTML file and creating editable regions.',
        }
      default:
        return null
    }
  })()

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

      {heroImportDialog && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/45 px-4 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="hero-import-title"
            className="w-full max-w-md rounded-2xl border bg-background p-6 shadow-2xl"
            style={{ borderColor: 'var(--border)' }}
          >
            <div className="flex items-start gap-4">
              <div className="mt-0.5 flex size-11 shrink-0 items-center justify-center rounded-full bg-accent/10">
                <Loader2 className="size-6 animate-spin text-accent" />
              </div>
              <div className="min-w-0 space-y-3">
                <div>
                  <h2 id="hero-import-title" className="text-lg font-semibold">
                    {heroImportDialog.title}
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {heroImportDialog.description}
                  </p>
                </div>
                <div className="rounded-lg bg-muted/50 px-3 py-2">
                  <p className="text-sm text-foreground">{heroImportDialog.status}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Hero Section */}
      <section className="border-b" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto max-w-6xl px-8 py-16 md:py-24">
          <div className="grid md:grid-cols-2 gap-12 items-center">
            {/* Left: Copy */}
            <div>
              <p className="eyebrow mb-4">AI ARTIFACTS, DOCS, AND DECKS, MADE COLLABORATIVE</p>
              <h1 className="font-serif text-4xl md:text-5xl font-semibold tracking-tight leading-[1.1] mb-6">
                Turn Google Docs, Slides, and AI artifacts into beautiful HTML.
              </h1>
              <p className="text-lg text-muted-foreground mb-8 max-w-lg">
                Paste a shared Google Doc or Slides deck, AI-generated HTML, or
                any web page. Get a polished editable doc you can comment on, share, and
                update with your team.
              </p>
              <div className="space-y-3 max-w-lg">
                {/* 1. Google Doc / Slides */}
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    {isGoogleSlidesUrl(heroGoogleDocUrl) ? (
                      <Presentation className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                    ) : (
                      <FileText className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                    )}
                    <input
                      type="url"
                      placeholder="Paste a Google Doc or Slides link to convert"
                      value={heroGoogleDocUrl}
                      onChange={(e) => {
                        setHeroGoogleDocUrl(e.target.value)
                        setHeroGoogleDocError('')
                      }}
                      onKeyDown={(e) => { if (e.key === 'Enter') handleHeroGoogleDocImport() }}
                      className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-muted/50 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-accent"
                    />
                  </div>
                  <button
                    onClick={handleHeroGoogleDocImport}
                    disabled={!heroGoogleDocUrl || heroGoogleDocLoading}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-accent text-accent-foreground hover:bg-accent/90 transition-colors text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {heroGoogleDocLoading ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <>
                        Convert
                        <ArrowRight className="size-4" />
                      </>
                    )}
                  </button>
                </div>
                {heroGoogleDocError && (
                  <p className="text-xs text-destructive">{heroGoogleDocError}</p>
                )}

                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  <div className="flex-1 h-px bg-border" />
                  <span>or</span>
                  <div className="flex-1 h-px bg-border" />
                </div>

                {/* 2. Paste URL */}
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Link2 className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                    <input
                      type="url"
                      placeholder="Paste any URL to start editing"
                      value={heroUrl}
                      onChange={(e) => { setHeroUrl(e.target.value); setHeroUrlError('') }}
                      onKeyDown={(e) => { if (e.key === 'Enter') handleHeroImport() }}
                      className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-muted/50 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-accent"
                    />
                  </div>
                  <button
                    onClick={handleHeroImport}
                    disabled={!heroUrl || heroUrlLoading}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-accent text-accent-foreground hover:bg-accent/90 transition-colors text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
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
                {heroUrlError && (
                  <p className="text-xs text-destructive">{heroUrlError}</p>
                )}

                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  <div className="flex-1 h-px bg-border" />
                  <span>or</span>
                  <div className="flex-1 h-px bg-border" />
                </div>

                {/* 3. Paste HTML — same height as URL input */}
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <FileCode2 className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                    <input
                      type="text"
                      placeholder="Paste HTML code from Claude, ChatGPT, etc."
                      value={heroHtml}
                      onChange={(e) => setHeroHtml(e.target.value)}
                      className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-muted/50 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-accent font-mono"
                    />
                  </div>
                  <button
                    onClick={handleHeroHtmlImport}
                    disabled={!heroHtml || heroHtmlLoading}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-accent text-accent-foreground hover:bg-accent/90 transition-colors text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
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

                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  <div className="flex-1 h-px bg-border" />
                  <span>or</span>
                  <div className="flex-1 h-px bg-border" />
                </div>

                {/* 4. Upload file — colored button */}
                <button
                  onClick={() => document.getElementById('hero-file-upload')?.click()}
                  disabled={heroHtmlLoading}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-accent text-accent-foreground hover:bg-accent/90 transition-colors text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {heroHtmlLoading ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <>
                      <Upload className="size-4" />
                      Upload .html file
                    </>
                  )}
                </button>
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
                    <span className="text-xs font-medium text-muted-foreground">Google Docs / Slides</span>
                  </div>
                  <div className="bg-muted rounded-lg p-3">
                    <code className="text-xs text-muted-foreground font-mono">
                      {'Product plan, meeting notes, slide deck...'}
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
                    <span className="text-xs font-medium">Beautiful HTML Doc</span>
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
                <h3 className="font-serif text-lg font-semibold">Start with docs, decks, or AI artifacts</h3>
              </div>
              <p className="text-muted-foreground text-sm leading-relaxed mb-4">
                Paste a shared Google Doc or Slides deck, import a web page, or
                bring in an HTML artifact from Claude, ChatGPT, Gemini, or anything else.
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
                <h3 className="font-serif text-lg font-semibold">Convert to beautiful HTML</h3>
              </div>
              <p className="text-muted-foreground text-sm leading-relaxed">
                Convert Google Docs or Slides with AI styling, paste HTML,
                import a URL, or upload an .html file. The result becomes editable regions.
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
