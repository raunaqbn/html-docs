import Image from 'next/image'
import Link from 'next/link'
import { ArrowRight, ArrowUpRight, FileCode2, Plus } from 'lucide-react'
import { HtmlDocsLogo } from '@/components/html-docs-logo'

const CLAUDE_CONNECTOR_URL =
  'https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=HTML%20Docs&connectorUrl=https%3A%2F%2Fwww.html-docs.com%2Fmcp'

const artifacts = [
  { name: 'product-brief.html', updated: 'Just now', status: 'In review' },
  { name: 'agent-research.html', updated: 'Yesterday', status: '12 comments' },
  { name: 'launch-plan.html', updated: '4 days ago', status: 'Shared' },
  { name: 'onboarding-flow.html', updated: '1 week ago', status: 'Private' },
]

const productTestimonials = [
  {
    label: 'On HTML Docs',
    quote:
      'I convert my client docs to clean shareable links now instead of sending HTML files. Clients just click and read.',
    author: 'Dhilip Subramanian',
    handle: '@sdhilip',
    href: 'https://x.com/sdhilip/status/2070160094629958029',
    avatar: '/images/testimonials/dhilip-subramanian.jpg',
  },
  {
    label: 'On HTML Docs',
    quote: 'holy shit, html-docs.com is really well done. amazing work by @raunaqbn!',
    author: 'Trevin Chow',
    handle: '@trevin',
    href: 'https://x.com/trevin/status/2069941620091633763',
    avatar: '/images/testimonials/trevin-chow.jpg',
  },
]

const htmlPerspective = [
  {
    label: 'On HTML artifacts',
    quote: 'I’ve started preferring HTML as an output format instead of Markdown.',
    author: 'Thariq',
    handle: '@trq212',
    href: 'https://x.com/trq212/status/2052809885763747935',
    avatar: '/images/testimonials/thariq.jpg',
  },
  {
    label: 'On HTML artifacts',
    quote:
      'At the end of your query ask your LLM to “structure your response as HTML,” then view the generated file in your browser.',
    author: 'Andrej Karpathy',
    handle: '@karpathy',
    href: 'https://x.com/karpathy/status/2053872850101285137',
    avatar: '/images/testimonials/andrej-karpathy.jpg',
  },
]

const testimonials = [...productTestimonials, ...htmlPerspective]

const linkFocus =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal focus-visible:ring-offset-2'

function InstallOptions() {
  const optionClass =
    `group inline-flex min-h-10 items-center justify-between gap-5 rounded-md border border-foreground/12 bg-card px-4 text-sm font-medium transition-colors hover:border-foreground/25 hover:bg-muted ${linkFocus}`

  return (
    <section id="install" aria-labelledby="install-heading" className="border-y border-foreground/10 py-5">
      <div className="grid gap-4 sm:grid-cols-[minmax(12rem,1fr)_auto] sm:items-center">
        <div>
          <h2 id="install-heading" className="font-sans text-sm font-semibold tracking-normal">
            Install HTML Docs
          </h2>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            Add the shared artifact workspace to your agent.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-3">
          <a
            href={CLAUDE_CONNECTOR_URL}
            target="_blank"
            rel="noreferrer"
            className={optionClass}
          >
            Claude
            <ArrowUpRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
          </a>
          <Link href="/plugins#chatgpt" className={optionClass}>
            ChatGPT
            <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
          </Link>
          <Link href="/plugins#instinct" className={optionClass}>
            Instinct
            <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  )
}

function ArtifactDrive() {
  return (
    <section aria-labelledby="drive-heading" className="mt-14 sm:mt-16">
      <div className="flex items-end justify-between gap-4 pb-4">
        <div>
          <h2 id="drive-heading" className="font-sans text-xl font-semibold tracking-[-0.02em]">
            Your artifact drive
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">Private by default. Ready to share.</p>
        </div>
        <Link
          href="/auth/sign-up"
          className={`hidden min-h-9 items-center gap-2 rounded-md bg-foreground px-3.5 text-xs font-semibold text-background transition-colors hover:bg-foreground/85 sm:inline-flex ${linkFocus}`}
        >
          <Plus className="size-3.5" aria-hidden="true" />
          New artifact
        </Link>
      </div>

      <div className="border-y border-foreground/10">
        <div className="hidden grid-cols-[minmax(0,1fr)_9rem_7rem] gap-5 border-b border-foreground/10 px-3 py-2 text-xs text-muted-foreground sm:grid">
          <span>Name</span>
          <span>Updated</span>
          <span className="text-right">Status</span>
        </div>
        {artifacts.map((artifact) => (
          <div
            key={artifact.name}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 border-b border-foreground/10 px-3 py-3 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_9rem_7rem] sm:gap-5"
          >
            <div className="flex min-w-0 items-center gap-3">
              <FileCode2 className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="truncate text-sm font-medium">{artifact.name}</span>
            </div>
            <span className="hidden text-xs text-muted-foreground sm:block">{artifact.updated}</span>
            <span className="text-right text-xs text-muted-foreground">{artifact.status}</span>
          </div>
        ))}
      </div>

      <Link
        href="/auth/sign-up"
        className={`mt-4 inline-flex min-h-10 items-center gap-2 rounded-md bg-foreground px-4 text-sm font-semibold text-background sm:hidden ${linkFocus}`}
      >
        <Plus className="size-4" aria-hidden="true" />
        New artifact
      </Link>
    </section>
  )
}

