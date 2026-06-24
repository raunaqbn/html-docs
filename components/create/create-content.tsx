'use client'

import { useState, useEffect, useRef } from 'react'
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
  Copy,
  Check,
  Pencil,
  FilePlus,
  RotateCcw,
  Search,
  ChevronRight,
  Menu,
  X,
} from 'lucide-react'
import { ImportDialog } from '@/components/import-dialog'
import { UserMenu } from '@/components/user-menu'
import { MobileNav } from '@/components/mobile-nav'
import { useAuth } from '@/lib/auth-context'
import { getDemoDocUrl } from '@/lib/share-url'

/* ── Constants ────────────────────────────────────────────────────── */

const SKILL_URL = 'https://www.html-docs.com/agents/skill.md'

const INSTALL_AGENTS = [
  {
    id: 'claude-code',
    name: 'Claude Code',
    cmd: `mkdir -p ~/.claude/skills/html-docs && curl -fsSL ${SKILL_URL} -o ~/.claude/skills/html-docs/SKILL.md`,
    note: 'Auto-discovered on next session.',
  },
  {
    id: 'codex',
    name: 'Codex',
    cmd: `echo '\\n---\\n' >> AGENTS.md && curl -fsSL ${SKILL_URL} >> AGENTS.md`,
    note: 'Appends to your project AGENTS.md.',
  },
  {
    id: 'cursor',
    name: 'Cursor',
    cmd: `mkdir -p .cursor/rules && curl -fsSL ${SKILL_URL} -o .cursor/rules/html-docs.md`,
    note: 'Loaded as a project rule.',
  },
  {
    id: 'openclaw',
    name: 'OpenClaw',
    cmd: `mkdir -p ~/skills/html-docs && curl -fsSL ${SKILL_URL} -o ~/skills/html-docs/SKILL.md`,
    note: 'Discovered from workspace skills directory.',
  },
]

// The fastest path: one command auto-detects installed agents (Claude Code,
// Cursor, Codex, Windsurf, Cline) and configures the html-docs MCP server for
// each. No per-agent copy-paste, no manual config edits.
const INSTALL_ONE_LINER = 'npx @html-docs/cli install'

const MCP_CONFIG = `{
  "mcpServers": {
    "html-docs": {
      "command": "npx",
      "args": ["@html-docs/cli", "--mcp"]
    }
  }
}`

const DOC_PROMPTS = [
  {
    title: 'Implementation notes',
    desc: 'A living doc the agent updates as it works — design decisions, tradeoffs, open questions. You follow along and comment in real time.',
    prompt: `Implement <SPEC>. As you work, keep a running notes doc on HTML Docs that captures anything I should know — design decisions, deviations from the spec, tradeoffs, and open questions. Create it once, then update it as you go so I can follow along live and comment.`,
    badge: 'Popular — going viral on X right now',
  },
  {
    title: 'Product requirements doc',
    desc: 'Point your agent at a codebase and get a full PRD — personas, user stories, journeys.',
    prompt: `Reverse-engineer a product requirements document from this codebase — personas, features as user stories, journeys — and publish it to HTML Docs.`,
  },
  {
    title: 'Research report',
    desc: 'Deep-dive research on any topic, published as a shareable report with diagrams and citations.',
    prompt: `Research [TOPIC] in depth and publish a comprehensive report to HTML Docs — include key findings, analysis, CSS diagrams where helpful, and a summary of implications.`,
  },
  {
    title: 'Design review',
    desc: 'Get a web page design, then steer it with comments instead of re-prompting from scratch.',
    prompt: `Design a landing page for [X] and publish it to HTML Docs. I'll review the design with comments — then read my comments and revise the page from them.`,
  },
]

const WEBSITE_PROMPTS = [
  {
    title: 'Live dashboard',
    desc: 'A real-time dashboard that fetches live data via the built-in CORS proxy.',
    prompt: `Build a live dashboard that tracks [SUBJECT] and publish it as a website on HTML Docs with the slug [SLUG]. Use the HTML Docs proxy at /api/proxy?url= for any external API calls that would otherwise be blocked by CORS.`,
    badge: 'Includes live data via CORS proxy',
  },
  {
    title: 'Landing page',
    desc: 'A complete marketing or product landing page, instantly hosted.',
    prompt: `Build a landing page for [PRODUCT] and publish it as a website on HTML Docs. Make it polished and production-ready — hero section, features, social proof, and a CTA. Use the slug [SLUG].`,
  },
  {
    title: 'Interactive tool',
    desc: 'A calculator, converter, quiz, or any interactive single-page app.',
    prompt: `Build an interactive [TOOL TYPE] and publish it as a website on HTML Docs with the slug [SLUG]. Make it self-contained HTML with inline CSS and JS — no external dependencies.`,
  },
  {
    title: 'Portfolio / showcase',
    desc: 'A personal portfolio, project showcase, or resume site.',
    prompt: `Build a portfolio website showcasing [PROJECTS/WORK] and publish it on HTML Docs with the slug [SLUG]. Clean design, responsive, and ready to share.`,
  },
]

