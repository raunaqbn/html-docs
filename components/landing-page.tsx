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
    `group inline-flex min-h-9 items-center justify-between gap-4 rounded-md border border-foreground/12 bg-card px-3.5 text-sm font-medium transition-colors hover:border-foreground/25 hover:bg-muted ${linkFocus}`

  return (
    <section id="install" aria-labelledby="install-heading" className="border-y border-foreground/10 py-3">
      <div className="grid gap-3 sm:grid-cols-[minmax(12rem,1fr)_auto] sm:items-center">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <h2 id="install-heading" className="font-sans text-sm font-semibold tracking-normal">
            Works with the tools you already use
          </h2>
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
          <p className="mt-1 text-sm text-muted-foreground">Private by default. Ready to share when you are.</p>
          <p className="mt-1 text-xs text-muted-foreground">Everything your AI creates, organized in one place.</p>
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
        <div className="flex items-center gap-3 px-5 py-4 sm:px-6">
          <span className="size-2.5 shrink-0 rounded-full bg-citron-signal" aria-hidden="true" />
          <div>
            <h2
              id="trusted-by-heading"
              className="font-sans text-base font-semibold tracking-[-0.02em]"
            >
              Trusted by 1,000+ people
            </h2>
            <p className="mt-0.5 text-xs text-background/60">Across people and agent workflows.</p>
          </div>
        </div>
        <div
          className="grid grid-cols-2 border-t border-background/15 sm:border-l sm:border-t-0"
          aria-label="Teams using HTML Docs"
        >
          <a
            href="https://www.ciridae.com/"
            target="_blank"
            rel="noreferrer"
            className={`flex min-w-36 items-center justify-center gap-2.5 px-5 py-4 transition-colors hover:bg-background/10 ${linkFocus}`}
          >
            <Image
              src="/images/company-logos/ciridae.png"
              alt=""
              width={30}
              height={30}
              className="size-7 object-contain brightness-0 invert"
            />
            <span className="font-sans text-sm font-semibold tracking-[0.08em]">CIRIDAE</span>
          </a>
          <a
            href="https://utkrusht.ai/"
            target="_blank"
            rel="noreferrer"
            className={`flex min-w-36 items-center justify-center gap-2.5 border-l border-background/15 px-5 py-4 transition-colors hover:bg-background/10 ${linkFocus}`}
          >
            <Image
              src="/images/company-logos/utkrusht.png"
              alt=""
              width={30}
              height={30}
              className="size-7 rounded-md object-contain"
            />
            <span className="font-serif text-base font-semibold">Utkrusht</span>
          </a>
        </div>
      </div>
    </section>
  )
}

