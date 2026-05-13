'use client'

import { useEffect, useState, useCallback } from 'react'
import {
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
} from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ImportDialog } from '@/components/import-dialog'
import { UserMenu } from '@/components/user-menu'
import { importDocument, importFromLink } from '@/lib/actions/documents'
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from '@/components/ui/carousel'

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
  const [heroLinkStep, setHeroLinkStep] = useState(0)
  const [heroImportKind, setHeroImportKind] = useState<'google-doc' | 'google-slides' | 'url' | 'html' | 'upload' | null>(null)
  const detectedHeroLinkType = detectLinkType(heroLinkUrl)

  useEffect(() => {
    if (!heroLinkLoading) return

    setHeroLinkStep(0)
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
        <div className="mx-auto max-w-6xl px-8 py-2.5 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2">
            <FileText className="size-5 text-accent" />
            <span className="font-semibold">HTML Docs</span>
          </Link>
          <nav className="flex items-center gap-4">
            <Link
              href="/learn"
              className="rounded-md px-2.5 py-1.5 text-sm font-medium text-accent transition-colors hover:bg-accent/10 hover:text-accent-deep"
            >
              Learn
            </Link>
            <UserMenu />
          </nav>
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
        <div className="mx-auto max-w-6xl px-8 py-8 md:py-9">
          <div className="grid md:grid-cols-[0.9fr_1.1fr] gap-10 items-stretch">
            {/* Left: Copy */}
            <div>
              <p className="eyebrow mb-3">AI ARTIFACTS, DOCS, AND DECKS, MADE COLLABORATIVE</p>
              <h1 className="font-serif text-4xl md:text-[2.65rem] font-semibold tracking-tight leading-[1.05] mb-5">
                Turn Google Docs, Slides, and AI artifacts into beautiful HTML.
              </h1>
              <p className="text-base leading-relaxed text-muted-foreground mb-5 max-w-lg">
                Paste a shared Google Doc or Slides deck, AI-generated HTML, or
                any web page. Get a polished editable doc you can comment on,
                edit live with your team, share, and publish as a website.
              </p>
              <div className="mb-5 grid max-w-lg grid-cols-2 gap-2 text-xs text-foreground/80">
                <div className="flex items-center gap-2 rounded-md border bg-background px-2.5 py-1.5" style={{ borderColor: 'var(--border)' }}>
                  <MessageSquare className="size-3.5 text-accent" />
                  <span>Inline comments</span>
                </div>
                <div className="flex items-center gap-2 rounded-md border bg-background px-2.5 py-1.5" style={{ borderColor: 'var(--border)' }}>
                  <Users className="size-3.5 text-accent" />
                  <span>Live group editing</span>
                </div>
                <div className="flex items-center gap-2 rounded-md border bg-background px-2.5 py-1.5" style={{ borderColor: 'var(--border)' }}>
                  <Link2 className="size-3.5 text-accent" />
                  <span>Shareable links</span>
                </div>
                <div className="flex items-center gap-2 rounded-md border bg-background px-2.5 py-1.5" style={{ borderColor: 'var(--border)' }}>
                  <Globe2 className="size-3.5 text-accent" />
                  <span>Publish website</span>
                </div>
              </div>
              <div className="space-y-2.5 max-w-lg">
                {/* 1. Link */}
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
                      placeholder="Paste a Google Doc, Slides deck, or web page link"
                      value={heroLinkUrl}
                      onChange={(e) => {
                        setHeroLinkUrl(e.target.value)
                        setHeroLinkError('')
                      }}
                      onKeyDown={(e) => { if (e.key === 'Enter') handleHeroLinkImport() }}
                      className="w-full pl-10 pr-4 py-2 rounded-lg bg-muted/50 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-accent"
                    />
                  </div>
                  <button
                    onClick={handleHeroLinkImport}
                    disabled={!heroLinkUrl || heroLinkLoading}
                    className="flex items-center gap-2 px-5 py-2 rounded-lg bg-accent text-accent-foreground hover:bg-accent/90 transition-colors text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {heroLinkLoading ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <>
                        Go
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

                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  <div className="flex-1 h-px bg-border" />
                  <span>or</span>
                  <div className="flex-1 h-px bg-border" />
                </div>

                {/* 2. Paste HTML — same height as URL input */}
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <FileCode2 className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                    <input
                      type="text"
                      placeholder="Paste HTML code from Claude, ChatGPT, etc."
                      value={heroHtml}
                      onChange={(e) => setHeroHtml(e.target.value)}
                      className="w-full pl-10 pr-4 py-2 rounded-lg bg-muted/50 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-accent font-mono"
                    />
                  </div>
                  <button
                    onClick={handleHeroHtmlImport}
                    disabled={!heroHtml || heroHtmlLoading}
                    className="flex items-center gap-2 px-5 py-2 rounded-lg bg-accent text-accent-foreground hover:bg-accent/90 transition-colors text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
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

                {/* 3. Upload file — colored button */}
                <button
                  onClick={() => document.getElementById('hero-file-upload')?.click()}
                  disabled={heroHtmlLoading}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-accent text-accent-foreground hover:bg-accent/90 transition-colors text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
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
            <div className="relative hidden md:flex md:flex-col">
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
                  <div className="size-9 rounded-full bg-accent text-accent-foreground flex items-center justify-center shadow-lg">
                    <ArrowRight className="size-4" />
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
              <div className="mt-auto grid gap-2.5 pt-5">
                <HeroStep
                  number="1"
                  title="Start with docs, decks, or AI artifacts"
                  body="Paste a shared Google file, import a web page, paste HTML, or upload an .html file."
                />
                <HeroStep
                  number="2"
                  title="Convert to beautiful HTML"
                  body="AI styling turns Google Docs and Slides into polished editable regions."
                />
                <HeroStep
                  number="3"
                  title="Edit, share, and publish"
                  body="Collaborate with comments and live edits, then publish as a public website."
                />
              </div>
            </div>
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
              <CarouselItem className="md:basis-1/2 lg:basis-1/3">
                <TestimonialCard
                  quote="HTML is the new markdown. I've stopped writing markdown files for almost everything and switched to using Claude Code to generate HTML for me."
                  author="Thariq"
                  detail="@trq212"
                  href="https://x.com/trq212/status/2052809885763747935"
                  avatarUrl="https://pbs.twimg.com/profile_images/1976939058741039104/r3GgzqRh_normal.jpg"
                />
              </CarouselItem>
              <CarouselItem className="md:basis-1/2 lg:basis-1/3">
                <TestimonialCard
                  quote="Hot tip: ask for HTML. It gives models far more flexibility for graphics, layout, and even interactivity than markdown."
                  author="Andrej Karpathy"
                  detail="@karpathy"
                  href="https://x.com/karpathy/status/2053872850101285137"
                  avatarUrl="https://pbs.twimg.com/profile_images/1296667294148382721/9Pr6XrPB_normal.jpg"
                />
              </CarouselItem>
              <CarouselItem className="md:basis-1/2 lg:basis-1/3">
                <TestimonialCard
                  quote="oh yeah!"
                  author="Marc Andreessen"
                  detail="@pmarca"
                  href="https://x.com/pmarca/status/2053337706110066813"
                  avatarUrl="https://pbs.twimg.com/profile_images/1820716712234303489/9GpKDZjq_normal.jpg"
                />
              </CarouselItem>
            </CarouselContent>
            <CarouselPrevious className="-top-10 right-10 left-auto translate-y-0" />
            <CarouselNext className="-top-10 right-0 left-auto translate-y-0" />
          </Carousel>
        </div>
      </section>

      {/* Reassurance Row */}
      <section className="border-b" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto max-w-6xl px-8 py-7">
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
            <div className="flex items-center gap-2">
              <Globe2 className="size-4 text-accent" />
              <span>Publish as a public website</span>
            </div>
          </div>
        </div>
      </section>
    </main>
  )
}

