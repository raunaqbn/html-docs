import Link from 'next/link'
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  FileCode2,
  MessageSquareText,
  Sparkles,
} from 'lucide-react'
import { HtmlDocsLogo } from '@/components/html-docs-logo'

const CLAUDE_CONNECTOR_URL =
  'https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=HTML%20Docs&connectorUrl=https%3A%2F%2Fwww.html-docs.com%2Fmcp'

const artifacts = [
  {
    name: 'product-brief.html',
    detail: 'Edited just now',
    status: 'In review',
    active: true,
  },
  {
    name: 'agent-research.html',
    detail: 'Edited yesterday',
    status: '12 comments',
  },
  {
    name: 'launch-plan.html',
    detail: 'Edited Aug 27',
    status: 'Shared',
  },
  {
    name: 'onboarding-flow.html',
    detail: 'Edited Aug 24',
    status: 'Private',
  },
]

function ArtifactDrive() {
  return (
    <div className="landing-drive overflow-hidden rounded-2xl border border-foreground/10 bg-card shadow-[0_24px_70px_-42px_rgba(21,21,19,0.45)]">
      <div className="flex items-center justify-between border-b border-foreground/10 px-5 py-4 sm:px-6">
        <div>
          <p className="text-sm font-semibold">Artifact drive</p>
          <p className="mt-0.5 text-xs text-muted-foreground">Everything your team and agents make.</p>
        </div>
        <Link
          href="/auth/sign-up"
          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md bg-foreground px-3 py-2 text-xs font-semibold text-background transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal focus-visible:ring-offset-2"
        >
          New artifact
          <Sparkles className="size-3.5" aria-hidden="true" />
        </Link>
      </div>

      <div className="px-3 py-2 sm:px-4">
        {artifacts.map((artifact) => (
          <div
            key={artifact.name}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-3 py-3.5 sm:grid-cols-[minmax(0,1fr)_9rem_6rem]"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                <FileCode2 className="size-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-foreground">{artifact.name}</p>
                <p className="mt-0.5 text-xs text-muted-foreground sm:hidden">{artifact.detail}</p>
              </div>
            </div>
            <p className="hidden text-xs text-muted-foreground sm:block">{artifact.detail}</p>
            <p className="flex items-center justify-end gap-2 text-xs text-muted-foreground">
              {artifact.active && (
                <span className="size-1.5 rounded-full bg-citron-mark ring-4 ring-citron-wash" aria-hidden="true" />
              )}
              {artifact.status}
            </p>
          </div>
        ))}
      </div>

      <div className="flex items-center gap-5 border-t border-foreground/10 bg-muted/45 px-5 py-3 text-xs text-muted-foreground sm:px-6">
        <span className="inline-flex items-center gap-1.5">
          <MessageSquareText className="size-3.5" aria-hidden="true" />
          Comments stay with the artifact
        </span>
        <span className="ml-auto hidden items-center gap-1.5 sm:inline-flex">
          <Check className="size-3.5" aria-hidden="true" />
          Versions saved
        </span>
      </div>
    </div>
  )
}

function InstallRail() {
  const sharedClass =
    'group inline-flex min-h-12 flex-1 items-center justify-between gap-4 border-t border-foreground/10 px-4 py-3 text-sm font-semibold transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-citron-signal sm:border-l sm:border-t-0 sm:px-5'

  return (
    <section
      id="install"
      aria-labelledby="install-heading"
      className="overflow-hidden rounded-2xl border border-foreground/10 bg-card"
    >
      <div className="flex flex-col sm:flex-row sm:items-stretch">
        <div className="flex min-w-0 flex-1 flex-col justify-center px-5 py-5 sm:px-6">
          <h2 id="install-heading" className="font-sans text-sm font-semibold tracking-normal">
            Bring HTML Docs to your agent.
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            One shared place, whichever agent starts the work.
          </p>
        </div>

        <div className="grid shrink-0 sm:grid-cols-3">
          <a
            href={CLAUDE_CONNECTOR_URL}
            target="_blank"
            rel="noreferrer"
            className={sharedClass}
          >
            Claude
            <ArrowUpRight className="size-3.5 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden="true" />
          </a>
          <Link href="/plugins#chatgpt" className={sharedClass}>
            ChatGPT
            <ArrowRight className="size-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </Link>
          <a
            href="mailto:support@html-docs.com?subject=Instinct%20collaboration%20pilot"
            className={sharedClass}
          >
            <span>
              Instinct <span className="font-normal text-muted-foreground">pilot</span>
            </span>
            <ArrowUpRight className="size-3.5 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden="true" />
          </a>
        </div>
      </div>
    </section>
  )
}

