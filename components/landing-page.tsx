'use client'

import { useEffect, useState, useCallback } from 'react'
import type React from 'react'
import dynamic from 'next/dynamic'
import {
  BookOpen,
  FileText,
  Sparkles,
  MessageSquare,
  Users,
  Eye,
  ArrowRight,
  Loader2,
  Link2,
  FileCode2,
  Upload,
  Presentation,
  Globe2,
  Terminal,
  Copy,
  Check,
  GraduationCap,
  Layers3,
  Video,
} from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { LandingPricing } from '@/components/pricing/landing-pricing'
import { AppNav } from '@/components/app-nav'
import { HtmlDocsLogo } from '@/components/html-docs-logo'
import { SiteFooter } from '@/components/site-footer'
import { importDocument, importFromLink } from '@/lib/actions/documents'
import {
  buildClipboardImportHtml,
  getClipboardImageFiles,
  looksLikeHtmlMarkup,
} from '@/lib/clipboard-import'
import {
  Carousel,
  CarouselContent,
  CarouselItem,
} from '@/components/ui/carousel'

const ImportDialog = dynamic(
  () => import('@/components/import-dialog').then((module) => module.ImportDialog),
  { ssr: false },
)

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
const WEB_PAGE_IMPORT_STEPS = [
  'Detected web page link.',
  'Fetching the page HTML.',
  'Importing editable regions.',
]

const LOGIN_FOR_AI_IMPORT_PATH = `/auth/login?redirect=${encodeURIComponent('/documents')}`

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

function detectLinkType(value: string): 'google-doc' | 'google-slides' | 'url' | null {
  if (isGoogleDocsUrl(value)) return 'google-doc'
  if (isGoogleSlidesUrl(value)) return 'google-slides'
  try {
    const parsed = new URL(value)
    return ['http:', 'https:'].includes(parsed.protocol) ? 'url' : null
  } catch {
    return null
  }
}

function getArtifactLabel(kind: 'google-doc' | 'google-slides' | 'url' | null): string {
  switch (kind) {
    case 'google-doc':
      return 'Google Doc'
    case 'google-slides':
      return 'Google Slides'
    case 'url':
      return 'web page'
    default:
      return 'link'
  }
}

/**
 * Marketing landing page shown to anonymous visitors. Authenticated users
 * are redirected server-side to /documents in app/page.tsx, so this
 * component never has to handle the signed-in state.
 */