function TrustedBy() {
  return (
    <section
      aria-labelledby="trusted-by-heading"
      className="mt-14 overflow-hidden rounded-xl bg-foreground text-background sm:mt-16"
    >
      <div className="grid sm:grid-cols-[minmax(0,1fr)_auto] sm:items-stretch">
        <div className="flex items-center gap-3 px-5 py-5 sm:px-7 sm:py-6">
          <span className="size-2.5 shrink-0 rounded-full bg-citron-signal" aria-hidden="true" />
          <div>
            <h2
              id="trusted-by-heading"
              className="font-sans text-base font-semibold tracking-[-0.02em]"
            >
              Trusted by 1,000+ people
            </h2>
            <p className="mt-0.5 text-xs text-background/60">
              One shared place for the work agents make.
            </p>
          </div>
        </div>
        <div
          className="grid grid-cols-2 border-t border-background/15 sm:border-l sm:border-t-0"
          aria-label="Teams using HTML Docs"
        >
          <span className="flex min-w-32 items-center justify-center px-6 py-5 font-sans text-base font-semibold tracking-[-0.02em] sm:py-6">
            Ciridae
          </span>
          <span className="flex min-w-32 items-center justify-center border-l border-background/15 px-6 py-5 font-sans text-base font-semibold tracking-[-0.02em] sm:py-6">
            Utkrusht
          </span>
        </div>
      </div>
    </section>
  )
}

function TestimonialCard({ item }: { item: (typeof testimonials)[number] }) {
  return (
    <figure className="group flex min-h-64 flex-col rounded-xl border border-foreground/10 bg-card p-5 transition-[border-color,transform] duration-200 hover:-translate-y-0.5 hover:border-foreground/25 sm:p-6">
      <div className="flex items-center justify-between gap-4">
        <p className="text-xs font-semibold text-muted-foreground">{item.label}</p>
        <a
          href={item.href}
          target="_blank"
          rel="noreferrer"
          className={`inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground ${linkFocus}`}
          aria-label={`View ${item.author}'s post on X`}
        >
          View on X
          <ArrowUpRight className="size-3.5" aria-hidden="true" />
        </a>
      </div>

      <blockquote className="mt-5 flex-1 font-serif text-lg leading-7 tracking-[-0.012em]">
        “{item.quote}”
      </blockquote>

      <figcaption className="mt-7 flex items-center gap-3 border-t border-foreground/10 pt-4">
        <Image
          src={item.avatar}
          alt={`${item.author}'s X profile image`}
          width={44}
          height={44}
          className="size-11 rounded-full object-cover"
        />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{item.author}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">{item.handle}</p>
        </div>
      </figcaption>
    </figure>
  )
}

function Voices() {
  return (
    <section aria-labelledby="voices-heading" className="mt-14 sm:mt-16">
      <div className="grid gap-3 sm:grid-cols-[12rem_minmax(0,1fr)]">
        <h2
          id="voices-heading"
          className="font-sans text-xl font-semibold tracking-[-0.02em]"
        >
          What people are saying
        </h2>
        <p className="max-w-xl text-sm leading-6 text-muted-foreground">
          From people sharing with HTML Docs—and builders making HTML the new default.
        </p>
      </div>

      <div className="mt-7 grid gap-4 md:grid-cols-2">
        {testimonials.map((item) => (
          <TestimonialCard key={item.href} item={item} />
        ))}
      </div>
    </section>
  )
}

export function LandingPage() {
  return (
    <main className="min-h-dvh bg-background text-foreground">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-5 py-5 sm:px-8">
        <HtmlDocsLogo href="/" variant="terminal" size="sm" caret={false} />
        <nav className="flex items-center gap-1" aria-label="Account">
          <Link
            href="/auth/login"
            className={`rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground ${linkFocus}`}
          >
            Sign in
          </Link>
          <Link
            href="/auth/sign-up"
            className={`rounded-md bg-foreground px-3.5 py-2 text-sm font-semibold text-background transition-colors hover:bg-foreground/85 ${linkFocus}`}
          >
            Open drive
          </Link>
        </nav>
      </header>

      <div className="mx-auto w-full max-w-5xl px-5 pb-8 pt-16 sm:px-8 sm:pb-10 sm:pt-24">
        <section aria-labelledby="landing-heading" className="mx-auto max-w-3xl text-center">
          <h1
            id="landing-heading"
            className="text-balance font-sans text-[clamp(2.25rem,4.5vw,3rem)] font-semibold leading-[1.04] tracking-[-0.035em]"
          >
            A shared interface for HTML artifacts.
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-pretty text-base leading-7 text-muted-foreground sm:text-lg">
            Collaborate with people and agents, then keep every artifact, comment, and version in one drive.
          </p>
          <div className="mt-7 flex flex-wrap items-center justify-center gap-4">
            <Link
              href="/auth/sign-up"
              className={`group inline-flex min-h-11 items-center gap-3 rounded-md bg-foreground px-5 text-sm font-semibold text-background transition-colors hover:bg-foreground/85 ${linkFocus}`}
            >
              Open your artifact drive
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </Link>
            <Link
              href="/plugins"
              className={`rounded-md px-1 py-2 text-sm font-medium text-muted-foreground underline decoration-foreground/20 underline-offset-4 hover:text-foreground hover:decoration-foreground ${linkFocus}`}
            >
              Install for an agent
            </Link>
          </div>
        </section>

        <div className="mt-16 sm:mt-20">
          <InstallOptions />
          <ArtifactDrive />
          <TrustedBy />
          <Voices />
        </div>

        <footer className="mt-14 flex items-center gap-5 border-t border-foreground/10 pt-5 text-xs text-muted-foreground">
          <span>© {new Date().getFullYear()} HTML Docs</span>
          <Link href="/privacy" className="hover:text-foreground">Privacy</Link>
          <Link href="/terms" className="hover:text-foreground">Terms</Link>
        </footer>
      </div>
    </main>
  )
}
