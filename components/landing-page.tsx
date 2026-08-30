import Image from 'next/image'
import Link from 'next/link'
import {
  AudioLines,
  ArrowRight,
  ArrowUpRight,
  Check,
  FileCode2,
  FileText,
  Film,
  LockKeyhole,
  MessageCircle,
  Share2,
} from 'lucide-react'
import { HtmlDocsLogo } from '@/components/html-docs-logo'

const CLAUDE_CONNECTOR_URL =
  'https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=HTML%20Docs&connectorUrl=https%3A%2F%2Fwww.html-docs.com%2Fmcp'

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

function HeroDriveDiagram() {
  const rows = [
    { name: 'launch-brief.html', format: 'HTML', icon: FileCode2 },
    { name: 'research-notes.md', format: 'MD', icon: FileText },
    { name: 'product-demo.mp4', format: 'MP4', icon: Film },
    { name: 'voice-note.mp3', format: 'MP3', icon: AudioLines },
  ]

  return (
    <figure
      className="relative mx-auto w-full max-w-[30rem] pb-10 pt-4 lg:pb-8"
      role="img"
      aria-label="An illustrative HTML Docs drive containing HTML, Markdown, video, and audio artifacts with sharing controls and comments."
    >
      <div className="relative mr-8 overflow-hidden rounded-xl border border-foreground/10 bg-card sm:mr-14">
        <div className="flex items-center justify-between border-b border-foreground/10 px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="grid size-6 place-items-center rounded-md bg-foreground text-[10px] font-semibold text-background">
              <span className="text-citron-signal">$</span>
            </span>
            <span className="text-xs font-semibold">Artifact drive</span>
          </div>
          <span className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
            <LockKeyhole className="size-3" aria-hidden="true" />
            Private by default
          </span>
        </div>

        <div className="p-3 sm:p-4">
          <div className="mb-2 grid grid-cols-[minmax(0,1fr)_5rem] px-2 text-[9px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
            <span>Artifact</span>
            <span className="text-right">Format</span>
          </div>
          {rows.map((row, index) => {
            const FormatIcon = row.icon
            return (
              <div
                key={row.name}
                className={`grid grid-cols-[minmax(0,1fr)_5rem] items-center gap-3 rounded-lg px-2.5 py-2.5 ${
                  index === 0 ? 'bg-citron-wash/70' : 'border-t border-foreground/8'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <FormatIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="truncate text-[11px] font-medium sm:text-xs">{row.name}</span>
                </div>
                <span className="text-right font-mono text-[9px] font-medium text-muted-foreground">
                  {row.format}
                </span>
              </div>
            )
          })}
        </div>
      </div>

      <div className="absolute right-0 top-2 w-40 rounded-lg bg-card p-3 shadow-[0_12px_28px_rgba(21,21,19,0.10)] sm:w-44">
        <div className="flex items-center gap-2">
          <Share2 className="size-3.5" aria-hidden="true" />
          <p className="text-[11px] font-semibold">Share artifact</p>
        </div>
        <div className="mt-3 flex items-center justify-between border-t border-foreground/10 pt-2.5">
          <div className="flex -space-x-1.5" aria-hidden="true">
            <span className="size-5 rounded-full border-2 border-card bg-[#d9d5c7]" />
            <span className="size-5 rounded-full border-2 border-card bg-[#b8c6bc]" />
            <span className="grid size-5 place-items-center rounded-full border-2 border-card bg-foreground text-[7px] text-background">+2</span>
          </div>
          <span className="rounded-md bg-foreground px-2 py-1 text-[9px] font-semibold text-background">Copy link</span>
        </div>
      </div>

      <div className="absolute bottom-0 left-6 flex items-center gap-2 rounded-lg bg-card px-3 py-2 shadow-[0_10px_24px_rgba(21,21,19,0.09)] sm:left-10">
        <MessageCircle className="size-3.5 text-muted-foreground" aria-hidden="true" />
        <span className="text-[10px] font-medium">2 comments resolved</span>
        <Check className="size-3.5 text-foreground" aria-hidden="true" />
      </div>
    </figure>
  )
}

function ChatToPageDiagram() {
  return (
    <figure
      className="relative mx-auto w-full max-w-[28rem]"
      role="img"
      aria-label="An illustrative comparison showing a long chat response becoming a structured HTML Docs page."
    >
      <div className="grid grid-cols-[minmax(0,0.72fr)_2.5rem_minmax(0,1fr)] items-center gap-2 sm:grid-cols-[minmax(0,0.7fr)_3.5rem_minmax(0,1fr)] sm:gap-3">
        <div className="rounded-xl border border-foreground/10 bg-muted/35 p-3">
          <div className="flex items-center gap-2 border-b border-foreground/10 pb-2.5">
            <MessageCircle className="size-3.5 text-muted-foreground" aria-hidden="true" />
            <span className="text-[10px] font-semibold">In chat</span>
          </div>
          <div className="space-y-2.5 pt-3" aria-hidden="true">
            <span className="block h-1.5 w-full rounded-full bg-foreground/12" />
            <span className="block h-1.5 w-[92%] rounded-full bg-foreground/12" />
            <span className="block h-1.5 w-full rounded-full bg-foreground/12" />
            <span className="block h-1.5 w-[78%] rounded-full bg-foreground/12" />
            <span className="block h-1.5 w-[88%] rounded-full bg-foreground/12" />
            <span className="block h-1.5 w-[64%] rounded-full bg-foreground/12" />
          </div>
          <p className="mt-4 text-[9px] leading-4 text-muted-foreground">One long response</p>
        </div>

        <div className="grid size-8 place-items-center justify-self-center rounded-full border border-foreground/12 bg-card text-muted-foreground sm:size-9">
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </div>

        <div className="relative rounded-xl bg-card p-3 shadow-[0_14px_34px_rgba(21,21,19,0.09)] sm:p-4">
          <div className="flex items-start justify-between gap-3 border-b border-foreground/10 pb-3">
            <div>
              <p className="text-[9px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">HTML Docs</p>
              <p className="mt-1 font-serif text-sm font-semibold">Weekly operating brief</p>
            </div>
            <span className="grid size-6 shrink-0 place-items-center rounded-md bg-citron-wash">
              <FileCode2 className="size-3.5" aria-hidden="true" />
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-3">
            {['Signals', 'Decisions', 'Owners', 'Next steps'].map((label, index) => (
              <div key={label} className="min-h-14 rounded-md border border-foreground/8 bg-background p-2">
                <p className="text-[8px] font-semibold text-muted-foreground">0{index + 1}</p>
                <p className="mt-1 text-[9px] font-medium">{label}</p>
                <span className="mt-2 block h-1 w-3/4 rounded-full bg-foreground/10" aria-hidden="true" />
              </div>
            ))}
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-foreground/10 pt-2.5 text-[9px] text-muted-foreground">
            <span>One page</span>
            <span className="flex items-center gap-1"><Share2 className="size-3" aria-hidden="true" /> Ready to share</span>
          </div>
        </div>
      </div>

      <div className="absolute -bottom-6 right-5 flex items-center gap-2 rounded-lg bg-card px-3 py-2 shadow-[0_10px_24px_rgba(21,21,19,0.08)] sm:right-9">
        <MessageCircle className="size-3 text-muted-foreground" aria-hidden="true" />
        <span className="text-[9px] font-medium">Comments stay with the page</span>
      </div>
    </figure>
  )
}

function OrganizationMemoryDiagram() {
  return (
    <figure
      className="mx-auto w-full max-w-[34rem] overflow-hidden rounded-xl bg-card p-3 sm:p-4"
      role="img"
      aria-label="Work created by people and AI agents is saved to HTML Docs, where it becomes searchable and can answer future questions with links to the original sources."
    >
      <div className="sm:hidden" aria-hidden="true">
        <p className="text-[9px] font-semibold tracking-[0.1em] text-muted-foreground">
          WORK FROM ACROSS YOUR ORGANIZATION
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2 text-[11px] font-semibold">
          {['Plans & decisions', 'Meeting notes', 'Research', 'AI-generated work'].map((label) => (
            <div key={label} className="rounded-md bg-background px-3 py-2.5">
              {label}
            </div>
          ))}
        </div>

        <div className="py-2 text-center text-sm text-muted-foreground">↓</div>

        <div className="rounded-lg bg-citron-wash px-4 py-4">
          <p className="text-[9px] font-semibold tracking-[0.1em] text-muted-foreground">HTML DOCS</p>
          <p className="mt-1 font-serif text-lg font-semibold">Your searchable memory</p>
          <p className="mt-1 text-[11px] text-muted-foreground">One place for work worth keeping.</p>
        </div>

        <div className="py-2 text-center text-sm text-muted-foreground">↓</div>

        <div className="rounded-lg bg-background px-4 py-3.5">
          <p className="text-[9px] font-semibold tracking-[0.1em] text-muted-foreground">ASK YOUR AI</p>
          <p className="mt-1 text-xs font-semibold">“What did we decide about the launch?”</p>
          <div className="mt-3 flex items-start gap-2 border-t border-foreground/10 pt-3">
            <span className="mt-1 size-2 shrink-0 rounded-full bg-citron-signal" />
            <p className="text-[11px] leading-4 text-muted-foreground">
              Get a clear answer with a link back to the source.
            </p>
          </div>
        </div>

        <p className="mt-3 border-t border-foreground/10 pt-3 text-[10px] text-muted-foreground">
          Everyone searches within their access.
        </p>
      </div>

      <svg viewBox="0 0 560 330" className="hidden h-auto w-full sm:block" aria-hidden="true">

        <defs>
          <marker
            id="memory-arrow"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="5"
            markerHeight="5"
            orient="auto-start-reverse"
          >
            <path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor" opacity="0.55" />
          </marker>
        </defs>

        <text x="18" y="24" fill="var(--muted-foreground)" fontSize="10" fontWeight="600" letterSpacing="1.2">
          WORK FROM ACROSS YOUR ORGANIZATION
        </text>

        <g fill="var(--background)" stroke="currentColor" strokeOpacity="0.14">
          <rect x="18" y="48" width="126" height="48" rx="8" />
          <rect x="18" y="110" width="126" height="48" rx="8" />
          <rect x="18" y="172" width="126" height="48" rx="8" />
          <rect x="18" y="234" width="126" height="48" rx="8" />
        </g>

        <g fill="currentColor" fontSize="12" fontWeight="600">
          <text x="34" y="70">Plans &amp; decisions</text>
          <text x="34" y="132">Meeting notes</text>
          <text x="34" y="194">Research</text>
          <text x="34" y="256">AI-generated work</text>
        </g>
        <g fill="var(--muted-foreground)" fontSize="9.5">
          <text x="34" y="84">from your team</text>
          <text x="34" y="146">kept with the outcome</text>
          <text x="34" y="208">ready to find again</text>
          <text x="34" y="270">saved by connected agents</text>
        </g>

        <g
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.32"
          strokeWidth="1.5"
          strokeLinecap="round"
          markerEnd="url(#memory-arrow)"
        >
          <path d="M150 72 C173 72 174 102 196 106" />
          <path d="M150 134 C175 134 176 139 196 142" />
          <path d="M150 196 C174 196 175 181 196 178" />
          <path d="M150 258 C178 258 176 215 196 212" />
        </g>

        <path
          d="M202 67 C202 60 207 56 214 56 H262 L275 70 H352 C360 70 364 75 364 82 V253 C364 261 359 266 351 266 H213 C205 266 200 261 200 253 Z"
          fill="var(--citron-wash)"
          stroke="currentColor"
          strokeOpacity="0.2"
          strokeWidth="1.5"
        />
        <path
          d="M207 70 C207 64 211 61 218 61 H258"
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.28"
          strokeWidth="1"
          strokeLinecap="round"
        />
        <text x="220" y="103" fill="var(--muted-foreground)" fontSize="9.5" fontWeight="600" letterSpacing="1">
          HTML DOCS
        </text>
        <text x="220" y="126" fill="currentColor" fontSize="17" fontWeight="650">
          Searchable memory
        </text>
        <text x="220" y="144" fill="var(--muted-foreground)" fontSize="10.5">
          One place for work worth keeping
        </text>

        <g fill="var(--card)" stroke="currentColor" strokeOpacity="0.12">
          <rect x="220" y="165" width="124" height="24" rx="5" />
          <rect x="220" y="196" width="105" height="24" rx="5" />
          <rect x="220" y="227" width="116" height="24" rx="5" />
        </g>
        <g fill="currentColor" fontSize="9.5" fontWeight="500">
          <text x="231" y="181">Launch plan</text>
          <text x="231" y="212">Customer research</text>
          <text x="231" y="243">Weekly brief</text>
        </g>

        <path
          d="M370 145 C390 143 397 127 410 116"
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.42"
          strokeWidth="1.5"
          strokeLinecap="round"
          markerEnd="url(#memory-arrow)"
        />
        <g fill="var(--background)" stroke="currentColor" strokeOpacity="0.16">
          <rect x="414" y="70" width="130" height="68" rx="10" />
          <rect x="398" y="179" width="146" height="90" rx="10" />
        </g>
        <text x="430" y="91" fill="var(--muted-foreground)" fontSize="9" fontWeight="600" letterSpacing="0.8">
          ASK YOUR AI
        </text>
        <text x="430" y="111" fill="currentColor" fontSize="11.5" fontWeight="600">
          What did we decide
        </text>
        <text x="430" y="126" fill="currentColor" fontSize="11.5" fontWeight="600">
          about the launch?
        </text>

        <path
          d="M478 144 C480 154 478 161 472 171"
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.42"
          strokeWidth="1.5"
          strokeLinecap="round"
          markerEnd="url(#memory-arrow)"
        />
        <circle cx="416" cy="198" r="5" fill="var(--citron-signal)" />
        <text x="430" y="202" fill="currentColor" fontSize="11" fontWeight="650">
          A clear answer
        </text>
        <text x="414" y="224" fill="var(--muted-foreground)" fontSize="9.5">
          Grounded in the work your
        </text>
        <text x="414" y="238" fill="var(--muted-foreground)" fontSize="9.5">
          organization already created.
        </text>
        <text x="414" y="257" fill="currentColor" fontSize="9.5" fontWeight="600">
          Open the source →
        </text>

        <path
          d="M18 306 C135 301 248 309 364 304 C437 301 496 304 543 301"
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.13"
          strokeWidth="1.25"
          strokeLinecap="round"
        />
        <text x="18" y="322" fill="var(--muted-foreground)" fontSize="9.5">
          People and agents contribute. Everyone searches within their access.
        </text>
      </svg>
    </figure>
  )
}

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

function HtmlDocsWorkflow() {
  const steps = [
    {
      title: 'Draft the spec',
      description:
        'Turn requirements, research, and constraints into a structured HTML specification—or import the draft you already have.',
      outcome: 'Requirements, flows, and acceptance criteria',
    },
    {
      title: 'Review the decisions',
      description:
        'Share one link and comment on the exact sections where the scope, behavior, or tradeoffs need agreement.',
      outcome: 'Feedback anchored to the specification',
    },
    {
      title: 'Approve the source',
      description:
        'Revise the same document until the team agrees on what should be built and how success will be evaluated.',
      outcome: 'A reviewed source everyone can reference',
    },
    {
      title: 'Build from the spec',
      description:
        'Give the approved HTML Doc to your coding agent as implementation context, then keep it current as the product changes.',
      outcome: 'One durable source from planning through delivery',
    },
  ]

  return (
    <section
      aria-labelledby="workflow-heading"
      className="mt-14 border-y border-foreground/10 py-10 sm:mt-16 sm:py-12"
    >
      <div className="grid gap-9 lg:grid-cols-[minmax(0,0.72fr)_minmax(0,1.28fr)] lg:gap-14">
        <div className="max-w-md">
          <p className="text-xs font-semibold text-muted-foreground">Spec-driven development</p>
          <h2
            id="workflow-heading"
            className="mt-2 text-balance font-serif text-3xl font-semibold leading-tight tracking-[-0.025em]"
          >
            A simple 4-step workflow for spec-driven development.
          </h2>
          <p className="mt-4 text-sm leading-6 text-muted-foreground">
            HTML Docs sits between the idea and the implementation: a shared place where people
            and agents shape the specification, resolve decisions, and hand an approved source
            into development.
          </p>
        </div>

        <ol className="border-y border-foreground/10">
          {steps.map((step, index) => (
            <li
              key={step.title}
              className="grid gap-4 border-b border-foreground/10 py-5 last:border-b-0 sm:grid-cols-[2.5rem_minmax(0,1fr)_10rem] sm:gap-5"
            >
              <span
                className="grid size-8 place-items-center rounded-md bg-citron-wash text-xs font-semibold"
                aria-hidden="true"
              >
                {index + 1}
              </span>
              <div>
                <h3 className="text-sm font-semibold">{step.title}</h3>
                <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
                  {step.description}
                </p>
              </div>
              <p className="border-t border-foreground/10 pt-3 text-xs leading-5 text-muted-foreground sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0">
                {step.outcome}
              </p>
            </li>
          ))}
        </ol>
      </div>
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
      <div className="grid items-center gap-12 lg:grid-cols-[minmax(0,1fr)_28rem] lg:gap-14">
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

        <ChatToPageDiagram />
      </div>
    </section>
  )
}

function OrganizationMemory() {
  return (
    <section
      aria-labelledby="organization-memory-heading"
      className="mt-14 border-b border-foreground/10 pb-10 sm:mt-16 sm:pb-12"
    >
      <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,0.86fr)_minmax(0,1.14fr)] lg:gap-14">
        <div className="max-w-xl">
          <p className="text-xs font-semibold text-muted-foreground">More than a place to share</p>
          <h2
            id="organization-memory-heading"
            className="mt-2 text-balance font-serif text-3xl font-semibold leading-tight tracking-[-0.025em]"
          >
            Turn your organization&apos;s work into a second brain.
          </h2>
          <p className="mt-4 max-w-lg text-sm leading-6 text-muted-foreground">
            When people and AI agents save their work to HTML Docs, briefs, research, meeting notes, and decisions become one searchable memory—not another trail of chats and folders.
          </p>

          <dl className="mt-6 max-w-lg border-y border-foreground/10 text-sm">
            <div className="grid gap-1 py-3 sm:grid-cols-[8.5rem_minmax(0,1fr)] sm:gap-4">
              <dt className="font-semibold">Search what you know</dt>
              <dd className="text-muted-foreground">Connected AI can look across every artifact you&apos;re allowed to access.</dd>
            </div>
            <div className="grid gap-1 border-t border-foreground/10 py-3 sm:grid-cols-[8.5rem_minmax(0,1fr)] sm:gap-4">
              <dt className="font-semibold">Return to the source</dt>
              <dd className="text-muted-foreground">Answers point back to the original page, so the context stays clear and verifiable.</dd>
            </div>
          </dl>

          <Link
            href="/plugins"
            className={`group mt-6 inline-flex min-h-10 items-center gap-2 text-sm font-semibold underline decoration-foreground/20 underline-offset-4 transition-colors hover:decoration-foreground ${linkFocus}`}
          >
            Connect your organization&apos;s AI
            <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </Link>
        </div>

        <OrganizationMemoryDiagram />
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

      <div className="mx-auto w-full max-w-5xl px-5 pb-8 pt-14 sm:px-8 sm:pb-10 sm:pt-20">
        <section
          aria-labelledby="landing-heading"
          className="grid items-center gap-14 text-center lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] lg:gap-14 lg:text-left"
        >
          <div>
            <p className="mb-4 text-xs font-semibold tracking-[0.14em] text-muted-foreground">
              HTML Docs
            </p>
            <h1
              id="landing-heading"
              className="text-balance font-sans text-[clamp(2.25rem,4.5vw,3rem)] font-semibold leading-[1.04] tracking-[-0.035em]"
            >
              One shared drive for everything you build with AI.
            </h1>
            <p className="mx-auto mt-5 max-w-2xl text-pretty text-base leading-7 text-muted-foreground sm:text-lg lg:mx-0">
              Create and edit HTML and Markdown, keep MP4 and audio alongside them, and share it all with your team and AI agents. Every artifact stays organized in one place.
            </p>
            <div className="mt-7 flex flex-wrap items-center justify-center gap-4 lg:justify-start">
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
          </div>

          <HeroDriveDiagram />
        </section>

        <div className="mt-14 sm:mt-16">
          <InstallOptions />
          <HtmlDocsWorkflow />
          <PhoneBriefing />
          <OrganizationMemory />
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