export function LandingPage() {
  const router = useRouter()
  const [showImportDialog, setShowImportDialog] = useState(false)
  const [prefillHtml, setPrefillHtml] = useState('')
  const [showPasteToast, setShowPasteToast] = useState(false)
  const [heroHtml, setHeroHtml] = useState('')
  const [heroHtmlLoading, setHeroHtmlLoading] = useState(false)
  const [heroLinkUrl, setHeroLinkUrl] = useState('')
  const [heroLinkLoading, setHeroLinkLoading] = useState(false)
  const [heroLinkError, setHeroLinkError] = useState('')
  // "Copied" feedback for the hero's CLI-publish command.
  const [heroCmdCopied, setHeroCmdCopied] = useState(false)
  const [heroLinkStep, setHeroLinkStep] = useState(0)
  const [heroImportKind, setHeroImportKind] = useState<'google-doc' | 'google-slides' | 'url' | 'html' | 'upload' | null>(null)
  const detectedHeroLinkType = detectLinkType(heroLinkUrl)

  useEffect(() => {
    if (!heroLinkLoading) return

    const steps = heroImportKind === 'google-slides'
      ? GOOGLE_SLIDES_IMPORT_STEPS
      : heroImportKind === 'google-doc'
        ? GOOGLE_DOC_IMPORT_STEPS
        : WEB_PAGE_IMPORT_STEPS
    const interval = window.setInterval(() => {
      setHeroLinkStep((step) => Math.min(step + 1, steps.length - 1))
    }, 18_000)

    return () => window.clearInterval(interval)
  }, [heroLinkLoading, heroImportKind])

  const handleHeroLinkImport = useCallback(async () => {
    if (!heroLinkUrl) return
    const detectedType = detectLinkType(heroLinkUrl)
    if (!detectedType) {
      setHeroLinkError('Paste a Google Doc, Google Slides, or web page link.')
      return
    }

    if (detectedType === 'google-doc' || detectedType === 'google-slides') {
      window.location.href = LOGIN_FOR_AI_IMPORT_PATH
      return
    }

    setHeroLinkStep(0)
    setHeroLinkLoading(true)
    setHeroImportKind(detectedType)
    setHeroLinkError('')
    try {
      const result = await importFromLink(heroLinkUrl)
      if (!result.ok) throw new Error(result.error)
      localStorage.setItem('pendingClaimDocId', result.document.id)
      router.push(`/documents/${result.document.id}`)
    } catch (err) {
      const msg = err instanceof Error ? err.message : ''
      setHeroLinkError(msg || 'Unable to import this link.')
    } finally {
      setHeroLinkLoading(false)
      setHeroImportKind(null)
    }
  }, [heroLinkUrl, router])

  const handleHeroHtmlImport = useCallback(async () => {
    if (!heroHtml) return
    if (!looksLikeHtmlMarkup(heroHtml)) {
      window.location.href = LOGIN_FOR_AI_IMPORT_PATH
      return
    }

    setHeroHtmlLoading(true)
    setHeroImportKind('html')
    try {
      const doc = await importDocument(heroHtml, undefined, 'paste')
      localStorage.setItem('pendingClaimDocId', doc.id)
      router.push(`/documents/${doc.id}`)
    } catch (err) {
      console.error('Failed to import pasted document:', err)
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
        const doc = await importDocument(html, file.name.replace(/\.html?$/i, ''), 'upload')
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

  const handleHeroContentPaste = useCallback(async (e: React.ClipboardEvent<HTMLInputElement>) => {
    const imageFiles = getClipboardImageFiles(e.clipboardData)
    if (imageFiles.length === 0) return

    e.preventDefault()
    e.stopPropagation()
    try {
      const text = e.clipboardData.getData('text') || ''
      const content = await buildClipboardImportHtml(text, imageFiles)
      setHeroHtml((current) => [current.trim(), content].filter(Boolean).join('\n'))
    } catch (err) {
      console.error('Failed to read pasted image:', err)
    }
  }, [])

  // Paste-to-import detection
  useEffect(() => {
    const handlePaste = async (e: ClipboardEvent) => {
      const text = e.clipboardData?.getData('text') || ''
      const imageFiles = getClipboardImageFiles(e.clipboardData)
      if (
        imageFiles.length > 0 ||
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
        try {
          const content = imageFiles.length > 0
            ? await buildClipboardImportHtml(text, imageFiles)
            : text
          setPrefillHtml(content)
          setShowImportDialog(true)
          setShowPasteToast(true)
          setTimeout(() => setShowPasteToast(false), 3000)
        } catch (err) {
          console.error('Failed to read pasted image:', err)
        }
      }
    }

    document.addEventListener('paste', handlePaste)
    return () => document.removeEventListener('paste', handlePaste)
  }, [])

  const heroImportDialog = (() => {
    switch (heroImportKind) {
      case 'google-doc':
        return {
          title: 'Converting Google Doc',
          description: 'Detected Google Doc. AI conversion can take 2-5 minutes for larger docs.',
          status: GOOGLE_DOC_IMPORT_STEPS[heroLinkStep],
        }
      case 'google-slides':
        return {
          title: 'Converting Google Slides',
          description: 'Detected Google Slides. AI deck conversion can take 2-5 minutes for larger decks.',
          status: GOOGLE_SLIDES_IMPORT_STEPS[heroLinkStep],
        }
      case 'url':
        return {
          title: 'Importing web page',
          description: 'Detected web page. Fetching the page and preparing an editable HTML Doc.',
          status: WEB_PAGE_IMPORT_STEPS[heroLinkStep],
        }
      case 'html':
        return {
          title: 'Importing document',
          description: 'Turning pasted content into an editable collaborative document.',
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
      <AppNav />

      {/* Paste Toast */}
      {showPasteToast && (
        <div className="fixed top-4 right-4 z-50 bg-card border border-border shadow-lg rounded-lg px-4 py-3 flex items-center gap-3 animate-in slide-in-from-top-2">
          <div className="size-8 rounded-full bg-accent/10 flex items-center justify-center">
            <Sparkles className="size-4 text-accent" />
          </div>
          <p className="text-sm">Ready to import pasted content?</p>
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
        <div className="mx-auto max-w-6xl px-8 py-10 md:py-14">
          <div className="grid md:grid-cols-[0.9fr_1.1fr] gap-10 items-center">
            {/* Left: Copy + the terminal as the primary CTA. The CLI
                session is the product's brand gesture — publish, get a
                URL, update. The link input is the secondary path;
                document paste + .html upload tuck behind a disclosure. */}
            <div>
              <p className="eyebrow mb-3">Collaborative review for AI-generated HTML</p>
              <h1 className="font-serif text-4xl md:text-[2.65rem] font-semibold tracking-tight leading-[1.2] mb-5">
                Stop deploying every AI artifact.{' '}
                <mark className="bg-citron-mark px-1.5 text-foreground rounded-sm" style={{ boxDecorationBreak: 'clone', WebkitBoxDecorationBreak: 'clone' }}>Share it in 1 command.</mark>
              </h1>
              <p className="text-base leading-relaxed text-muted-foreground mb-6 max-w-lg">
                Publish HTML from Claude, Codex, ChatGPT, or Cursor as a live
                review link. Collect comments on the rendered page, keep every
                version, and let a human or agent revise the same URL.
              </p>

              <div className="space-y-3 max-w-lg">
                {/* Primary CTA — install the skill into an agent */}
                <div
                  className="rounded-xl p-4 font-mono text-xs leading-relaxed"
                  style={{ background: 'var(--code-bg)', color: 'var(--code-ink)' }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate">
                      <span className="opacity-50">$ </span>
                      npx @html-docs/cli install
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText('npx @html-docs/cli install')
                        setHeroCmdCopied(true)
                        setTimeout(() => setHeroCmdCopied(false), 1500)
                      }}
                      className="flex size-7 shrink-0 items-center justify-center rounded-md hover:bg-white/10"
                      title="Copy command"
                    >
                      {heroCmdCopied ? (
                        <Check className="size-3.5" style={{ color: 'var(--citron-mark)' }} />
                      ) : (
                        <Copy className="size-3.5 opacity-60" />
                      )}
                    </button>
                  </div>
                  <div className="opacity-60">→ configured claude-code, cursor, codex</div>
                </div>
                <div className="flex items-center gap-3 text-xs">
                  <span className="text-muted-foreground">
                    Or publish yourself: <code className="font-semibold" style={{ color: 'var(--foreground)' }}>npx @html-docs/cli publish page.html</code>
                  </span>
                  <Link href="/developers" className="shrink-0 font-medium text-accent hover:text-accent-deep hover:underline">
                    CLI &amp; API docs →
                  </Link>
                </div>

                {/* Secondary path — paste a link instead */}
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    {detectedHeroLinkType === 'google-slides' ? (
                      <Presentation className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                    ) : detectedHeroLinkType === 'google-doc' ? (
                      <FileText className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                    ) : (
                      <Link2 className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                    )}
                    <input
                      type="url"
                      placeholder="Or paste a Google Doc, Slides deck, or web page link"
                      value={heroLinkUrl}
                      onChange={(e) => {
                        setHeroLinkUrl(e.target.value)
                        setHeroLinkError('')
                      }}
                      onKeyDown={(e) => { if (e.key === 'Enter') handleHeroLinkImport() }}
                      className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-background border border-border text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-citron-signal"
                    />
                  </div>
                  <button
                    onClick={handleHeroLinkImport}
                    disabled={!heroLinkUrl || heroLinkLoading}
                    className="flex items-center gap-2 px-6 py-2.5 rounded-lg bg-accent text-accent-foreground hover:bg-accent-deep transition-colors text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
                  >
                    {heroLinkLoading ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <>
                        {detectedHeroLinkType === 'google-doc' || detectedHeroLinkType === 'google-slides'
                          ? 'Sign in'
                          : 'Convert'}
                        <ArrowRight className="size-4" />
                      </>
                    )}
                  </button>
                </div>
                {heroLinkUrl && detectedHeroLinkType && !heroLinkError && (
                  <p className="text-xs text-muted-foreground">
                    Detected {getArtifactLabel(detectedHeroLinkType)}.
                  </p>
                )}
                {heroLinkError && (
                  <p className="text-xs text-destructive">{heroLinkError}</p>
                )}

                {/* Disclosure for the secondary import paths. Native
                    <details> avoids extra state — most visitors never
                    open it, and the ones who do click once and keep
                    it open. Marker is hidden via the global CSS rule. */}
                <details className="group">
                  <summary className="cursor-pointer list-none text-xs text-muted-foreground hover:text-foreground transition-colors inline-flex items-center gap-1.5">
                    <ArrowRight className="size-3 transition-transform group-open:rotate-90" />
                    Have document text, HTML, or a .html file?
                  </summary>
                  <div className="mt-3 space-y-2.5 pl-4 border-l-2 border-border">
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <FileCode2 className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                        <input
                          type="text"
                          placeholder="Paste document text, images, or HTML"
                          value={heroHtml}
                          onChange={(e) => setHeroHtml(e.target.value)}
                          onPaste={handleHeroContentPaste}
                          className="w-full pl-10 pr-4 py-2 rounded-lg bg-muted/50 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-citron-signal font-mono"
                        />
                      </div>
                      <button
                        onClick={handleHeroHtmlImport}
                        disabled={!heroHtml || heroHtmlLoading}
                        className="flex items-center gap-2 px-4 py-2 rounded-lg border border-border bg-background hover:bg-muted/50 transition-colors text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {heroHtmlLoading ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : (
                          'Go'
                        )}
                      </button>
                    </div>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      Plain document text uses AI conversion and requires sign-in.
                      HTML, images, and .html files can be imported without an account.
                    </p>
                    <button
                      onClick={() => document.getElementById('hero-file-upload')?.click()}
                      disabled={heroHtmlLoading}
                      className="text-xs text-accent hover:text-accent-deep inline-flex items-center gap-1.5"
                    >
                      <Upload className="size-3.5" />
                      Or upload a .html file
                    </button>
                    <input
                      id="hero-file-upload"
                      type="file"
                      accept=".html,.htm,text/html"
                      className="hidden"
                      onChange={handleHeroFileUpload}
                    />
                  </div>
                </details>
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

            {/* Right: Editor mock. Renders like a real document with
                editable regions, a comment thread, and a named live
                cursor — the things people actually came to see. The
                "Live" pill in the top corner echoes the hosted-page
                badge from the dashboard. */}
            <div className="relative hidden md:block">
              {/* Brand mark — the terminal wordmark ($ html-docs with a
                  blinking caret), sized large to fill the space above the
                  mock and balance the tall hero headline in the left
                  column. */}
              <div className="flex justify-center items-center mb-8 min-h-[132px]">
                <HtmlDocsLogo variant="terminal" size="xl" />
              </div>
              <div
                className="relative bg-white rounded-xl border shadow-2xl overflow-hidden"
                style={{ borderColor: 'var(--border)' }}
              >
                {/* Window chrome — the URL is the information; status is
                    a dot + word, not a filled pill. */}
                <div
                  className="flex items-center gap-2 px-4 py-2.5 border-b bg-muted/40"
                  style={{ borderColor: 'var(--border)' }}
                >
                  <div className="flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
                    <Globe2 className="size-3" />
                    html-docs.com/site/q3-launch
                  </div>
                  <div className="ml-auto inline-flex items-center gap-1.5 font-mono text-[10px] text-muted-foreground">
                    <span className="size-1.5 rounded-full" style={{ background: 'var(--callout-green)' }} />
                    live
                  </div>
                </div>

                {/* Doc body — a real-looking document with
                    region outlines (the editor's hover affordance),
                    a comment thread popped on a paragraph, and a
                    named cursor sitting next to it. */}
                <div className="p-6 bg-white relative">
                  <div className="space-y-3">
                    <h3 className="font-serif text-lg font-semibold text-foreground rounded ring-1 ring-citron-signal/30 ring-offset-2 ring-offset-white px-1 -mx-1">
                      Q3 product launch
                    </h3>
                    <p className="text-xs text-foreground/80 leading-relaxed rounded px-1 -mx-1">
                      Ship the redesigned dashboard, publish at /site/&lt;slug&gt;, and roll
                      out inline comments to the beta cohort.
                    </p>
                    <p className="text-xs text-foreground/80 leading-relaxed rounded px-1 -mx-1 relative">
                      <span style={{ background: 'var(--citron-mark)' }}>Real-time collaboration</span> is the headline
                      feature — multiplayer cursors, live comments, no setup.
                      {/* Comment thread popout — anchored to the citron mark */}
                      <span className="absolute -right-3 top-full mt-2 w-48 rounded-lg border bg-card shadow-lg p-2.5 z-10" style={{ borderColor: 'var(--border)' }}>
                        <span className="flex items-center gap-1.5 mb-1">
                          <span className="size-4 rounded-full bg-primary flex items-center justify-center text-[8px] text-primary-foreground font-medium">A</span>
                          <span className="text-[10px] font-medium">Andrej</span>
                          <span className="text-[9px] text-muted-foreground">2m</span>
                        </span>
                        <span className="block text-[10px] text-foreground/80 leading-snug">
                          Love the &ldquo;no setup&rdquo; framing — keep it.
                        </span>
                      </span>
                    </p>
                    <p className="text-xs text-foreground/80 leading-relaxed rounded px-1 -mx-1 mt-12">
                      Target ship date: end of next sprint.
                    </p>
                  </div>

                  {/* Live cursor */}
                  <div className="absolute right-12 top-[88px] flex items-start gap-1 pointer-events-none">
                    <svg viewBox="0 0 16 16" className="size-3.5 text-primary fill-current rotate-12">
                      <path d="M2 2l5 12 2-5 5-2L2 2z" />
                    </svg>
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-medium text-primary-foreground bg-primary -ml-1 mt-3">
                      Andrej
                    </span>
                  </div>
                </div>

                {/* Footer: collaborators */}
                <div
                  className="flex items-center justify-between px-4 py-2.5 border-t bg-muted/30"
                  style={{ borderColor: 'var(--border)' }}
                >
                  <div className="flex items-center gap-2">
                    <div className="flex -space-x-2">
                      <div className="size-5 rounded-full bg-primary border-2 border-white flex items-center justify-center text-[9px] text-primary-foreground font-medium">A</div>
                      <div className="size-5 rounded-full bg-secondary border-2 border-white flex items-center justify-center text-[9px] text-secondary-foreground font-medium">B</div>
                      <div className="size-5 rounded-full border-2 border-white flex items-center justify-center text-[9px] font-medium" style={{ background: 'var(--citron-wash)', color: 'var(--foreground)' }}>M</div>
                    </div>
                    <span className="text-[10px] text-muted-foreground">3 editing now</span>
                  </div>
                  <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
                    <MessageSquare className="size-3" />
                    2 open comments
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* The product is more than a document host: one agent skill can turn
          source material into a page, a visual explainer, or a learning site. */}
      <section className="overflow-hidden border-b bg-[#11130f] text-white">
        <div className="mx-auto grid max-w-6xl gap-10 px-8 py-14 md:py-20 lg:grid-cols-[.9fr_1.1fr] lg:items-center">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.18em] text-[#d8ff45]">
              From source to understanding
            </p>
            <h2 className="mt-4 font-serif text-4xl font-semibold leading-[1.02] tracking-tight md:text-5xl">
              Beautiful pages and explanatory videos belong together.
            </h2>
            <p className="mt-5 max-w-xl leading-7 text-white/60">
              Give Codex or Claude a folder, codebase, website, PDF, document,
              or research topic. HTML Docs turns it into a private document,
              narrated HTML video, the combination, or a complete course.
            </p>
            <div className="mt-7 grid grid-cols-2 gap-2">
              {[
                [BookOpen, 'Document', 'Detailed reference'],
                [Video, 'Video', 'Visual mental model'],
                [Layers3, 'Doc + video', 'Best explanation'],
                [GraduationCap, 'Course', 'Lessons and checks'],
              ].map(([Icon, title, body]) => {
                const ModeIcon = Icon as typeof BookOpen
                return (
                  <div key={String(title)} className="rounded-xl border border-white/10 bg-white/[.04] p-4">
                    <ModeIcon className="size-4 text-[#d8ff45]" />
                    <p className="mt-3 text-sm font-semibold">{String(title)}</p>
                    <p className="mt-1 text-xs text-white/55">{String(body)}</p>
                  </div>
                )
              })}
            </div>
            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              <Link
                href="/agents"
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#d8ff45] px-5 py-3 text-sm font-bold text-[#11130f] hover:bg-[#e5ff7c]"
              >
                Use it with your agent <ArrowRight className="size-4" />
              </Link>
              <Link
                href="/showcase"
                className="inline-flex items-center justify-center rounded-lg border border-white/20 px-5 py-3 text-sm font-semibold hover:bg-white/10"
              >
                Watch real outputs
              </Link>
            </div>
          </div>
          <div className="overflow-hidden rounded-2xl border border-white/15 bg-black shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3 text-[10px] font-bold uppercase tracking-[.16em] text-white/55">
              <span>Source → course</span>
              <span className="text-[#d8ff45]">Live HTML + voice</span>
            </div>
            <video
              width={960}
              height={540}
              autoPlay
              muted
              loop
              playsInline
              preload="metadata"
              aria-label="A codebase becoming an explanatory HTML video and course"
              className="aspect-video w-full object-cover"
            >
              <source src="/showcase/code-course-loop.mp4" type="video/mp4" />
            </video>
          </div>
        </div>
      </section>

      {/* Agent path — the terminal isn't just for you. One skill install
          and a coding agent publishes, edits, and reviews docs itself. */}
      <section className="border-b" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto max-w-6xl px-8 py-10">
          <div
            className="flex flex-col gap-3 rounded-xl border bg-card p-5 sm:flex-row sm:items-center sm:justify-between"
            style={{ borderColor: 'var(--border)' }}
          >
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-accent/10">
                <Terminal className="size-4 text-accent" />
              </div>
              <div>
                <p className="eyebrow mb-0.5">For agents</p>
                <h3 className="font-serif text-lg font-semibold tracking-tight">
                  Your agent already knows how to use this.
                </h3>
                <p className="text-sm text-muted-foreground">
                  Claude Code or Codex can research and publish a document,
                  narrated video, or complete source-grounded course.
                </p>
              </div>
            </div>
            <Link
              href="/agents"
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-foreground transition-colors hover:bg-accent-deep"
            >
              See the agent workflow
              <ArrowRight className="size-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* Key takeaways */}
      <section className="border-b" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto max-w-6xl px-8 py-9">
          <p className="eyebrow mb-2">Key takeaways</p>
          <div className="grid gap-4 md:grid-cols-4">
            <TakeawayItem
              icon={<Users className="size-4" />}
              title="Collaborate live"
              body="Work with multiplayer cursors, comments, and version history."
            />
            <TakeawayItem
              icon={<MessageSquare className="size-4" />}
              title="Keep context"
              body="Turn messy artifacts into editable regions without losing discussion."
            />
            <TakeawayItem
              icon={<Eye className="size-4" />}
              title="Share broadly"
              body="Viewers can open shared pages without creating an account."
            />
            <TakeawayItem
              icon={<Globe2 className="size-4" />}
              title="Publish fast"
              body="Ship a public web page and keep editing from your library."
            />
          </div>
        </div>
      </section>

      {/* Testimonials */}
      <section className="border-b" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto max-w-6xl px-8 py-8 md:py-9">
          <div className="mb-4 flex max-w-none items-end justify-between gap-4">
            <div>
              <p className="eyebrow mb-2">Why HTML Docs</p>
              <h2 className="font-serif text-xl md:text-2xl font-semibold tracking-tight">
                HTML is becoming the format for AI work.
              </h2>
            </div>
          </div>
          <Carousel opts={{ align: 'start', loop: true }} className="relative">
            <CarouselContent>
              {/* Ryan Carson — prioritized first per request. */}
              <CarouselItem className="md:basis-1/2 lg:basis-1/3">
                <TestimonialCard
                  quote="Might be switching out my .md for .html. Makes so much sense once you think about it."
                  author="Ryan Carson"
                  role="4× founder"
                  detail="@ryancarson"
                  href="https://x.com/ryancarson/status/2052857429373673482"
                  avatarUrl="https://pbs.twimg.com/profile_images/2016785876261679104/LJFhaQ17_normal.jpg"
                />
              </CarouselItem>
              <CarouselItem className="md:basis-1/2 lg:basis-1/3">
                <TestimonialCard
                  quote="HTML is the new markdown. I've stopped writing markdown files for almost everything and switched to using Claude Code to generate HTML for me."
                  author="Thariq"
                  role="PM, Anthropic"
                  detail="@trq212"
                  href="https://x.com/trq212/status/2052809885763747935"
                  avatarUrl="https://pbs.twimg.com/profile_images/1976939058741039104/r3GgzqRh_normal.jpg"
                />
              </CarouselItem>
              <CarouselItem className="md:basis-1/2 lg:basis-1/3">
                <TestimonialCard
                  quote="Hot tip: ask for HTML. It gives models far more flexibility for graphics, layout, and even interactivity than markdown."
                  author="Andrej Karpathy"
                  role="ex-OpenAI, ex-Tesla AI"
                  detail="@karpathy"
                  href="https://x.com/karpathy/status/2053872850101285137"
                  avatarUrl="https://pbs.twimg.com/profile_images/1296667294148382721/9Pr6XrPB_normal.jpg"
                />
              </CarouselItem>
            </CarouselContent>
          </Carousel>
        </div>
      </section>

      <section className="border-b" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto max-w-6xl px-8 py-10">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
            <div>
              <p className="eyebrow mb-2">Practical guides</p>
              <h2 className="font-serif text-2xl font-semibold tracking-tight">
                From generated HTML to a reviewed artifact.
              </h2>
            </div>
            <Link href="/guides" className="text-sm font-semibold text-accent hover:text-accent-deep">
              Browse all guides →
            </Link>
          </div>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ['host-ai-generated-html', 'Host AI-generated HTML'],
              ['share-claude-html', 'Share Claude HTML'],
              ['review-html-with-comments', 'Review HTML with comments'],
              ['publish-html-command-line', 'Publish from the command line'],
            ].map(([slug, title]) => (
              <Link
                key={slug}
                href={`/guides/${slug}`}
                className="group rounded-xl border border-border bg-card p-4 hover:border-accent"
              >
                <h3 className="text-sm font-semibold group-hover:text-accent">{title}</h3>
                <p className="mt-2 text-xs leading-5 text-muted-foreground">
                  A workflow-first guide with comparisons and practical answers.
                </p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing preview — compact tier summary linking to /pricing. */}
      <LandingPricing />

      <SiteFooter />
    </main>
  )
}

function TakeawayItem({
  icon,
  title,
  body,
}: {
  icon: React.ReactNode
  title: string
  body: string
}) {
  return (
    <div className="rounded-lg border bg-card/70 p-4" style={{ borderColor: 'var(--border)' }}>
      <div className="mb-3 flex size-8 items-center justify-center rounded-md bg-accent/10 text-accent">
        {icon}
      </div>
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{body}</p>
    </div>
  )
}

function TestimonialCard({
  quote,
  author,
  role,
  detail,
  href,
  avatarUrl,
}: {
  quote: string
  author: string
  /** Short credibility line (e.g. "PM, Anthropic"). Rendered between
   *  the author name and the @handle so visitors see who's vouching
   *  before they see the handle. Optional. */
  role?: string
  detail: string
  href?: string
  /** Twitter CDN URL (https://pbs.twimg.com/profile_images/...). When
   *  omitted, the card falls back to colored initials so we can ship a
   *  testimonial without scraping the avatar first. */
  avatarUrl?: string
}) {
  const initials = author
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
  return (
    <figure className="flex h-full flex-col rounded-lg border bg-card p-4" style={{ borderColor: 'var(--border)' }}>
      <blockquote className="font-serif text-base leading-snug text-foreground">
        &ldquo;{quote}&rdquo;
      </blockquote>
      <figcaption className="mt-4 flex items-center justify-between gap-3 text-xs">
        <span className="flex min-w-0 items-center gap-2.5">
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt=""
              className="size-8 shrink-0 rounded-full bg-muted object-cover"
              loading="lazy"
            />
          ) : (
            <span className="size-8 shrink-0 rounded-full bg-accent/15 text-accent text-[11px] font-semibold flex items-center justify-center">
              {initials}
            </span>
          )}
          <span className="min-w-0">
            <span className="block truncate font-medium text-foreground">{author}</span>
            <span className="block truncate text-muted-foreground">
              {role ? (
                <>
                  <span className="text-foreground/70">{role}</span>
                  <span className="mx-1">·</span>
                  {detail}
                </>
              ) : (
                detail
              )}
            </span>
          </span>
        </span>
        {href && (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="shrink-0 text-xs font-medium text-accent hover:text-accent-deep"
          >
            View on X
          </a>
        )}
      </figcaption>
    </figure>
  )
}