/**
 * A deliberately small public front door. Product depth lives in the app;
 * this page only explains the shared artifact model and gets visitors there.
 */
export function LandingPage() {
  return (
    <main className="min-h-dvh overflow-hidden bg-background text-foreground">
      <header className="mx-auto flex w-full max-w-7xl items-center justify-between px-5 py-5 sm:px-8 lg:px-12">
        <HtmlDocsLogo href="/" size="sm" />
        <nav className="flex items-center gap-1" aria-label="Account">
          <Link
            href="/auth/login"
            className="rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal"
          >
            Sign in
          </Link>
          <Link
            href="/auth/sign-up"
            className="rounded-md bg-foreground px-3.5 py-2 text-sm font-semibold text-background transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal focus-visible:ring-offset-2"
          >
            Open your drive
          </Link>
        </nav>
      </header>

      <div className="mx-auto grid w-full max-w-7xl gap-14 px-5 pb-12 pt-16 sm:px-8 sm:pb-16 sm:pt-24 lg:grid-cols-[minmax(0,0.86fr)_minmax(32rem,1.14fr)] lg:items-center lg:gap-20 lg:px-12 lg:pb-20 lg:pt-28">
        <section aria-labelledby="landing-heading" className="max-w-2xl">
          <p className="mb-5 inline-flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <span className="size-2 rounded-full bg-citron-mark ring-4 ring-citron-wash" aria-hidden="true" />
            HTML is a team format now.
          </p>
          <h1
            id="landing-heading"
            className="max-w-[12ch] text-balance font-serif text-[clamp(3rem,7vw,6rem)] font-semibold leading-[0.98] tracking-[-0.035em]"
          >
            The shared interface for HTML artifacts.
          </h1>
          <p className="mt-7 max-w-[36rem] text-pretty text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">
            Create with any agent. Review with your team. Keep every comment, revision, and artifact in one place.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <Link
              href="/auth/sign-up"
              className="group inline-flex min-h-12 items-center gap-3 rounded-lg bg-foreground px-5 text-sm font-semibold text-background transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal focus-visible:ring-offset-2"
            >
              Open your artifact drive
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </Link>
            <a
              href="#install"
              className="rounded-md px-1 py-2 text-sm font-medium text-muted-foreground underline decoration-foreground/20 underline-offset-4 transition-colors hover:text-foreground hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal"
            >
              Install for your agent
            </a>
          </div>
        </section>

        <section aria-labelledby="drive-heading">
          <div className="mb-5 flex items-end justify-between gap-4">
            <div>
              <h2 id="drive-heading" className="font-serif text-2xl font-semibold tracking-[-0.02em] sm:text-3xl">
                A drive for all your artifacts.
              </h2>
              <p className="mt-1.5 text-sm text-muted-foreground">Private by default. Ready to share.</p>
            </div>
          </div>
          <ArtifactDrive />
        </section>
      </div>

      <div className="mx-auto w-full max-w-7xl px-5 pb-10 sm:px-8 lg:px-12">
        <InstallRail />

        <footer className="flex flex-wrap items-center gap-x-5 gap-y-2 px-1 pb-2 pt-8 text-xs text-muted-foreground">
          <span>© {new Date().getFullYear()} HTML Docs</span>
          <Link href="/privacy" className="hover:text-foreground">Privacy</Link>
          <Link href="/terms" className="hover:text-foreground">Terms</Link>
          <span className="ml-auto hidden sm:inline">Claude connects directly · ChatGPT opens setup · Instinct is a pilot</span>
        </footer>
      </div>

    </main>
  )
}