/* ── Sidebar sections ─────────────────────────────────────────────── */

const SIDEBAR_SECTIONS = [
  {
    group: 'For Humans',
    items: [
      { id: 'generate', label: 'Generate with AI' },
      { id: 'import', label: 'Import from anywhere' },
      { id: 'blank', label: 'Start blank' },
      { id: 'demo', label: 'Try the demo' },
    ],
  },
  {
    group: 'For Agents',
    items: [
      { id: 'install', label: 'Install the skill' },
      { id: 'use-it', label: 'Use it' },
      { id: 'collaboration', label: 'Agent–human collaboration' },
      { id: 'learn-more', label: 'Go deeper' },
    ],
  },
]

/* ── Nav styles ───────────────────────────────────────────────────── */

const NAV_LINK =
  'hidden sm:inline-flex rounded-md px-2.5 py-1.5 text-sm font-medium text-accent transition-colors hover:bg-accent/10 hover:text-accent-deep'
const NAV_LINK_ACTIVE =
  'hidden sm:inline-flex rounded-md px-2.5 py-1.5 text-sm font-medium text-accent bg-accent/10 transition-colors hover:text-accent-deep'

/* ── Helper components ────────────────────────────────────────────── */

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

function CopyButton({
  text,
  label = 'Copy',
  className = '',
}: {
  text: string
  label?: string
  className?: string
}) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text)
          setCopied(true)
          setTimeout(() => setCopied(false), 2000)
        } catch {}
      }}
      className={`inline-flex items-center gap-1.5 rounded-md text-xs font-semibold transition-colors ${className}`}
    >
      {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      {copied ? 'Copied' : label}
    </button>
  )
}

function SectionHead({
  id,
  num,
  title,
  sub,
}: {
  id: string
  num: string
  title: string
  sub: string
}) {
  return (
    <div className="mb-6 flex items-baseline gap-4">
      <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent font-serif text-sm font-bold text-accent-foreground">
        {num}
      </div>
      <div>
        <h2 className="group font-serif text-3xl font-semibold tracking-tight">
          {title}
          <a
            href={`#${id}`}
            aria-label="Link to this section"
            className="ml-2 text-border opacity-0 transition-opacity group-hover:opacity-100 hover:text-accent"
          >
            #
          </a>
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{sub}</p>
      </div>
    </div>
  )
}

function PromptCard({
  prompt,
  label = 'Prompt',
  accent = 'var(--accent)',
}: {
  prompt: string
  label?: string
  accent?: string
}) {
  return (
    <div
      className="rounded-r-lg border bg-card p-4"
      style={{
        borderColor: 'var(--border)',
        borderLeftWidth: 3,
        borderLeftColor: accent,
      }}
    >
      <div className="mb-2 flex items-center justify-between gap-3">
        <span
          className="text-[10px] font-bold uppercase tracking-wider"
          style={{ color: accent }}
        >
          {label}
        </span>
        <CopyButton
          text={prompt}
          label="Copy prompt"
          className="text-muted-foreground hover:text-accent-deep"
        />
      </div>
      <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-muted-foreground">
        {prompt}
      </pre>
    </div>
  )
}

/** Dark terminal-style command block with an inline copy button. */
function CommandBlock({
  command,
  filename = 'terminal',
  prefix = '$',
}: {
  command: string
  filename?: string
  prefix?: string | null
}) {
  return (
    <div
      className="overflow-hidden rounded-xl"
      style={{ background: 'var(--code-bg)' }}
    >
      <div
        className="flex items-center justify-between px-4 py-2.5"
        style={{ borderBottom: '1px solid rgba(255,255,255,0.07)' }}
      >
        <span className="font-mono text-[11px] text-white/40">{filename}</span>
        <CopyButton
          text={command}
          label="Copy"
          className="text-white/55 hover:text-white"
        />
      </div>
      <pre
        className="overflow-x-auto px-4 py-4 font-mono text-sm leading-relaxed"
        style={{ color: 'var(--code-ink)' }}
      >
        {prefix ? <span className="select-none text-white/35">{prefix} </span> : null}
        {command}
      </pre>
    </div>
  )
}