function TestimonialCard({
  quote,
  author,
  detail,
  href,
  avatarUrl,
}: {
  quote: string
  author: string
  detail: string
  href?: string
  avatarUrl: string
}) {
  return (
    <figure className="flex h-full flex-col rounded-lg border bg-card p-4" style={{ borderColor: 'var(--border)' }}>
      <blockquote className="font-serif text-base leading-snug text-foreground">
        &ldquo;{quote}&rdquo;
      </blockquote>
      <figcaption className="mt-4 flex items-center justify-between gap-3 text-xs">
        <span className="flex min-w-0 items-center gap-2.5">
          <img
            src={avatarUrl}
            alt=""
            className="size-8 shrink-0 rounded-full bg-muted object-cover"
            loading="lazy"
          />
          <span className="min-w-0">
            <span className="block truncate font-medium text-foreground">{author}</span>
            <span className="block truncate text-muted-foreground">{detail}</span>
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

function HeroStep({
  number,
  title,
  body,
}: {
  number: string
  title: string
  body: string
}) {
  return (
    <div className="flex gap-3 rounded-lg border bg-card/70 p-3" style={{ borderColor: 'var(--border)' }}>
      <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent/10 text-xs font-semibold text-accent">
        {number}
      </div>
      <div className="min-w-0">
        <h3 className="text-sm font-medium text-foreground">{title}</h3>
        <p className="mt-1 text-xs leading-snug text-muted-foreground">{body}</p>
      </div>
    </div>
  )
}
