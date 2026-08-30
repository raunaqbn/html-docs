import Image from 'next/image'
import Link from 'next/link'
import {
  AudioLines,
  ArrowRight,
  ArrowUpRight,
  Bot,
  Check,
  FileCode2,
  FileText,
  Film,
  FolderClosed,
  Globe2,
  LockKeyhole,
  MessageCircle,
  RefreshCw,
  Share2,
  Users,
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
      className="relative mx-auto w-full max-w-[34rem] pb-2"
      role="img"
      aria-label="A before-and-after comparison on two phones. A dense WhatsApp message becomes a polished, structured HTML Docs launch brief."
    >
      <div className="relative grid grid-cols-[minmax(0,1fr)_2.25rem_minmax(0,1fr)] items-center gap-1.5 sm:grid-cols-[minmax(0,1fr)_3rem_minmax(0,1fr)] sm:gap-3">
        <div className="min-w-0">
          <p className="mb-2 text-center text-[9px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            Before · WhatsApp
          </p>
          <div className="relative mx-auto w-full max-w-[11.5rem] rounded-[2rem] border-[5px] border-[#292927] bg-[#4a4a46] p-[2px] shadow-[0_18px_36px_rgba(21,21,19,0.22),inset_0_0_0_1px_rgba(255,255,255,0.24)] sm:max-w-[12.5rem] sm:rounded-[2.35rem]">
            <span className="absolute -left-[7px] top-20 h-10 w-[3px] rounded-l-sm bg-[#222220]" aria-hidden="true" />
            <span className="absolute -right-[7px] top-24 h-14 w-[3px] rounded-r-sm bg-[#222220]" aria-hidden="true" />
            <div className="relative aspect-[0.485/1] overflow-hidden rounded-[1.6rem] bg-[#e7dfd4] sm:rounded-[1.95rem]">
              <div className="absolute left-1/2 top-1.5 z-10 h-3.5 w-14 -translate-x-1/2 rounded-full bg-[#131312]" aria-hidden="true" />
              <div className="flex items-center justify-between bg-[#075e54] px-3 pb-1.5 pt-3 text-[7px] font-semibold text-white/90">
                <span>9:41</span>
                <span className="tracking-[0.12em]">● ●</span>
              </div>
              <div className="flex items-center gap-2 bg-[#075e54] px-2.5 pb-2 pt-1.5 text-white">
                <span className="text-[11px]" aria-hidden="true">‹</span>
                <span className="grid size-6 place-items-center rounded-full bg-[#d3ded6] text-[8px] font-bold text-[#075e54]">AI</span>
                <span className="min-w-0">
                  <span className="block truncate text-[8px] font-semibold">OpenClaw</span>
                  <span className="block text-[6px] text-white/65">online</span>
                </span>
              </div>
              <div
                className="h-full px-2 py-2"
                style={{
                  backgroundColor: '#e7dfd4',
                  backgroundImage: 'radial-gradient(rgba(84,73,60,.08) 0.7px, transparent 0.7px)',
                  backgroundSize: '8px 8px',
                }}
              >
                <div className="relative ml-auto w-[94%] rounded-lg rounded-tr-[2px] bg-[#d9fdd3] px-2.5 py-2 text-[#20231f] shadow-[0_1px_1px_rgba(0,0,0,0.08)]">
                  <p className="text-[6.5px] leading-[1.45] sm:text-[7px]">
                    Here&apos;s the launch plan. Monday: finalize the positioning and confirm owners. Tuesday: publish the landing page and email the waitlist. Wednesday: brief support and prepare the launch posts. Thursday: run final QA across mobile, analytics, and onboarding. Friday: ship at 9am, monitor sign-ups, and collect feedback. The biggest risk is that three analytics events are still untested. Priya owns the page, Marco owns lifecycle email, and Jules owns support. I&apos;d also recommend a short customer quote above the fold and a follow-up email 48 hours after launch.
                  </p>
                  <p className="mt-1 text-right text-[5.5px] text-[#607063]">9:41&nbsp; ✓✓</p>
                </div>
              </div>
              <span className="absolute bottom-1 left-1/2 h-1 w-16 -translate-x-1/2 rounded-full bg-[#181817]/80" aria-hidden="true" />
            </div>
          </div>
        </div>

        <div className="grid size-8 place-items-center justify-self-center rounded-full border border-foreground/15 bg-card text-foreground shadow-[0_4px_12px_rgba(21,21,19,0.06)] sm:size-10">
          <ArrowRight className="size-4" aria-hidden="true" />
        </div>

        <div className="min-w-0">
          <p className="mb-2 text-center text-[9px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            After · HTML Docs
          </p>
          <div className="relative mx-auto w-full max-w-[11.5rem] rounded-[2rem] border-[5px] border-[#292927] bg-[#4a4a46] p-[2px] shadow-[0_18px_36px_rgba(21,21,19,0.22),inset_0_0_0_1px_rgba(255,255,255,0.24)] sm:max-w-[12.5rem] sm:rounded-[2.35rem]">
            <span className="absolute -left-[7px] top-20 h-10 w-[3px] rounded-l-sm bg-[#222220]" aria-hidden="true" />
            <span className="absolute -right-[7px] top-24 h-14 w-[3px] rounded-r-sm bg-[#222220]" aria-hidden="true" />
            <div className="relative aspect-[0.485/1] overflow-hidden rounded-[1.6rem] bg-white text-[#151513] sm:rounded-[1.95rem]">
              <div className="absolute left-1/2 top-1.5 z-10 h-3.5 w-14 -translate-x-1/2 rounded-full bg-[#131312]" aria-hidden="true" />
              <div className="flex items-center justify-between bg-[#f7f7f2] px-3 pb-1.5 pt-3 text-[7px] font-semibold">
                <span>9:41</span>
                <span className="tracking-[0.12em]">● ●</span>
              </div>
              <div className="border-b border-[#151513]/10 bg-[#f7f7f2] px-2.5 pb-2 pt-1">
                <div className="flex h-5 items-center justify-center rounded-md bg-white px-2 text-[6px] text-[#706f67] shadow-[0_1px_2px_rgba(0,0,0,.05)]">
                  html-docs.com/launch-week
                </div>
              </div>
              <div className="px-3 pb-3 pt-3.5">
                <div className="flex items-start justify-between gap-2 border-b border-[#151513]/10 pb-2.5">
                  <div>
                    <p className="text-[5.5px] font-bold uppercase tracking-[0.15em] text-[#77766e]">Launch brief · Week 34</p>
                    <h3 className="mt-1 font-serif text-[13px] font-semibold leading-[1.05] tracking-[-0.02em]">The plan to ship by Friday.</h3>
                  </div>
                  <span className="grid size-6 shrink-0 place-items-center rounded-md bg-[#f2edc0] text-[8px] font-bold">H</span>
                </div>
                <div className="mt-2.5 grid grid-cols-2 bg-[#151513] px-2.5 py-2 text-white">
                  <div>
                    <p className="text-[4.5px] uppercase tracking-[0.12em] text-white/55">Milestones</p>
                    <p className="mt-0.5 font-serif text-[12px] font-semibold">4 days</p>
                  </div>
                  <div className="border-l border-white/15 pl-2.5">
                    <p className="text-[4.5px] uppercase tracking-[0.12em] text-white/55">Owners</p>
                    <p className="mt-0.5 font-serif text-[12px] font-semibold">3 people</p>
                  </div>
                </div>
                <div className="mt-2.5">
                  <p className="text-[5px] font-bold uppercase tracking-[0.14em] text-[#77766e]">Run of show</p>
                  {[
                    ['MON', 'Lock positioning'],
                    ['TUE', 'Publish page + email'],
                    ['WED', 'Brief support'],
                    ['FRI', 'Ship & monitor'],
                  ].map(([day, task]) => (
                    <div key={day} className="grid grid-cols-[1.65rem_1fr] gap-1.5 border-b border-[#151513]/10 py-1.5">
                      <span className="text-[5px] font-bold text-[#77766e]">{day}</span>
                      <span className="text-[6px] font-semibold">{task}</span>
                    </div>
                  ))}
                </div>
                <div className="mt-2 border-l-[3px] border-[#f0dc55] bg-[#faf8e9] px-2 py-1.5">
                  <p className="text-[5px] font-bold uppercase tracking-[0.12em] text-[#77766e]">Top risk</p>
                  <p className="mt-0.5 text-[5.5px] leading-[1.35]">Three analytics events still need QA.</p>
                </div>
              </div>
              <span className="absolute bottom-1 left-1/2 h-1 w-16 -translate-x-1/2 rounded-full bg-[#181817]/80" aria-hidden="true" />
            </div>
          </div>
        </div>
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
    `group inline-flex min-h-10 items-center justify-between gap-3 rounded-md border border-foreground/12 bg-card px-3.5 text-sm font-medium transition-colors hover:border-foreground/25 hover:bg-muted ${linkFocus}`

  const toolLabel = (logo: string, name: string) => (
    <span className="inline-flex items-center gap-2.5">
      <span className="grid size-5 shrink-0 place-items-center rounded-[4px] bg-white">
        <Image src={logo} alt="" width={16} height={16} aria-hidden="true" />
      </span>
      <span>{name}</span>
    </span>
  )

  return (
    <section id="install" aria-labelledby="install-heading" className="border-y border-foreground/10 py-3">
      <div className="grid gap-3 sm:grid-cols-[minmax(12rem,1fr)_auto] sm:items-center">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <h2 id="install-heading" className="font-sans text-sm font-semibold tracking-normal">
            Works with the tools you already use
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-2 min-[480px]:grid-cols-3">
          <a
            href={CLAUDE_CONNECTOR_URL}
            target="_blank"
            rel="noreferrer"
            className={optionClass}
          >
            {toolLabel('/images/tool-logos/claude.svg', 'Claude')}
            <ArrowUpRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
          </a>
          <Link href="/plugins#chatgpt" className={optionClass}>
            {toolLabel('/images/tool-logos/openai.svg', 'ChatGPT')}
            <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
          </Link>
          <Link href="/plugins#instinct" className={optionClass}>
            {toolLabel('/images/tool-logos/instinct.svg', 'Instinct')}
            <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  )
}