function PhoneBriefing() {
  return (
    <section
      aria-labelledby="phone-briefing-heading"
      className="mt-14 border-y border-foreground/10 py-10 sm:mt-16 sm:py-12"
    >
      <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-16">
        <div className="max-w-xl">
          <h2
            id="phone-briefing-heading"
            className="text-balance font-serif text-3xl font-semibold leading-tight tracking-[-0.025em]"
          >
            Your AI&apos;s best work shouldn&apos;t be buried in chat.
          </h2>
          <p className="mt-4 max-w-lg text-sm leading-6 text-muted-foreground">
            Ask ChatGPT, Claude, Instinct, or any connected AI to send its work to HTML Docs. Instead of another long chat response, you get a clean, shareable webpage.
          </p>

          <dl className="mt-6 grid max-w-lg gap-3 text-sm sm:grid-cols-2">
            <div className="border-t border-foreground/15 pt-3">
              <dt className="text-xs font-semibold text-muted-foreground">In chat</dt>
              <dd className="mt-1 font-medium">Long answers buried in conversation.</dd>
            </div>
            <div className="border-t border-foreground/15 pt-3">
              <dt className="text-xs font-semibold text-muted-foreground">In HTML Docs</dt>
              <dd className="mt-1 font-medium">A structured page with sections, visuals, and one link to share.</dd>
            </div>
          </dl>

          <Link
            href="/plugins#instinct"
            className={`group mt-7 inline-flex min-h-10 items-center gap-2 rounded-md bg-foreground px-4 text-sm font-semibold text-background transition-colors hover:bg-foreground/85 ${linkFocus}`}
          >
            Connect your AI
            <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </Link>
        </div>

        <div className="relative mx-auto w-full max-w-[19rem] lg:mr-3">
          <div
            className="absolute -inset-1.5 rotate-[1.2deg] rounded-[2.8rem] border border-foreground/35"
            aria-hidden="true"
          />
          <div className="relative -rotate-[0.6deg] rounded-[2.65rem] border-2 border-foreground bg-foreground p-2 shadow-[5px_7px_0_rgba(21,21,19,0.12)]">
            <div className="overflow-hidden rounded-[2.15rem] bg-[#101713] text-white">
              <div className="flex h-7 items-end justify-center pb-1">
                <span className="h-1.5 w-16 rounded-full bg-white/15" aria-hidden="true" />
              </div>
              <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
                <div>
                  <p className="text-xs font-semibold">Instinct</p>
                  <p className="text-[10px] text-white/50">online</p>
                </div>
                <span className="text-[10px] text-white/45">9:41</span>
              </div>

              <div className="space-y-3 px-3 py-4">
                <div className="max-w-[88%] rounded-lg rounded-tl-sm bg-[#202a25] px-3 py-2.5 text-[10px] leading-[1.45] text-white/78">
                  <p className="font-semibold text-white/90">Monday briefing</p>
                  <p className="mt-1">
                    Revenue held steady. The enterprise pilot needs a decision by Thursday. Two customer threads are blocked on legal, and the hiring loop moved to...
                  </p>
                </div>

                <div className="ml-auto w-fit max-w-[84%] rounded-lg rounded-tr-sm bg-[#075e46] px-3 py-2 text-[10px] leading-4">
                  Turn this into an HTML Docs page.
                </div>

                <div className="relative rounded-lg rounded-tl-sm bg-[#075e46] p-1.5">
                  <span
                    className="absolute -left-9 top-7 rotate-[-15deg] font-serif text-3xl text-citron-signal"
                    aria-hidden="true"
                  >
                    ↘
                  </span>
                  <div className="overflow-hidden rounded-md bg-[#f8f5ea] text-[#1b241f]">
                    <div className="bg-[#183f34] px-3 py-3 text-white">
                      <p className="text-[8px] font-medium text-white/65">ILLUSTRATIVE BRIEFING · MONDAY</p>
                      <p className="mt-1 font-serif text-base font-semibold leading-5">Weekly operating brief</p>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 p-2.5">
                      <div className="rounded border border-[#183f34]/12 bg-white p-2">
                        <p className="text-[7px] font-semibold text-[#2b6d58]">01 · SIGNALS</p>
                        <p className="mt-1 text-[8px] leading-3">Pipeline up. Two decisions due.</p>
                      </div>
                      <div className="rounded border border-[#183f34]/12 bg-white p-2">
                        <p className="text-[7px] font-semibold text-[#2b6d58]">02 · ACTIONS</p>
                        <p className="mt-1 text-[8px] leading-3">Owner, deadline, next step.</p>
                      </div>
                      <div className="col-span-2 flex items-center justify-between border-t border-[#183f34]/12 pt-2 text-[7px] text-[#53675f]">
                        <span>4 meetings synthesized</span>
                        <span>Private link</span>
                      </div>
                    </div>
                  </div>
                  <p className="px-1 pb-0.5 pt-1.5 text-[9px] text-white/80">html-docs.com/s/brief</p>
                </div>

                <p className="text-center text-[9px] text-white/35">Private by default · share when ready</p>
              </div>

              <div className="mx-3 mb-3 flex items-center rounded-full bg-white/8 px-3 py-2 text-[10px] text-white/35">
                Message
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

function TestimonialCard({ item }: { item: (typeof testimonials)[number] }) {
  return (
    <figure className="group flex min-h-56 flex-col rounded-xl border border-foreground/10 bg-card p-5 transition-[border-color,transform] duration-200 hover:-translate-y-0.5 hover:border-foreground/25">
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

      <blockquote className="mt-4 flex-1 font-serif text-lg leading-7 tracking-[-0.012em]">
        “{item.quote}”
      </blockquote>

      <figcaption className="mt-5 flex items-center gap-3 border-t border-foreground/10 pt-3.5">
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
    <section aria-label="What people are saying" className="mt-4">
      <div className="grid gap-4 md:grid-cols-2">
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
          <p className="mb-4 text-xs font-semibold tracking-[0.14em] text-muted-foreground">
            HTML Docs
          </p>
          <h1
            id="landing-heading"
            className="text-balance font-sans text-[clamp(2.25rem,4.5vw,3rem)] font-semibold leading-[1.04] tracking-[-0.035em]"
          >
            One shared drive for everything you build with AI.
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-pretty text-base leading-7 text-muted-foreground sm:text-lg">
            Create, edit, review, and share webpages with your team and AI agents. Every HTML artifact, comment, and version stays organized in one place.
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
              Install for your AI agent
            </Link>
          </div>
        </section>

        <div className="mt-16 sm:mt-20">
          <InstallOptions />
          <ArtifactDrive />
          <PhoneBriefing />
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