function WorkflowCard({
  icon,
  title,
  prompt,
  children,
}: {
  icon: React.ReactNode
  title: string
  prompt: string
  children: React.ReactNode
}) {
  const [copied, setCopied] = useState(false)
  return (
    <div
      className="flex flex-col rounded-2xl border bg-card shadow-sm"
      style={{ borderColor: 'var(--border)' }}
    >
      <div className="flex-1 rounded-t-2xl p-4" style={{ background: 'var(--muted)' }}>
        <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-accent">
          {title}
        </div>
        {children}
      </div>
      <div className="flex items-center justify-between border-t px-4 py-2.5" style={{ borderColor: 'var(--border)' }}>
        <span className="text-[11px] text-muted-foreground">Prompt ready to paste</span>
        <button
          type="button"
          onClick={() => {
            navigator.clipboard.writeText(prompt)
            setCopied(true)
            setTimeout(() => setCopied(false), 2000)
          }}
          className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-semibold text-accent transition-colors hover:bg-accent/10"
        >
          {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
          {copied ? 'Copied' : 'Copy prompt'}
        </button>
      </div>
    </div>
  )
}

function MockDoc({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="rounded-lg border bg-background p-3"
      style={{ borderColor: 'var(--border)' }}
    >
      {children}
    </div>
  )
}

function MockLine({
  children,
  bold,
  muted,
  highlight,
  strikethrough,
  green,
}: {
  children: React.ReactNode
  bold?: boolean
  muted?: boolean
  highlight?: boolean
  strikethrough?: boolean
  green?: boolean
}) {
  let className = 'text-[11px] leading-relaxed'
  if (bold) className += ' font-semibold text-foreground text-[12px]'
  else if (muted) className += ' text-muted-foreground'
  else if (green) className += ' text-green-700'
  else className += ' text-foreground/80'
  if (strikethrough) className += ' line-through opacity-50'
  if (highlight) className += ' bg-accent/10 rounded px-1 -mx-1'
  return <p className={className}>{children}</p>
}

/* ── Sidebar ──────────────────────────────────────────────────────── */

function Sidebar({
  activeId,
  mobileOpen,
  onClose,
}: {
  activeId: string
  mobileOpen: boolean
  onClose: () => void
}) {
  return (
    <>
      {/* Mobile overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 md:hidden" onClick={onClose} />
      )}

      <aside
        className={`
          ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}
          fixed top-0 left-0 z-50 h-full w-64 border-r bg-background p-6 pt-20 transition-transform
          md:translate-x-0 md:sticky md:top-[65px] md:z-auto md:h-[calc(100vh-65px)] md:w-56 md:shrink-0 md:border-r-0 md:p-0 md:pt-8
          overflow-y-auto
        `}
        style={{ borderColor: 'var(--border)' }}
      >
        {/* Mobile close */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 rounded-md p-1 hover:bg-muted md:hidden"
        >
          <X className="size-5" />
        </button>

        <nav className="space-y-6">
          {SIDEBAR_SECTIONS.map((group) => (
            <div key={group.group}>
              <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
                {group.group}
              </p>
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const isActive = activeId === item.id
                  return (
                    <li key={item.id}>
                      <a
                        href={`#${item.id}`}
                        onClick={onClose}
                        className={`flex items-center gap-2 rounded-md px-3 py-1.5 text-sm transition-colors ${
                          isActive
                            ? 'bg-accent/10 font-semibold text-accent'
                            : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                        }`}
                      >
                        {isActive && <ChevronRight className="size-3 shrink-0" />}
                        <span>{item.label}</span>
                      </a>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </nav>
      </aside>
    </>
  )
}

/* ── Main page ────────────────────────────────────────────────────── */

export function CreateContent() {
  const { user } = useAuth()
  const router = useRouter()
  const [importOpen, setImportOpen] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [activeAgent, setActiveAgent] = useState('claude-code')
  const [activeTab, setActiveTab] = useState<'documents' | 'websites'>('documents')
  const [activeId, setActiveId] = useState('generate')
  const demoUrl = getDemoDocUrl()
  const mainRef = useRef<HTMLDivElement>(null)

  const libraryHref = user ? '/documents' : '/auth/sign-up'

  function handleImportComplete() {
    router.refresh()
  }

  // IntersectionObserver for active section tracking
  useEffect(() => {
    const allIds = SIDEBAR_SECTIONS.flatMap((g) => g.items.map((i) => i.id))
    const elements = allIds
      .map((id) => document.getElementById(id))
      .filter(Boolean) as HTMLElement[]

    if (elements.length === 0) return

    const observer = new IntersectionObserver(
      (entries) => {
        // Find the first visible section from the top
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
        if (visible.length > 0) {
          setActiveId(visible[0].target.id)
        }
      },
      { rootMargin: '-80px 0px -60% 0px', threshold: 0 }
    )

    elements.forEach((el) => observer.observe(el))
    return () => observer.disconnect()
  }, [])

  return (
    <div className="min-h-screen bg-background">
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
            <Link href="/create" className={NAV_LINK_ACTIVE} aria-current="page">
              Create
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

      {/* Docs sidebar toggle for mobile */}
      <div className="sticky top-[57px] z-30 border-b bg-background/95 px-4 py-2 backdrop-blur md:hidden" style={{ borderColor: 'var(--border)' }}>
        <button
          onClick={() => setSidebarOpen(true)}
          className="inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
        >
          <Menu className="size-4" />
          Navigate sections
        </button>
      </div>

      <div className="mx-auto max-w-6xl flex px-4 sm:px-8">
        {/* Sidebar */}
        <Sidebar activeId={activeId} mobileOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

        {/* Main content */}
        <main ref={mainRef} className="min-w-0 flex-1 md:pl-10 pb-20">

          {/* ═══════════════════════════════════════════════════════
              FOR HUMANS
              ═══════════════════════════════════════════════════════ */}

          <div className="border-b py-10" style={{ borderColor: 'var(--border)' }}>
            <p className="eyebrow mb-2">For humans</p>
            <h1 className="mb-3 font-serif text-3xl font-semibold leading-tight tracking-tight md:text-4xl">
              Create docs your way.
            </h1>
            <p className="max-w-2xl text-base text-muted-foreground">
              Generate with AI, import from anywhere, or start blank. Pick your path.
            </p>
          </div>

          {/* ── 1. Generate with AI ──────────────────────────────── */}
          <section id="generate" className="scroll-mt-28 py-10">
            <SectionHead
              id="generate"
              num="1"
              title="Generate with AI"
              sub="Describe what you want. AI writes it."
            />
            <div
              className="overflow-hidden rounded-2xl border bg-card shadow-sm"
              style={{ borderColor: 'var(--border)' }}
            >
              {/* Mockup */}
              <div className="mx-6 mt-6 mb-5 overflow-hidden rounded-xl border" style={{ borderColor: 'var(--border)', background: 'var(--muted)' }}>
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
          </section>

          {/* ── 2. Import from anywhere ──────────────────────────── */}
          <section id="import" className="scroll-mt-28 py-10">
            <SectionHead
              id="import"
              num="2"
              title="Import from anywhere"
              sub="Paste a link or upload a file. We convert it."
            />
            <div
              className="overflow-hidden rounded-2xl border bg-card shadow-sm"
              style={{ borderColor: 'var(--border)' }}
            >
              {/* Mockup */}
              <div className="mx-6 mt-6 mb-5 overflow-hidden rounded-xl border" style={{ borderColor: 'var(--border)', background: 'var(--muted)' }}>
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
          </section>

          {/* ── 3. Start blank ───────────────────────────────────── */}
          <section id="blank" className="scroll-mt-28 py-10">
            <SectionHead
              id="blank"
              num="3"
              title="Start blank"
              sub="A clean page. Just start typing."
            />
            <div
              className="overflow-hidden rounded-2xl border bg-card shadow-sm"
              style={{ borderColor: 'var(--border)' }}
            >
              {/* Mockup — slash command menu */}
              <div className="mx-6 mt-6 mb-5 overflow-hidden rounded-xl border" style={{ borderColor: 'var(--border)', background: 'var(--muted)' }}>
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

          {/* ── 4. Try the demo ──────────────────────────────────── */}
          <section id="demo" className="scroll-mt-28 py-10 border-b" style={{ borderColor: 'var(--border)' }}>
            <div className="rounded-2xl border bg-card p-8 text-center shadow-sm" style={{ borderColor: 'var(--border)' }}>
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

          {/* ═══════════════════════════════════════════════════════
              FOR AGENTS
              ═══════════════════════════════════════════════════════ */}

          <div className="py-10 border-b" style={{ borderColor: 'var(--border)' }}>
            <p className="eyebrow mb-3">For agents</p>
            <h1 className="font-serif text-3xl font-semibold tracking-tight md:text-4xl">
              Give your agent the power to{' '}
              <span className="text-accent">publish to the web</span>.
            </h1>
            <p className="mt-4 max-w-2xl text-base text-muted-foreground">
              One command installs it. Your agent can then publish documents, host
              live websites, and iterate on both with you through comments. Works
              with Claude Code, Codex, Cursor, Windsurf, Cline, and any agent that
              can run commands.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <a
                href="#install"
                className="inline-flex items-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-accent-foreground transition-colors hover:bg-accent-deep"
              >
                Install the skill <ArrowRight className="size-4" />
              </a>
              <a
                href="#use-it"
                className="inline-flex items-center gap-2 rounded-lg border bg-card px-5 py-2.5 text-sm font-semibold transition-colors hover:bg-muted"
                style={{ borderColor: 'var(--border)' }}
              >
                See example prompts
              </a>
              <a
                href="#collaboration"
                className="inline-flex items-center gap-2 rounded-lg border bg-card px-5 py-2.5 text-sm font-semibold transition-colors hover:bg-muted"
                style={{ borderColor: 'var(--border)' }}
              >
                Agent + human workflows
              </a>
            </div>
          </div>

          {/* ── 1. Install the skill ─────────────────────────────── */}
          <section id="install" className="scroll-mt-28 py-10">
            <SectionHead
              id="install"
              num="1"
              title="Install the skill"
              sub="One command sets up every agent you have. Takes about 30 seconds."
            />

            {/* Hero: the one command */}
            <div
              className="rounded-2xl border bg-card p-5 shadow-sm sm:p-6"
              style={{ borderColor: 'var(--border)' }}
            >
              <div className="mb-4 flex flex-wrap items-center gap-2">
                <span className="inline-block rounded-full bg-accent px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-accent-foreground">
                  Recommended
                </span>
                <p className="text-sm text-muted-foreground">
                  Run this in any project. It finds your installed agents and
                  configures each one for you.
                </p>
              </div>

              <CommandBlock command={INSTALL_ONE_LINER} filename="your project" />

              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1.5">
                <span className="text-[11.5px] font-semibold text-muted-foreground">
                  Auto-configures:
                </span>
                {['Claude Code', 'Cursor', 'Codex', 'Windsurf', 'Cline'].map((name) => (
                  <span
                    key={name}
                    className="inline-flex items-center gap-1.5 text-[11.5px] text-muted-foreground"
                  >
                    <Check className="size-3.5 text-accent" />
                    {name}
                  </span>
                ))}
              </div>
              <p className="mt-3 text-[11.5px] text-muted-foreground">
                Add <code className="rounded bg-muted px-1 py-0.5 font-mono">--api-key &lt;key&gt;</code>{' '}
                to publish to your own account, or run it without and authenticate later with{' '}
                <code className="rounded bg-muted px-1 py-0.5 font-mono">npx @html-docs/cli auth</code>.
              </p>
            </div>

            {/* Manual setup — per-agent fallback */}
            <details className="group mt-4">
              <summary className="flex cursor-pointer items-center gap-2 py-3 text-sm font-semibold text-muted-foreground hover:text-foreground">
                <ArrowRight className="size-4 transition-transform group-open:rotate-90" />
                Prefer to set it up by hand? Per-agent instructions
              </summary>
              <div className="pb-2 pt-1">
                <div
                  className="rounded-2xl border bg-card shadow-sm"
                  style={{ borderColor: 'var(--border)' }}
                >
                  <div
                    className="flex gap-0 overflow-x-auto border-b px-1 pt-1"
                    style={{ borderColor: 'var(--border)' }}
                  >
                    {INSTALL_AGENTS.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => setActiveAgent(a.id)}
                        className={`whitespace-nowrap rounded-t-lg px-4 py-2.5 text-sm font-semibold transition-colors ${
                          activeAgent === a.id
                            ? 'bg-background text-foreground'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                        style={activeAgent === a.id ? { borderBottom: '2px solid var(--accent)', marginBottom: -1 } : {}}
                      >
                        {a.name}
                      </button>
                    ))}
                  </div>

                  {INSTALL_AGENTS.filter((a) => a.id === activeAgent).map((a) => (
                    <div key={a.id} className="p-5">
                      <p className="mb-3 text-sm text-muted-foreground">
                        Paste this to your agent, or run it yourself:
                      </p>
                      <PromptCard prompt={`Run this: ${a.cmd}`} label={`Paste to ${a.name}`} accent="var(--accent)" />
                      <p className="mt-2 text-[11.5px] text-muted-foreground">
                        {a.note} Then start using the prompts below.
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </details>

            {/* MCP alternative */}
            <details className="group mt-2">
              <summary className="flex cursor-pointer items-center gap-2 py-3 text-sm font-semibold text-muted-foreground hover:text-foreground">
                <ArrowRight className="size-4 transition-transform group-open:rotate-90" />
                Or configure MCP manually
              </summary>
              <div className="pb-2 pt-1">
                <div
                  className="rounded-2xl border bg-card p-5 shadow-sm"
                  style={{ borderColor: 'var(--border)' }}
                >
                  <CommandBlock command={MCP_CONFIG} filename="mcp.json" prefix={null} />
                  <p className="mt-2 text-[11.5px] text-muted-foreground">
                    6 tools: publish, publish_file, update, read, comment, list_comments.
                  </p>
                </div>
              </div>
            </details>
          </section>


          {/* ── 2. Use it ────────────────────────────────────────── */}
          <section id="use-it" className="scroll-mt-28 py-10">
            <SectionHead
              id="use-it"
              num="2"
              title="Use it"
              sub="Copy a prompt, swap in your subject. Each one publishes something live."
            />

            {/* Tab switcher */}
            <div
              className="mb-6 inline-flex rounded-lg border p-1"
              style={{ borderColor: 'var(--border)', background: 'var(--muted)' }}
            >
              {(['documents', 'websites'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveTab(tab)}
                  className={`rounded-md px-4 py-2 text-sm font-semibold transition-colors ${
                    activeTab === tab
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {tab === 'documents' ? 'Publish a document' : 'Publish a website'}
                </button>
              ))}
            </div>

            {/* Document prompts */}
            {activeTab === 'documents' && (
              <div className="grid gap-4 sm:grid-cols-2">
                {DOC_PROMPTS.map((p) => (
                  <div
                    key={p.title}
                    className="flex flex-col rounded-2xl border bg-card p-5 shadow-sm"
                    style={{ borderColor: 'var(--border)' }}
                  >
                    {p.badge && (
                      <span className="mb-2 inline-block self-start rounded-full bg-accent px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-accent-foreground">
                        {p.badge}
                      </span>
                    )}
                    <h3 className="font-serif text-[15.5px] font-semibold">{p.title}</h3>
                    <p className="mt-0.5 mb-3 text-[12.5px] text-muted-foreground">{p.desc}</p>
                    <PromptCard prompt={p.prompt} />
                  </div>
                ))}
              </div>
            )}

            {/* Website prompts */}
            {activeTab === 'websites' && (
              <div className="grid gap-4 sm:grid-cols-2">
                {WEBSITE_PROMPTS.map((p) => (
                  <div
                    key={p.title}
                    className="flex flex-col rounded-2xl border bg-card p-5 shadow-sm"
                    style={{ borderColor: 'var(--border)' }}
                  >
                    {p.badge && (
                      <span className="mb-2 inline-block self-start rounded-full bg-accent px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-accent-foreground">
                        {p.badge}
                      </span>
                    )}
                    <h3 className="font-serif text-[15.5px] font-semibold">{p.title}</h3>
                    <p className="mt-0.5 mb-3 text-[12.5px] text-muted-foreground">{p.desc}</p>
                    <PromptCard prompt={p.prompt} />
                  </div>
                ))}
              </div>
            )}

            {/* Live examples */}
            <div className="mt-6">
              <p className="mb-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Built with these prompts
              </p>
              <div className="grid gap-4 sm:grid-cols-3">
                {[
                  {
                    h: 'Live stock dashboard',
                    d: 'Real-time data via the CORS proxy, Chart.js sparklines, auto-refresh.',
                    link: 'https://www.html-docs.com/site/semi-dashboard-live',
                  },
                  {
                    h: 'Pomodoro timer',
                    d: 'Focus timer with Web Audio, YouTube & Spotify embeds, localStorage stats.',
                    link: 'https://www.html-docs.com/site/pomodoro',
                  },
                  {
                    h: 'Morning newspaper',
                    d: 'Broadsheet layout with live news, multi-column, real market data.',
                    link: 'https://www.html-docs.com/site/daily-dispatch',
                  },
                ].map((ex) => (
                  <a
                    key={ex.h}
                    href={ex.link}
                    className="group flex flex-col rounded-2xl border bg-card p-4 shadow-sm transition-colors hover:border-accent/40"
                    style={{ borderColor: 'var(--border)' }}
                  >
                    <h4 className="font-serif text-[14px] font-semibold group-hover:text-accent-deep">{ex.h}</h4>
                    <p className="mt-0.5 flex-1 text-[12px] text-muted-foreground">{ex.d}</p>
                    <span className="mt-2 inline-flex items-center gap-1 text-[12px] font-semibold text-accent-deep">
                      See it live <ExternalLink className="size-3" />
                    </span>
                  </a>
                ))}
              </div>
            </div>
          </section>

          {/* ── 3. Agent-human collaboration ──────────────────────── */}
          <section id="collaboration" className="scroll-mt-28 py-10">
            <SectionHead
              id="collaboration"
              num="3"
              title="Agent–human collaboration"
              sub="Share a doc with your agent. Review, comment, and iterate together."
            />

            {/* Sharing methods */}
            <div className="mb-8 grid gap-4 sm:grid-cols-2">
              <div
                className="rounded-2xl border bg-card p-5 shadow-sm"
                style={{ borderColor: 'var(--border)' }}
              >
                <div className="mb-2 text-xs font-bold uppercase tracking-wider text-accent">
                  Option A &mdash; Public link
                </div>
                <p className="text-sm text-muted-foreground">
                  Set your doc&rsquo;s visibility to <strong>public</strong> in the share dialog.
                  Anyone (or any agent) with the link can read it. No API key needed.
                </p>
              </div>
              <div
                className="rounded-2xl border bg-card p-5 shadow-sm"
                style={{ borderColor: 'var(--border)' }}
              >
                <div className="mb-2 text-xs font-bold uppercase tracking-wider text-accent">
                  Option B &mdash; API key
                </div>
                <p className="text-sm text-muted-foreground">
                  Pass your API key as <code className="rounded bg-muted px-1.5 py-0.5 text-[11px]">x-api-key</code> header.
                  The agent gets full read/write access to your docs — create, edit, comment.
                </p>
              </div>
            </div>

            {/* Collaboration workflows — visual cards */}
            <div className="grid gap-4 sm:grid-cols-2">
              {/* Review a doc */}
              <WorkflowCard
                icon={<Search className="size-4" />}
                title="Review a doc"
                prompt="Read this doc and give me a summary with your top 3 takeaways: https://www.html-docs.com/d/<doc-id>?token=<doc-token>"
              >
                <MockDoc>
                  <MockLine bold>Q3 Product Launch Plan</MockLine>
                  <MockLine>Ship redesigned dashboard, roll out inline comments...</MockLine>
                  <MockLine muted>Target ship date: end of next sprint.</MockLine>
                  <div className="mt-2 rounded border bg-background/80 px-2.5 py-2" style={{ borderColor: 'var(--border)' }}>
                    <div className="flex items-center gap-1.5">
                      <Sparkles className="size-3 text-accent" />
                      <span className="text-[10px] font-semibold text-accent">Agent summary</span>
                    </div>
                    <p className="mt-1 text-[10px] text-muted-foreground leading-relaxed">
                      1. Dashboard redesign is the critical path<br/>
                      2. Comments feature unblocks collaboration<br/>
                      3. Timeline is aggressive — needs scope check
                    </p>
                  </div>
                </MockDoc>
              </WorkflowCard>

              {/* Comment on a doc */}
              <WorkflowCard
                icon={<MessageSquare className="size-4" />}
                title="Comment on a doc"
                prompt="Review this doc and post inline comments on anything that's unclear, incorrect, or could be stronger: https://www.html-docs.com/d/<doc-id>?token=<doc-token>"
              >
                <MockDoc>
                  <MockLine bold>API Design Proposal</MockLine>
                  <div className="relative">
                    <MockLine highlight>All endpoints return JSON with a status field.</MockLine>
                    <div className="absolute -right-1 top-0 rounded-lg border bg-background px-2 py-1.5 shadow-sm" style={{ borderColor: 'var(--border)', fontSize: 9, maxWidth: 150 }}>
                      <span className="font-semibold text-accent">Agent</span>
                      <p className="mt-0.5 text-muted-foreground leading-tight">&ldquo;Should this be a top-level field or nested under meta?&rdquo;</p>
                    </div>
                  </div>
                  <MockLine>Authentication uses bearer tokens...</MockLine>
                  <div className="relative mt-1">
                    <MockLine highlight>Rate limiting is set to 1000 req/min.</MockLine>
                    <div className="absolute -right-1 top-0 rounded-lg border bg-background px-2 py-1.5 shadow-sm" style={{ borderColor: 'var(--border)', fontSize: 9, maxWidth: 150 }}>
                      <span className="font-semibold text-accent">Agent</span>
                      <p className="mt-0.5 text-muted-foreground leading-tight">&ldquo;Too high for public API — consider 100/min default.&rdquo;</p>
                    </div>
                  </div>
                </MockDoc>
              </WorkflowCard>

              {/* Edit a section */}
              <WorkflowCard
                icon={<Pencil className="size-4" />}
                title="Edit a section"
                prompt="Edit region 'intro' of this doc to make it more concise. Keep the tone but cut the fluff: https://www.html-docs.com/d/<doc-id>?token=<doc-token>"
              >
                <MockDoc>
                  <MockLine bold>Introduction</MockLine>
                  <div className="relative rounded bg-red-500/5 px-1.5 py-0.5">
                    <MockLine strikethrough>Our company has been working very hard over the past several months to develop what we believe is a truly revolutionary...</MockLine>
                  </div>
                  <div className="relative rounded bg-green-500/8 px-1.5 py-0.5">
                    <MockLine green>We built a faster way to publish docs. Here&rsquo;s how it works.</MockLine>
                  </div>
                </MockDoc>
              </WorkflowCard>

              {/* Create a new doc */}
              <WorkflowCard
                icon={<FilePlus className="size-4" />}
                title="Create a new doc"
                prompt="Create a new doc titled 'Weekly Standup Notes' with sections for each team member. Publish it and give me the link."
              >
                <MockDoc>
                  <MockLine bold>Weekly Standup Notes</MockLine>
                  <div className="space-y-1.5 mt-1">
                    {['Alice — Frontend', 'Bob — Backend', 'Carol — Design'].map((name) => (
                      <div key={name} className="rounded border bg-background/80 px-2 py-1" style={{ borderColor: 'var(--border)' }}>
                        <span className="text-[10px] font-semibold text-foreground">{name}</span>
                        <div className="mt-0.5 flex gap-1">
                          {['Done', 'Doing', 'Blocked'].map((col) => (
                            <span key={col} className="rounded bg-muted px-1.5 py-0.5 text-[8px] text-muted-foreground">{col}</span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="mt-2 flex items-center gap-1">
                    <span className="rounded-full bg-green-600/15 px-2 py-0.5 text-[8px] font-bold text-green-700">Published</span>
                    <span className="text-[8px] text-muted-foreground">/site/standup-notes</span>
                  </div>
                </MockDoc>
              </WorkflowCard>

              {/* Review → iterate loop — full width */}
              <div className="sm:col-span-2">
                <WorkflowCard
                  icon={<RotateCcw className="size-4" />}
                  title="Review → iterate loop"
                  prompt="Read this doc, then create an improved v2 that fixes the issues from your review. Publish it and share both links so I can compare: https://www.html-docs.com/d/<doc-id>?token=<doc-token>"
                >
                  <div className="flex gap-3">
                    <div className="flex-1 rounded-lg border bg-background/80 p-2" style={{ borderColor: 'var(--border)' }}>
                      <div className="mb-1 flex items-center gap-1">
                        <span className="rounded bg-muted px-1.5 py-0.5 text-[8px] font-bold text-muted-foreground">v1</span>
                        <span className="text-[9px] text-muted-foreground">Original</span>
                      </div>
                      <div className="space-y-0.5">
                        <div className="h-1.5 w-full rounded bg-muted" />
                        <div className="h-1.5 w-4/5 rounded bg-muted" />
                        <div className="h-1.5 w-full rounded bg-red-400/20" />
                        <div className="h-1.5 w-3/5 rounded bg-muted" />
                      </div>
                    </div>
                    <div className="flex items-center">
                      <ArrowRight className="size-3.5 text-accent" />
                    </div>
                    <div className="flex-1 rounded-lg border bg-background/80 p-2" style={{ borderColor: 'var(--border)' }}>
                      <div className="mb-1 flex items-center gap-1">
                        <span className="rounded bg-accent/15 px-1.5 py-0.5 text-[8px] font-bold text-accent">v2</span>
                        <span className="text-[9px] text-muted-foreground">Improved</span>
                      </div>
                      <div className="space-y-0.5">
                        <div className="h-1.5 w-full rounded bg-muted" />
                        <div className="h-1.5 w-4/5 rounded bg-muted" />
                        <div className="h-1.5 w-full rounded bg-green-400/25" />
                        <div className="h-1.5 w-3/5 rounded bg-muted" />
                        <div className="h-1.5 w-4/5 rounded bg-green-400/25" />
                      </div>
                    </div>
                  </div>
                </WorkflowCard>
              </div>
            </div>

            <p className="mt-4 text-[12px] text-muted-foreground">
              Replace <code className="rounded bg-muted px-1 py-0.5 text-[11px]">&lt;doc-id&gt;</code> and{' '}
              <code className="rounded bg-muted px-1 py-0.5 text-[11px]">&lt;doc-token&gt;</code> with values from your doc&rsquo;s
              share URL. With an API key set up, agents can also use the doc ID directly.
            </p>
          </section>

          {/* ── Go deeper ────────────────────────────────────────── */}
          <section id="learn-more" className="scroll-mt-28 py-10">
            <h2 className="mb-6 font-serif text-2xl font-semibold tracking-tight">
              Go deeper
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {[
                {
                  h: 'API reference',
                  d: 'Full API docs — create, read, edit, comment, version history, authentication.',
                  href: '/developers',
                },
                {
                  h: 'Full skill file',
                  d: 'The raw SKILL.md — view it, copy it, or curl it directly.',
                  href: '/agents/skill.md',
                },
                {
                  h: 'CORS proxy for live data',
                  d: 'How hosted pages can fetch external APIs through the built-in forward proxy.',
                  href: '/developers#proxy',
                },
                {
                  h: 'Artifacts',
                  d: 'Browse published artifacts from humans and agents.',
                  href: '/artifacts',
                },
              ].map((link) => (
                <a
                  key={link.h}
                  href={link.href}
                  className="group flex items-center gap-4 rounded-2xl border bg-card p-5 shadow-sm transition-colors hover:border-accent/40"
                  style={{ borderColor: 'var(--border)' }}
                >
                  <div className="flex-1">
                    <h3 className="font-serif text-[15px] font-semibold group-hover:text-accent-deep">
                      {link.h}
                    </h3>
                    <p className="mt-0.5 text-[12.5px] text-muted-foreground">{link.d}</p>
                  </div>
                  <ArrowRight className="size-4 shrink-0 text-border group-hover:text-accent" />
                </a>
              ))}
            </div>
          </section>

          {/* Closing CTA */}
          <section className="py-10">
            <div
              className="rounded-2xl border bg-card p-8 text-center shadow-sm"
              style={{ borderColor: 'var(--border)' }}
            >
              <h2 className="font-serif text-2xl font-semibold">
                Start creating. Humans or agents.
              </h2>
              <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
                Generate with AI, import, write from scratch, or teach your agent to publish. No deploy step, no infra.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-3">
                <Link
                  href={libraryHref}
                  className="inline-flex items-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-accent-foreground transition-colors hover:bg-accent-deep"
                >
                  <Sparkles className="size-4" />
                  Create a doc
                </Link>
                <a
                  href="#install"
                  className="inline-flex items-center gap-2 rounded-lg border bg-card px-5 py-2.5 text-sm font-semibold transition-colors hover:bg-muted"
                  style={{ borderColor: 'var(--border)' }}
                >
                  Get the agent skill <ArrowRight className="size-4" />
                </a>
              </div>
            </div>
          </section>
        </main>
      </div>

      <footer className="border-t" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto max-w-6xl px-6 py-8 text-center sm:px-8">
          <p className="text-sm text-muted-foreground">
            HTML Docs — instant web publishing for you and your agents.
          </p>
          <div className="mt-2 flex justify-center gap-4 text-sm">
            <Link href="/artifacts" className="text-accent hover:text-accent-deep">
              Artifacts
            </Link>
            <Link href="/developers" className="text-accent hover:text-accent-deep">
              Developers
            </Link>
            <Link href="/" className="text-accent hover:text-accent-deep">
              Home
            </Link>
          </div>
        </div>
      </footer>

      <ImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        onImport={handleImportComplete}
        hideTrigger
      />
    </div>
  )
}