function CrossPlatformEcosystemDiagram() {
  const agents = [
    { name: 'ChatGPT', logo: '/images/tool-logos/openai.svg' },
    { name: 'Claude', logo: '/images/tool-logos/claude.svg' },
    { name: 'Codex', logo: '/images/tool-logos/openai.svg' },
    { name: 'OpenClaw', logo: '/images/tool-logos/openclaw.svg' },
  ]

  const agentNode = (agent: (typeof agents)[number], className = '') => (
    <div
      className={`flex items-center gap-2.5 rounded-lg bg-background px-3 py-2.5 text-xs font-semibold shadow-[0_8px_22px_rgba(21,21,19,0.06)] ${className}`}
    >
      <span className="grid size-7 shrink-0 place-items-center rounded-md bg-white">
        <Image src={agent.logo} alt="" width={18} height={18} aria-hidden="true" />
      </span>
      <span>{agent.name}</span>
    </div>
  )

  const driveContents = (
    <div className="overflow-hidden rounded-lg bg-card">
      <div className="flex items-center justify-between border-b border-foreground/10 px-3 py-2.5">
        <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          Shared folders
        </span>
        <span className="flex items-center gap-1 text-[9px] font-medium text-muted-foreground">
          <LockKeyhole className="size-2.5" aria-hidden="true" />
          Your access rules
        </span>
      </div>
      {[
        ['Product', 'launch-brief.html'],
        ['Research', 'customer-notes.md'],
        ['Media', 'product-demo.mp4'],
      ].map(([folder, file], index) => (
        <div
          key={folder}
          className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-3 py-2.5 ${
            index > 0 ? 'border-t border-foreground/8' : ''
          }`}
        >
          <span className="flex min-w-0 items-center gap-2 text-[11px] font-semibold">
            <FolderClosed className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            {folder}
          </span>
          <span className="max-w-32 truncate font-mono text-[8px] text-muted-foreground sm:max-w-none">
            {file}
          </span>
        </div>
      ))}
    </div>
  )

  return (
    <figure
      className="overflow-hidden rounded-xl border border-foreground/10 bg-[#f4f2e8]"
      role="img"
      aria-label="ChatGPT, Claude, Codex, OpenClaw, and people all read and write the same folders and files in a cross-platform HTML Docs artifact drive. Switching agents keeps the shared context intact."
    >
      <div className="flex items-center justify-between gap-4 border-b border-foreground/10 px-4 py-3 sm:px-5">
        <div className="flex items-center gap-2">
          <Globe2 className="size-4" aria-hidden="true" />
          <p className="text-xs font-semibold">Cross-platform artifact ecosystem</p>
        </div>
        <span className="hidden text-[10px] font-medium text-muted-foreground sm:block">
          Same source · every agent
        </span>
      </div>

      <div className="p-4 md:hidden">
        <div className="grid grid-cols-2 gap-2" aria-hidden="true">
          {agents.map((agent) => (
            <div key={agent.name}>{agentNode(agent, 'h-full')}</div>
          ))}
        </div>
        <div className="flex h-11 items-center justify-center" aria-hidden="true">
          <div className="h-full w-px bg-foreground/20" />
          <span className="absolute bg-[#f4f2e8] px-2 text-[9px] font-semibold text-muted-foreground">
            READ + WRITE
          </span>
        </div>
        <div className="rounded-xl bg-citron-wash p-3">
          <div className="mb-3 flex items-center justify-between gap-3 px-1">
            <div>
              <p className="text-[9px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                HTML Docs
              </p>
              <p className="mt-0.5 font-serif text-lg font-semibold">Your artifact drive</p>
            </div>
            <span className="grid size-8 place-items-center rounded-md bg-foreground text-background">
              <FolderClosed className="size-4" aria-hidden="true" />
            </span>
          </div>
          {driveContents}
        </div>
      </div>

      <div className="relative hidden h-[25rem] md:block" aria-hidden="true">
        <svg
          viewBox="0 0 760 400"
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full text-foreground"
        >
          <defs>
            <marker
              id="ecosystem-arrow"
              markerWidth="6"
              markerHeight="6"
              refX="5"
              refY="3"
              orient="auto"
              markerUnits="strokeWidth"
            >
              <path d="M0,0 L6,3 L0,6 Z" fill="currentColor" />
            </marker>
          </defs>
          <g
            fill="none"
            stroke="currentColor"
            strokeOpacity="0.24"
            strokeWidth="1.5"
            markerEnd="url(#ecosystem-arrow)"
          >
            <path d="M160 84 C230 84 221 148 270 157" />
            <path d="M600 84 C530 84 539 148 490 157" />
            <path d="M160 316 C230 316 221 252 270 243" />
            <path d="M600 316 C530 316 539 252 490 243" />
          </g>
          <g
            fill="none"
            stroke="currentColor"
            strokeOpacity="0.12"
            strokeWidth="1"
            strokeDasharray="3 5"
          >
            <path d="M280 175 C226 163 218 104 165 104" />
            <path d="M480 175 C534 163 542 104 595 104" />
            <path d="M280 225 C226 237 218 296 165 296" />
            <path d="M480 225 C534 237 542 296 595 296" />
          </g>
        </svg>

        {agentNode(agents[0], 'absolute left-6 top-12 w-36')}
        {agentNode(agents[1], 'absolute right-6 top-12 w-36')}
        {agentNode(agents[2], 'absolute bottom-12 left-6 w-36')}
        {agentNode(agents[3], 'absolute bottom-12 right-6 w-36')}

        <div className="absolute left-1/2 top-1/2 w-[19rem] -translate-x-1/2 -translate-y-1/2 rounded-xl bg-citron-wash p-3 shadow-[0_16px_34px_rgba(21,21,19,0.08)]">
          <div className="mb-3 flex items-center justify-between gap-3 px-1">
            <div>
              <p className="text-[9px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                HTML Docs
              </p>
              <p className="mt-0.5 font-serif text-xl font-semibold">Your artifact drive</p>
            </div>
            <span className="grid size-9 place-items-center rounded-md bg-foreground text-background">
              <FolderClosed className="size-4" aria-hidden="true" />
            </span>
          </div>
          {driveContents}
        </div>

        <span className="absolute left-1/2 top-5 -translate-x-1/2 bg-[#f4f2e8] px-3 text-[9px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
          Every agent reads the same context
        </span>
        <span className="absolute bottom-5 left-1/2 -translate-x-1/2 bg-[#f4f2e8] px-3 text-[9px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
          Every artifact returns to the same drive
        </span>
      </div>

      <figcaption className="grid gap-3 border-t border-foreground/10 bg-card px-4 py-3 text-[11px] sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-5">
        <span className="font-semibold">Switch the agent. Keep the context, files, and folder structure.</span>
        <span className="flex items-center gap-2 text-muted-foreground">
          <Users className="size-3.5" aria-hidden="true" />
          People stay in the same loop, too.
        </span>
      </figcaption>
    </figure>
  )
}

function CrossPlatformEcosystem() {
  return (
    <section
      aria-labelledby="cross-platform-heading"
      className="border-b border-foreground/10 py-10 sm:py-12"
    >
      <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,0.78fr)_minmax(0,1.22fr)] lg:gap-14">
        <div className="max-w-xl">
          <p className="text-xs font-semibold text-muted-foreground">Cross-platform by design</p>
          <h2
            id="cross-platform-heading"
            className="mt-2 text-balance font-serif text-3xl font-semibold leading-tight tracking-[-0.025em]"
          >
            A cross-platform artifact ecosystem built around your work—not one agent.
          </h2>
          <p className="mt-4 max-w-lg text-sm leading-6 text-muted-foreground">
            Use HTML Docs as the drive for every artifact, file, and folder. Every connected agent
            works from the same organized source, so the context stays consistent as you move
            between tools. You&apos;re never shoehorned into one agent&apos;s private artifact ecosystem.
          </p>

          <dl className="mt-6 max-w-lg border-y border-foreground/10 text-sm">
            <div className="grid gap-1 py-3 sm:grid-cols-[8.5rem_minmax(0,1fr)] sm:gap-4">
              <dt className="font-semibold">Consistent context</dt>
              <dd className="text-muted-foreground">
                Agents see the same current files and folder structure, within the access you set.
              </dd>
            </div>
            <div className="grid gap-1 border-t border-foreground/10 py-3 sm:grid-cols-[8.5rem_minmax(0,1fr)] sm:gap-4">
              <dt className="font-semibold">Agent-independent</dt>
              <dd className="text-muted-foreground">
                Switch, combine, or replace agents without rebuilding your artifact library.
              </dd>
            </div>
            <div className="grid gap-1 border-t border-foreground/10 py-3 sm:grid-cols-[8.5rem_minmax(0,1fr)] sm:gap-4">
              <dt className="font-semibold">Yours to keep</dt>
              <dd className="text-muted-foreground">
                Your durable workspace remains the source of truth across platforms and teams.
              </dd>
            </div>
          </dl>
        </div>

        <CrossPlatformEcosystemDiagram />
      </div>
    </section>
  )
}

function HtmlDocsWorkflow() {
  const steps = [
    {
      title: 'Shape the HTML spec',
      description:
        'Turn the product idea, requirements, flows, and acceptance criteria into one readable document.',
      icon: FileText,
      tone: 'accent',
    },
    {
      title: 'Review and approve',
      description:
        'People comment on exact sections, resolve open questions, and approve the source everyone will use.',
      icon: MessageCircle,
      tone: 'paper',
    },
    {
      title: 'Let the agent build',
      description:
        'The coding agent reads the reviewed spec as implementation context and builds against the agreed decisions.',
      icon: Bot,
      tone: 'ink',
    },
    {
      title: 'Test the product',
      description:
        'The working product reveals new questions. Those findings return to the spec before the next build begins.',
      icon: FileCode2,
      tone: 'paper',
    },
  ] as const

  const nodeClass = (tone: (typeof steps)[number]['tone']) => {
    if (tone === 'ink') return 'bg-foreground text-background'
    if (tone === 'accent') return 'bg-citron-wash text-foreground'
    return 'bg-card text-foreground'
  }

  return (
    <section
      aria-labelledby="workflow-heading"
      className="border-b border-foreground/10 py-10 sm:py-12"
    >
      <div className="grid gap-8 lg:grid-cols-[minmax(0,0.78fr)_minmax(0,1.22fr)] lg:gap-14">
        <div className="max-w-md">
          <p className="text-xs font-semibold text-muted-foreground">Spec-driven development</p>
          <h2
            id="workflow-heading"
            className="mt-2 text-balance font-serif text-3xl font-semibold leading-tight tracking-[-0.025em]"
          >
            One reviewed spec keeps the whole build aligned.
          </h2>
          <p className="mt-4 text-sm leading-6 text-muted-foreground">
            Spec-driven development means carrying the product idea into implementation through
            one shared, reviewable document. HTML Docs makes that spec readable to people and
            agents, so feedback changes the source before code changes the product.
          </p>
        </div>

        <div className="max-w-2xl border-y border-foreground/10 py-5 lg:self-end">
          <p className="text-balance font-serif text-2xl font-semibold leading-snug tracking-[-0.02em]">
            The spec is not a handoff that disappears. It is the shared object the whole build
            keeps returning to.
          </p>
          <p className="mt-3 max-w-xl text-sm leading-6 text-muted-foreground">
            Product intent, human feedback, agent context, and implementation learning stay
            connected to the same HTML Doc.
          </p>
        </div>
      </div>

      <figure
        className="mt-9 rounded-xl border border-foreground/10 bg-[#f4f2e8] p-4 sm:p-6"
        aria-labelledby="workflow-heading workflow-caption"
      >
        <div className="flex flex-col gap-1 border-b border-foreground/10 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs font-semibold">The spec-driven development loop</p>
          <p className="text-xs text-muted-foreground">
            Review → approve → build → learn → review again
          </p>
        </div>

        <div className="mt-5 md:hidden">
          {steps.map((step, index) => {
            const StepIcon = step.icon
            return (
              <div key={step.title}>
                <div className={`rounded-xl p-5 ${nodeClass(step.tone)}`}>
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-xs font-semibold opacity-60">0{index + 1}</span>
                    <StepIcon className="size-5" aria-hidden="true" />
                  </div>
                  <h3 className="mt-8 font-sans text-lg font-semibold tracking-[-0.02em]">
                    {step.title}
                  </h3>
                  <p
                    className={`mt-2 text-sm leading-6 ${
                      step.tone === 'ink' ? 'text-background/70' : 'text-muted-foreground'
                    }`}
                  >
                    {step.description}
                  </p>
                </div>
                {index < steps.length - 1 ? (
                  <div className="flex h-10 items-center justify-center text-muted-foreground">
                    <ArrowRight className="size-4 rotate-90" aria-hidden="true" />
                  </div>
                ) : null}
              </div>
            )
          })}

          <div className="mt-4 flex gap-3 rounded-xl bg-citron-wash px-4 py-3">
            <RefreshCw className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <p className="text-xs leading-5">
              New findings and product decisions loop back into the spec for the next review.
            </p>
          </div>
        </div>

        <div className="mt-6 hidden md:block">
          <div className="grid grid-cols-[minmax(0,1fr)_2.5rem_minmax(0,1fr)_2.5rem_minmax(0,1fr)_2.5rem_minmax(0,1fr)] items-stretch">
            {steps.map((step, index) => {
              const StepIcon = step.icon
              return (
                <div key={step.title} className="contents">
                  <div className={`flex min-h-52 flex-col rounded-xl p-5 ${nodeClass(step.tone)}`}>
                    <div className="flex items-center justify-between gap-4">
                      <span className="text-xs font-semibold opacity-60">0{index + 1}</span>
                      <StepIcon className="size-5" aria-hidden="true" />
                    </div>
                    <div className="mt-auto pt-10">
                      <h3 className="font-sans text-lg font-semibold tracking-[-0.02em]">
                        {step.title}
                      </h3>
                      <p
                        className={`mt-2 text-xs leading-5 ${
                          step.tone === 'ink' ? 'text-background/70' : 'text-muted-foreground'
                        }`}
                      >
                        {step.description}
                      </p>
                    </div>
                  </div>

                  {index < steps.length - 1 ? (
                    <div className="flex items-center justify-center text-muted-foreground">
                      <ArrowRight className="size-4" aria-hidden="true" />
                    </div>
                  ) : null}
                </div>
              )
            })}
          </div>

          <div className="relative h-24" aria-hidden="true">
            <svg
              viewBox="0 0 1000 96"
              preserveAspectRatio="none"
              className="absolute inset-0 h-full w-full text-foreground"
            >
              <defs>
                <marker
                  id="spec-loop-arrow"
                  markerWidth="8"
                  markerHeight="8"
                  refX="7"
                  refY="4"
                  orient="auto"
                  markerUnits="strokeWidth"
                >
                  <path d="M0,0 L8,4 L0,8 Z" fill="currentColor" />
                </marker>
              </defs>
              <path
                d="M940 4 C940 76 60 76 60 4"
                fill="none"
                stroke="currentColor"
                strokeOpacity="0.22"
                strokeWidth="1.5"
                vectorEffect="non-scaling-stroke"
                markerEnd="url(#spec-loop-arrow)"
              />
            </svg>
            <div className="absolute left-1/2 top-12 -translate-x-1/2 bg-[#f4f2e8] px-4 text-center text-xs font-medium text-muted-foreground">
              New findings and product decisions return to the spec.
            </div>
          </div>
        </div>

        <figcaption id="workflow-caption" className="border-t border-foreground/10 pt-4 text-xs leading-5 text-muted-foreground">
          The same HTML Doc carries the product intent, human decisions, agent instructions, and
          what the team learns from the working product.
        </figcaption>
      </figure>
    </section>
  )
}

function TrustedBy() {
  return (
    <section
      aria-labelledby="trusted-by-heading"
      className="border-b border-foreground/10 py-10 sm:py-12"
    >
      <div className="overflow-hidden rounded-xl bg-foreground text-background">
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
      </div>
    </section>
  )
}

function PhoneBriefing() {
  const chatAgents = [
    { name: 'OpenClaw', logo: '/images/tool-logos/openclaw.svg' },
    { name: 'Instinct', logo: '/images/tool-logos/instinct.svg' },
    { name: 'ChatGPT', logo: '/images/tool-logos/openai.svg' },
    { name: 'Claude', logo: '/images/tool-logos/claude.svg' },
  ]

  return (
    <section
      aria-labelledby="phone-briefing-heading"
      className="border-b border-foreground/10 py-10 sm:py-12"
    >
      <div className="grid items-center gap-12 lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)] lg:gap-10">
        <div className="max-w-xl">
          <p className="mb-3 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            From chat to artifact
          </p>
          <h2
            id="phone-briefing-heading"
            className="text-balance font-serif text-3xl font-semibold leading-tight tracking-[-0.025em]"
          >
            Your AI&apos;s best work shouldn&apos;t be buried in chat.
          </h2>
          <p className="mt-4 max-w-lg text-sm leading-6 text-muted-foreground">
            Ask OpenClaw, Instinct, ChatGPT, Claude, or any connected agent to send its work to HTML Docs. The same answer becomes a clean page people can actually scan, discuss, and share.
          </p>

          <dl className="mt-6 grid max-w-lg gap-3 text-sm sm:grid-cols-2">
            <div className="border-t border-foreground/15 pt-3">
              <dt className="text-xs font-semibold text-muted-foreground">In WhatsApp or Telegram</dt>
              <dd className="mt-1 font-medium">One dense message, buried by the next.</dd>
            </div>
            <div className="border-t border-foreground/15 pt-3">
              <dt className="text-xs font-semibold text-muted-foreground">In HTML Docs</dt>
              <dd className="mt-1 font-medium">Clear hierarchy, real structure, one link to share.</dd>
            </div>
          </dl>

          <div className="mt-6 border-t border-foreground/10 pt-4">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Works with the agents you already chat with
            </p>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-3" aria-label="Supported AI agents">
              {chatAgents.map((agent) => (
                <div key={agent.name} className="flex items-center gap-1.5 text-xs font-semibold">
                  <Image src={agent.logo} alt="" width={18} height={18} className="size-4 object-contain" />
                  <span>{agent.name}</span>
                </div>
              ))}
            </div>
          </div>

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
      className="border-b border-foreground/10 py-10 sm:py-12"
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
    <section aria-label="What people are saying" className="py-10 sm:py-12">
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
        <HtmlDocsLogo href="/" variant="storage" size="sm" />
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

      <div className="mx-auto w-full max-w-5xl px-5 pb-8 pt-8 sm:px-8 sm:pb-10 sm:pt-12">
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
              The cross-platform drive for everything you build with AI.
            </h1>
            <p className="mx-auto mt-5 max-w-2xl text-pretty text-base leading-7 text-muted-foreground sm:text-lg lg:mx-0">
              Keep every artifact, file, and folder in one shared source of truth. Move between AI
              agents without losing context or rebuilding your library inside another platform.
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

        <div className="mt-10 sm:mt-12">
          <InstallOptions />
          <CrossPlatformEcosystem />
          <HtmlDocsWorkflow />
          <PhoneBriefing />
          <OrganizationMemory />
          <TrustedBy />
          <Voices />
        </div>

        <footer className="flex items-center gap-5 border-t border-foreground/10 pt-5 text-xs text-muted-foreground">
          <span>© {new Date().getFullYear()} HTML Docs</span>
          <Link href="/privacy" className="hover:text-foreground">Privacy</Link>
          <Link href="/terms" className="hover:text-foreground">Terms</Link>
        </footer>
      </div>
    </main>
  )
}
