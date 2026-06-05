'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  ArrowRight,
  ExternalLink,
  FileText,
  Sparkles,
  Upload,
  PenLine,
  MessageSquare,
  Type,
  Heading1,
  Image,
  List,
  Quote,
  Globe,
} from 'lucide-react'
import { ImportDialog } from '@/components/import-dialog'
import { UserMenu } from '@/components/user-menu'
import { MobileNav } from '@/components/mobile-nav'
import { useAuth } from '@/lib/auth-context'
import { getDemoDocUrl } from '@/lib/share-url'

const NAV_LINK =
  'hidden sm:inline-flex rounded-md px-2.5 py-1.5 text-sm font-medium text-accent transition-colors hover:bg-accent/10 hover:text-accent-deep'
const NAV_LINK_ACTIVE =
  'hidden sm:inline-flex rounded-md px-2.5 py-1.5 text-sm font-medium text-accent bg-accent/10 transition-colors hover:text-accent-deep'

export function LearnContent() {
  const { user } = useAuth()
  const router = useRouter()
  const [importOpen, setImportOpen] = useState(false)
  const demoUrl = getDemoDocUrl()

  function handleImportComplete() {
    router.refresh()
  }

  const libraryHref = user ? '/documents' : '/auth/sign-up'

  return (
    <main className="min-h-screen bg-background">
      {/* Header */}
      <header
        className="sticky top-0 z-40 border-b bg-background/95 shadow-sm backdrop-blur supports-[backdrop-filter]:bg-background/85"
        style={{ borderColor: 'var(--border)' }}
      >
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3 sm:px-8 sm:py-4">
          <div className="flex items-center gap-2 min-w-0">
            <MobileNav />
            <Link href="/" className="flex min-w-0 items-center gap-2">
              <FileText className="size-5 shrink-0 text-accent" />
              <span className="truncate font-semibold">HTML Docs</span>
            </Link>
          </div>
          <nav className="flex shrink-0 items-center gap-1 sm:gap-4">
            <Link href="/learn" className={NAV_LINK_ACTIVE} aria-current="page">
              For humans
            </Link>
            <Link href="/agents" className={NAV_LINK}>
              For agents
            </Link>
            <Link href="/convert" className={NAV_LINK}>
              Convert
            </Link>
            <Link href="/artifacts" className={NAV_LINK}>
              Artifacts
            </Link>
            <Link href="/developers" className={NAV_LINK}>
              Developers
            </Link>
            {user ? (
              <>
                <Link href="/documents" className={NAV_LINK}>
                  Library
                </Link>
                <UserMenu />
              </>
            ) : (
              <Link href="/auth/login" className={NAV_LINK}>
                Sign in
              </Link>
            )}
          </nav>
        </div>
      </header>

      {/* Hero */}
      <section className="border-b" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto max-w-6xl px-8 py-12">
          <p className="eyebrow mb-2">For humans</p>
          <h1 className="mb-4 font-serif text-3xl font-semibold leading-[1.05] tracking-tight md:text-5xl">
            Create docs your way.
          </h1>
          <p className="max-w-2xl text-base text-muted-foreground">
            Generate with AI, import from anywhere, or start blank. Pick your path.
          </p>
        </div>
      </section>

      {/* Journey cards */}
      <section className="mx-auto max-w-[820px] space-y-6 px-6 py-12 sm:px-8">

        {/* ── 1. Generate with AI ────────────────────────────────── */}
        <div
          className="overflow-hidden rounded-2xl border bg-card shadow-sm"
          style={{ borderColor: 'var(--border)' }}
        >
          <div className="p-6 pb-0">
            <div className="mb-4 flex items-center gap-4">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent font-serif text-sm font-bold text-accent-foreground">
                1
              </div>
              <div>
                <h2 className="font-serif text-xl font-semibold tracking-tight">
                  Generate with AI
                </h2>
                <p className="text-sm text-muted-foreground">
                  Describe what you want. AI writes it.
                </p>
              </div>
            </div>
          </div>

          {/* Mockup */}
          <div className="mx-6 mb-5 overflow-hidden rounded-xl border" style={{ borderColor: 'var(--border)', background: 'var(--muted)' }}>
            <div className="flex items-center gap-2 border-b px-4 py-2.5" style={{ borderColor: 'var(--border)' }}>
              <Sparkles className="size-3.5 text-accent" />
              <span className="text-[11px] font-semibold text-accent">AI Generate</span>
            </div>
            <div className="p-4">
              <div className="mb-3 rounded-lg border bg-background px-3 py-2.5" style={{ borderColor: 'var(--border)' }}>
                <p className="text-[12px] text-muted-foreground italic">
                  &ldquo;A project proposal for a mobile app that helps people find dog-friendly restaurants. Include executive summary, market analysis, and timeline.&rdquo;
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="h-1 flex-1 rounded-full bg-accent/20">
                  <div className="h-1 w-3/4 rounded-full bg-accent" />
                </div>
                <span className="text-[10px] font-medium text-accent">Generating...</span>
              </div>
            </div>
          </div>

          <div className="px-6 pb-6">
            <ol className="mb-5 space-y-2">
              <Step n={1}>Click <strong>Create</strong> in your library.</Step>
              <Step n={2}>Choose <strong>Generate with AI</strong>.</Step>
              <Step n={3}>Describe your doc in plain English.</Step>
              <Step n={4}>Edit, publish, or share.</Step>
            </ol>
            <Link
              href={libraryHref}
              className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-foreground transition-colors hover:bg-accent-deep"
            >
              <Sparkles className="size-4" />
              Try it
            </Link>
          </div>
        </div>

        {/* ── 2. Import from anywhere ────────────────────────────── */}
        <div
          className="overflow-hidden rounded-2xl border bg-card shadow-sm"
          style={{ borderColor: 'var(--border)' }}
        >
          <div className="p-6 pb-0">
            <div className="mb-4 flex items-center gap-4">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent font-serif text-sm font-bold text-accent-foreground">
                2
              </div>
              <div>
                <h2 className="font-serif text-xl font-semibold tracking-tight">
                  Import from anywhere
                </h2>
                <p className="text-sm text-muted-foreground">
                  Paste a link or upload a file. We convert it.
                </p>
              </div>
            </div>
          </div>

          {/* Mockup */}
          <div className="mx-6 mb-5 overflow-hidden rounded-xl border" style={{ borderColor: 'var(--border)', background: 'var(--muted)' }}>
            <div className="flex items-center gap-2 border-b px-4 py-2.5" style={{ borderColor: 'var(--border)' }}>
              <Upload className="size-3.5 text-accent" />
              <span className="text-[11px] font-semibold text-accent">Import</span>
            </div>
            <div className="space-y-2 p-4">
              {[
                { label: 'Google Doc', example: 'docs.google.com/d/1xR3k...', icon: '📄' },
                { label: 'Web page', example: 'https://blog.example.com/my-post', icon: '🌐' },
                { label: 'Upload file', example: 'report.pdf, notes.html, draft.txt', icon: '📎' },
              ].map((item) => (
                <div
                  key={item.label}
                  className="flex items-center gap-3 rounded-lg border bg-background px-3 py-2"
                  style={{ borderColor: 'var(--border)' }}
                >
                  <span className="text-sm">{item.icon}</span>
                  <div className="min-w-0 flex-1">
                    <span className="text-[11px] font-semibold text-foreground">{item.label}</span>
                    <p className="truncate text-[11px] text-muted-foreground">{item.example}</p>
                  </div>
                  <ArrowRight className="size-3 shrink-0 text-muted-foreground" />
                </div>
              ))}
            </div>
          </div>

          <div className="px-6 pb-6">
            <ol className="mb-5 space-y-2">
              <Step n={1}>Click <strong>Import</strong> in your library.</Step>
              <Step n={2}>Paste a URL (Google Doc, web page) or upload HTML/PDF/text.</Step>
              <Step n={3}>Review the converted page.</Step>
              <Step n={4}>Edit and make it yours.</Step>
            </ol>
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-foreground transition-colors hover:bg-accent-deep"
            >
              <Upload className="size-4" />
              Import now
            </button>
          </div>
        </div>

        {/* ── 3. Start blank ─────────────────────────────────────── */}
        <div
          className="overflow-hidden rounded-2xl border bg-card shadow-sm"
          style={{ borderColor: 'var(--border)' }}
        >
          <div className="p-6 pb-0">
            <div className="mb-4 flex items-center gap-4">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent font-serif text-sm font-bold text-accent-foreground">
                3
              </div>
              <div>
                <h2 className="font-serif text-xl font-semibold tracking-tight">
                  Start blank
                </h2>
                <p className="text-sm text-muted-foreground">
                  A clean page. Just start typing.
                </p>
              </div>
            </div>
          </div>

          {/* Mockup — slash command menu */}
          <div className="mx-6 mb-5 overflow-hidden rounded-xl border" style={{ borderColor: 'var(--border)', background: 'var(--muted)' }}>
            <div className="flex items-center gap-2 border-b px-4 py-2.5" style={{ borderColor: 'var(--border)' }}>
              <Type className="size-3.5 text-accent" />
              <span className="text-[11px] font-semibold text-accent">Editor</span>
            </div>
            <div className="p-4">
              <div className="mb-3 rounded-lg border bg-background px-3 py-2" style={{ borderColor: 'var(--border)' }}>
                <p className="text-[12px] text-muted-foreground">
                  Type <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] font-semibold text-foreground">/</span> for commands
                </p>
              </div>
              <div className="space-y-1 rounded-lg border bg-background p-1.5" style={{ borderColor: 'var(--border)' }}>
                {[
                  { icon: <Heading1 className="size-3.5" />, label: 'Heading', desc: 'Large section heading' },
                  { icon: <Image className="size-3.5" />, label: 'Image', desc: 'Upload or embed an image' },
                  { icon: <List className="size-3.5" />, label: 'Bullet list', desc: 'Create a simple list' },
                  { icon: <Quote className="size-3.5" />, label: 'Callout', desc: 'Highlight important info' },
                  { icon: <Globe className="size-3.5" />, label: 'Publish', desc: 'Go live at /site/your-slug' },
                ].map((cmd) => (
                  <div
                    key={cmd.label}
                    className="flex items-center gap-3 rounded-md px-2.5 py-1.5 first:bg-accent/8"
                  >
                    <div className="flex size-7 items-center justify-center rounded bg-muted text-muted-foreground">
                      {cmd.icon}
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className="text-[11px] font-semibold text-foreground">{cmd.label}</span>
                      <p className="text-[10px] text-muted-foreground">{cmd.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="px-6 pb-6">
            <ol className="mb-5 space-y-2">
              <Step n={1}>Click <strong>Create</strong> in your library.</Step>
              <Step n={2}>Choose <strong>Blank page</strong>.</Step>
              <Step n={3}>Use <strong>/</strong> slash commands for blocks, headings, images.</Step>
              <Step n={4}>Publish when ready.</Step>
            </ol>
            <Link
              href={libraryHref}
              className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-foreground transition-colors hover:bg-accent-deep"
            >
              <PenLine className="size-4" />
              Create a doc
            </Link>
          </div>
        </div>
      </section>

      {/* Demo CTA */}
      <section className="border-t pb-16 pt-10" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto max-w-[720px] px-6 text-center sm:px-8">
          <h2 className="mb-3 font-serif text-2xl font-semibold tracking-tight">
            Want to see it in action?
          </h2>
          <p className="mb-6 text-sm text-muted-foreground">
            Open a live demo doc with slash commands, comments, and publish &mdash; no signup needed.
          </p>
          <a
            href={demoUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-lg border bg-card px-5 py-2.5 text-sm font-semibold transition-colors hover:bg-muted"
            style={{ borderColor: 'var(--border)' }}
          >
            Try the demo
            <ExternalLink className="size-4" />
          </a>
        </div>
      </section>

      <ImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        onImport={handleImportComplete}
        hideTrigger
      />
    </main>
  )
}

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-3 text-sm text-muted-foreground">
      <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-bold text-muted-foreground">
        {n}
      </span>
      <span>{children}</span>
    </li>
  )
}
