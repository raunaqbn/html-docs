'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
  Copy,
  Check,
  Sparkles,
  ArrowRight,
  MessageSquare,
  Pencil,
  FilePlus,
  RotateCcw,
  Search,
  BookOpen,
  Video,
  Layers3,
  GraduationCap,
  Bot,
  PlayCircle,
} from 'lucide-react'
import { AppNav } from '@/components/app-nav'
import { SiteFooter } from '@/components/site-footer'

const SKILL_URL = 'https://www.html-docs.com/agents/skill.md'
const DIRECT_SKILL_INSTALL =
  'npx skills add raunaqbn/html-docs-skill --skill html-docs -g -y'

const INSTALL_AGENTS = [
  {
    id: 'claude-code',
    name: 'Claude Code',
    cmd: DIRECT_SKILL_INSTALL,
    note: 'Installs the complete skill, references, and video workflow. Start a new Claude Code session afterward.',
  },
  {
    id: 'codex',
    name: 'Codex',
    cmd: DIRECT_SKILL_INSTALL,
    note: 'Installs to your global Codex skills directory. It is available in your next task.',
  },
  {
    id: 'cursor',
    name: 'Cursor',
    cmd: DIRECT_SKILL_INSTALL,
    note: 'The installer detects Cursor and adds the full skill as an agent rule.',
  },
  {
    id: 'openclaw',
    name: 'OpenClaw',
    cmd: `mkdir -p ~/skills/html-docs && curl -fsSL ${SKILL_URL} -o ~/skills/html-docs/SKILL.md`,
    note: 'Discovered from workspace skills directory.',
  },
]

const INSTALL_ONE_LINER = 'npx @html-docs/cli install'

const MCP_CONFIG = `{
  "mcpServers": {
    "html-docs": {
      "command": "npx",
      "args": ["@html-docs/cli", "--mcp"]
    }
  }
}`

const SKILL_MD = `---
name: html-docs
description: Publish websites, dashboards, and documents to the web instantly.
  Create, edit, review, and comment on HTML pages via the HTML Docs API and CLI.
  Use when the user wants to host a live website, publish a dashboard or report,
  create a shareable document, review or comment on a doc, or gives an
  html-docs.com link to work with.
---

# HTML Docs — Instant Web Publishing

Publish websites, dashboards, reports, and documents to a live URL in one command. Create, edit, review, and comment on pages at html-docs.com.

## Quick start — CLI

Install nothing. One command to publish:

    npx @html-docs/cli publish page.html
    # → https://www.html-docs.com/site/<slug>

Custom slug:

    npx @html-docs/cli publish page.html --slug my-dashboard
    # → https://www.html-docs.com/site/my-dashboard

Publish an entire directory (bundles into one page):

    npx @html-docs/cli publish ./site/ --slug my-app

Update an existing page:

    npx @html-docs/cli update <id> page.html --token <token>

Authenticate for permanent pages tied to your account:

    npx @html-docs/cli auth

## Quick start — curl (no install)

Publish any HTML file with a single copy-paste command:

    curl -sS -X POST https://www.html-docs.com/api/v1/docs \\
      -H 'Content-Type: text/html' --data-binary @page.html

Returns a live URL instantly. Add a custom slug:

    curl -sS -X POST https://www.html-docs.com/api/v1/docs \\
      -H 'Content-Type: text/html' \\
      -H 'X-Slug: my-dashboard' \\
      --data-binary @page.html
    # → https://www.html-docs.com/site/my-dashboard

No account, no API key, no dependencies.

## MCP Server

For MCP-compatible clients (Claude Code, Cursor, Windsurf, Cline), add to your
MCP config (e.g. ~/.claude/mcp.json or .cursor/mcp.json):

    {
      "mcpServers": {
        "html-docs": {
          "command": "npx",
          "args": ["@html-docs/cli", "--mcp"]
        }
      }
    }

Available tools: publish, publish_file, update, read, comment, list_comments.
Auth: pass api_key in tool args, set HTMLDOCS_API_KEY env var, or run
npx @html-docs/cli auth to save credentials locally.

## 1. Create a document

Build a self-contained HTML page — all CSS inline, no external deps — then:

    curl -sS -X POST https://www.html-docs.com/api/v1/docs \\
      -H 'Content-Type: text/html' --data-binary @doc.html

Also accepts text/markdown or JSON {"html":"…","title":"…"}.

Response: { "id", "url", "token" }. The url is the shareable link. Keep
the token — it authorizes all subsequent operations on that doc.

## 2. Publish as a live website

One POST gives you a hosted page — raw HTML served directly, no editor chrome:

    curl -sS -X POST https://www.html-docs.com/api/v1/docs \\
      -H 'Content-Type: text/html' \\
      -H 'X-Slug: my-dashboard' \\
      --data-binary @page.html

Instantly live at https://www.html-docs.com/site/my-dashboard.
Omit X-Slug for an auto-generated slug.

Use cases: dashboards, landing pages, interactive tools, reports, portfolios —
anything that's a self-contained HTML page.

Update a published site:

    curl -sS -X PUT https://www.html-docs.com/api/v1/docs/<id> \\
      -H 'Content-Type: text/html' \\
      -H 'x-doc-token: <token>' \\
      --data-binary @updated.html

Returns { id, url, siteUrl, slug }. The hosted page updates instantly.

CORS proxy — hosted pages that fetch external APIs can route through:

    GET https://www.html-docs.com/api/proxy?url=<encoded-target-url>

GET-only, 100 req/min, 10 MB max, 10 s timeout.

## 3. Read a document

From a link: /d/<id>?token=<token> or /s/<code> (code is the token; get
the id with curl -s "<link>" | grep -oE '/api/og/[0-9a-f-]{36}' | head -1).

Authenticate with x-doc-token: <token> or Authorization: Bearer hdk_...

    curl -s https://www.html-docs.com/api/v1/docs/<id> \\
      -H 'x-doc-token: <token>'

Returns { title, html_content, regions, visibility, updated_at }.
regions is a list of { region_key, content } — each is an independently
editable block of the document.

## 4. Edit a document

Edit one region (preserves comment anchors — preferred):

    curl -s -X PATCH https://www.html-docs.com/api/v1/docs/<id>/regions/<key> \\
      -H 'x-doc-token: <token>' -H 'Content-Type: application/json' \\
      -d '{"content":"<p>New HTML for this region</p>"}'

Replace the entire document:

    curl -s -X PUT https://www.html-docs.com/api/v1/docs/<id> \\
      -H 'x-doc-token: <token>' -H 'Content-Type: text/html' \\
      --data-binary @new.html

## 5. Review and comment

List existing comments:

    curl -s https://www.html-docs.com/api/v1/docs/<id>/comments \\
      -H 'x-doc-token: <token>'

Add a comment:

    curl -s -X POST https://www.html-docs.com/api/v1/docs/<id>/comments \\
      -H 'x-doc-token: <token>' -H 'Content-Type: application/json' \\
      -H 'x-agent-name: YourAgent' \\
      -d '{"content":"Your feedback","region_key":"region-abc","selected_text":"exact snippet"}'

Always include selected_text — a short exact plain-text snippet from the
region so the comment highlights visibly on the page.

Reply to a thread: -d '{"content":"Reply","parent_id":"<comment-id>"}'
Resolve: POST .../comments/<id>/resolve -d '{"resolved": true}'
Edit: PATCH .../comments/<id> -d '{"content":"Updated"}'
Delete: DELETE .../comments/<id>

## 6. Version history

    GET  /api/v1/docs/<id>/versions              — list versions
    POST /api/v1/docs/<id>/versions               — capture {"name":"…"}
    POST /api/v1/docs/<id>/versions/<vid>/restore  — roll back

## Authentication

Two auth methods:
- Doc token: x-doc-token: <token> — scoped to one document
- API key: Authorization: Bearer hdk_… — works on all your docs

Full API reference anytime: curl https://www.html-docs.com/api/v1`

/* ── Prompts ─────────────────────────────────────────────────────── */

type ExplanationOutput = 'combo' | 'document' | 'video' | 'course'
type PromptAgent = 'codex' | 'claude-code'

const EXPLANATION_WORKFLOWS: Record<
  ExplanationOutput,
  {
    eyebrow: string
    title: string
    shortTitle: string
    description: string
    outputs: string[]
    prompt: string
  }
> = {
  combo: {
    eyebrow: 'Recommended',
    title: 'Document + explanatory video',
    shortTitle: 'Doc + video',
    description:
      'The document becomes the detailed reference. The narrated HTML video teaches the core mental model with diagrams, captions, and exact cue synchronization.',
    outputs: [
      'A polished, source-grounded HTML document',
      'A narrated, captioned HTML video embedded in the document',
      'Private review links for the document, player, and Guided Studio',
    ],
    prompt: `Use the html-docs skill to turn [SOURCE — a folder, document, URL, PDF, or topic] into the clearest possible explanation for [AUDIENCE].

Create the best document + video combination:
1. Build a polished HTML document as the detailed reference. Organize it around the learner's questions, use explanatory diagrams, cite the source evidence, and make it responsive.
2. Create a narrated HTML video that teaches the core mental model visually instead of reading the page aloud. Use a warm-teacher voice, semantic captions, and clear build/develop/settle animation.
3. Keep every spoken phrase synchronized to the exact diagram, label, or transition it explains. Do not let a visual land before its narration cue.
4. Embed the live video in the document with an MP4 fallback.
5. Run the video audit and visual review, then publish everything as a private HTML Docs preview.

Work through the full workflow automatically. Return the document link, video link, and Guided Studio link when it is ready.`,
  },
  document: {
    eyebrow: 'Deep reference',
    title: 'Interactive explanation document',
    shortTitle: 'Document',
    description:
      'Best when readers need detail, citations, comparison tables, diagrams, and something they can scan or return to later.',
    outputs: [
      'Responsive HTML document',
      'Source-grounded diagrams and citations',
      'Private review link with comment-driven iteration',
    ],
    prompt: `Use the html-docs skill to explain [SOURCE OR TOPIC] to [AUDIENCE].

Create a polished, responsive HTML document that teaches the subject rather than merely summarizing it. Start with the central mental model, use diagrams and worked examples where they improve understanding, preserve source evidence for substantive claims, and end with a concise practical checklist.

Publish it as a private HTML Docs preview and give me the review link. Work automatically and use your judgment about structure and visual design.`,
  },
  video: {
    eyebrow: 'Visual teaching',
    title: 'Narrated HTML explainer video',
    shortTitle: 'Video',
    description:
      'Best when the mechanism is easier to understand through progressive diagrams, motion, narration, and active-word captions.',
    outputs: [
      'Deterministic HTML-authored composition',
      'Narration, captions, transcript, and chapters',
      'Live player, Guided Studio, and MP4 fallback',
    ],
    prompt: `Use the html-docs skill to create a narrated HTML explainer video about [SOURCE OR TOPIC] for [AUDIENCE].

Teach one cumulative mental model. Write a locked explanatory script, then design every scene around the exact spoken cues. Use multiple framing systems, real explanatory diagrams, semantic captions, and build/develop/settle motion. Every spoken word must belong to one cue and every cue must own the visual target being discussed.

Use the warm-teacher voice unless the material calls for gentle-guide or precise-engineer. Run synchronization, caption, deterministic-render, and visual-quality audits. Publish a private preview and return the live player and Guided Studio links.`,
  },
  course: {
    eyebrow: 'For larger material',
    title: 'Learning site with lesson videos',
    shortTitle: 'Course',
    description:
      'Best for a codebase, handbook, long PDF, or collection of source material that should become a structured course.',
    outputs: [
      'Course homepage and ordered lesson documents',
      'One explanatory HTML video per lesson',
      'Transcripts, checks, sources, and learner progress',
    ],
    prompt: `Use the html-docs skill to turn [SOURCE — folder, codebase, documents, URLs, or PDFs] into a private source-grounded course for [AUDIENCE].

Reorganize the material into the clearest learning sequence instead of following source order. Create rich lesson pages, one narrated and captioned HTML explainer video per lesson, grounded knowledge checks, transcripts, source references, and a responsive course homepage.

For every video, lock the narration first and derive scenes, cue ownership, captions, and timing from the final word track. Use clear explanatory diagrams and build/develop/settle motion. Audit every lesson and create a private preview only—do not publish publicly.

Work automatically without intermediate approval gates. Return the course preview and Guided Studio links when complete.`,
  },
}

const OUTPUT_ICONS = {
  combo: Layers3,
  document: BookOpen,
  video: Video,
  course: GraduationCap,
} satisfies Record<ExplanationOutput, typeof BookOpen>

/* ── Components ──────────────────────────────────────────────────── */

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return
  } catch {
    const textarea = document.createElement('textarea')
    textarea.value = text
    textarea.setAttribute('readonly', '')
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    textarea.select()
    const copied = document.execCommand('copy')
    textarea.remove()
    if (!copied) throw new Error('Clipboard copy was unavailable.')
  }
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
          await copyText(text)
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

const NAV_LINK =
  'hidden sm:inline-flex rounded-md px-2.5 py-1.5 text-sm font-medium text-accent transition-colors hover:bg-accent/10 hover:text-accent-deep'
const NAV_LINK_ACTIVE =
  'hidden sm:inline-flex rounded-md px-2.5 py-1.5 text-sm font-medium text-accent bg-accent/10 transition-colors hover:text-accent-deep'

/* ── Page ─────────────────────────────────────────────────────────── */

export function AgentsContent() {
  const [activeAgent, setActiveAgent] = useState('claude-code')
  const [promptAgent, setPromptAgent] = useState<PromptAgent>('codex')
  const [explanationOutput, setExplanationOutput] =
    useState<ExplanationOutput>('combo')
  const workflow = EXPLANATION_WORKFLOWS[explanationOutput]
  const WorkflowIcon = OUTPUT_ICONS[explanationOutput]

  return (
    <main className="min-h-screen bg-background">
      {/* Header */}
      <AppNav />
      {/* Learn sub-nav: humans vs agents. The main site nav is unified via
          AppNav above; this secondary row keeps the Learn-specific toggle. */}
      <div
        className="border-b bg-background/95"
        style={{ borderColor: 'var(--border)' }}
      >
        <nav className="mx-auto flex max-w-6xl items-center gap-1 px-4 py-2 sm:px-8">
          <Link href="/learn" className={NAV_LINK}>
            For humans
          </Link>
          <Link href="/agents" className={NAV_LINK_ACTIVE} aria-current="page">
            For agents
          </Link>
        </nav>
      </div>

      {/* Hero */}
      <section className="border-b" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto grid max-w-6xl gap-10 px-6 py-14 sm:px-8 lg:grid-cols-[minmax(0,1fr)_420px] lg:items-center lg:py-20">
          <div className="min-w-0">
            <p className="eyebrow mb-3">HTML Docs skill for agents</p>
            <h1 className="font-serif text-4xl font-semibold tracking-tight sm:text-5xl lg:text-[3.5rem] lg:leading-[1.02]">
              Turn complex material into an explanation people{' '}
              <span className="relative whitespace-nowrap">
                understand
                <span className="absolute inset-x-0 -bottom-1 -z-10 h-3 rotate-[-1deg] bg-citron-mark/70" />
              </span>
              .
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              Install one skill, then ask Codex or Claude Code for a responsive
              document, a narrated HTML video, or the best combination of both.
              The agent authors, audits, renders, and publishes the private preview.
            </p>
            <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <a
                href="#install"
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-accent-foreground transition-colors hover:bg-accent-deep"
              >
                Install the skill <ArrowRight className="size-4" />
              </a>
              <a
                href="#use-it"
                className="inline-flex items-center justify-center gap-2 rounded-lg border bg-card px-5 py-2.5 text-sm font-semibold transition-colors hover:bg-muted"
                style={{ borderColor: 'var(--border)' }}
              >
                Copy your first prompt
              </a>
            </div>
            <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
              <Check
                className="size-3.5"
                style={{ color: 'var(--callout-green)' }}
              />
              Private by default · no storyboard approval loop · live HTML + MP4
            </p>
          </div>

          <div
            className="min-w-0 rounded-3xl border bg-card p-4 shadow-[0_20px_70px_rgba(21,21,19,0.08)] sm:p-5"
            style={{ borderColor: 'var(--border)' }}
          >
            <div className="mb-4 flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
                Best explanation stack
              </span>
              <span className="rounded-full bg-citron-wash px-2.5 py-1 text-[10px] font-bold text-foreground">
                Agent-built
              </span>
            </div>
            <div className="rounded-2xl bg-foreground p-4 text-background">
              <div className="flex items-center gap-2 text-xs text-background/60">
                <Bot className="size-4 text-citron-mark" />
                Codex / Claude Code
              </div>
              <p className="mt-3 font-serif text-xl font-semibold leading-tight">
                “Explain the system so a new engineer can reason about it.”
              </p>
              <div className="mt-4 h-px bg-background/10" />
              <div className="mt-4 grid grid-cols-2 gap-2">
                <div className="rounded-xl bg-background/[0.08] p-3">
                  <BookOpen className="size-4 text-citron-mark" />
                  <p className="mt-2 text-xs font-semibold">Rich document</p>
                  <p className="mt-0.5 text-[10px] leading-relaxed text-background/55">
                    Detail, evidence, diagrams
                  </p>
                </div>
                <div className="rounded-xl bg-background/[0.08] p-3">
                  <PlayCircle className="size-4 text-citron-mark" />
                  <p className="mt-2 text-xs font-semibold">HTML video</p>
                  <p className="mt-0.5 text-[10px] leading-relaxed text-background/55">
                    Voice, motion, captions
                  </p>
                </div>
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-muted px-3 py-2.5 text-[11px]">
              <span className="text-muted-foreground">One private learning page</span>
              <span className="text-right font-semibold">Review → refine → share</span>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-6 sm:px-8">

        {/* ── 1. INSTALL ──────────────────────────────────────────── */}
        <section id="install" className="scroll-mt-20 py-10">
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
              <span className="inline-block rounded-full bg-accent-soft px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-foreground">
                Recommended
              </span>
              <p className="text-sm text-muted-foreground">
                Run this in any project. It finds your installed agents and
                configures each one for you.
              </p>
            </div>

            <CommandBlock command={INSTALL_ONE_LINER} filename="your project" />

            <div
              className="mt-4 flex flex-col gap-3 rounded-xl border bg-citron-wash/45 p-3.5 sm:flex-row sm:items-center sm:justify-between"
              style={{
                borderColor:
                  'color-mix(in srgb, var(--citron-mark) 55%, transparent)',
              }}
            >
              <div className="min-w-0">
                <p className="text-xs font-semibold">After installation</p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                  Open a new Codex task or Claude Code session and say:
                  “Use the html-docs skill to explain…”
                </p>
              </div>
              <a
                href="#use-it"
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-foreground px-3 py-2 text-xs font-semibold text-background"
              >
                Choose a prompt <ArrowRight className="size-3.5" />
              </a>
            </div>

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
                {/* Tab bar */}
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

                {/* Command display */}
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


        {/* ── 2. USE IT ───────────────────────────────────────────── */}
        <section id="use-it" className="scroll-mt-20 py-10">
          <SectionHead
            id="use-it"
            num="2"
            title="Tell your agent what to make"
            sub="Choose the output, replace the bracketed source and audience, then paste the prompt into Codex or Claude Code."
          />

          <div className="mb-5 grid grid-cols-2 gap-2 lg:grid-cols-4">
            {(Object.keys(EXPLANATION_WORKFLOWS) as ExplanationOutput[]).map((output) => {
              const item = EXPLANATION_WORKFLOWS[output]
              const Icon = OUTPUT_ICONS[output]
              const selected = explanationOutput === output
              return (
                <button
                  key={output}
                  type="button"
                  onClick={() => setExplanationOutput(output)}
                  className={`min-w-0 rounded-xl border p-3 text-left transition-all sm:p-4 ${
                    selected
                      ? 'border-foreground bg-foreground text-background shadow-sm'
                      : 'bg-card text-foreground hover:border-foreground/30'
                  }`}
                  style={!selected ? { borderColor: 'var(--border)' } : undefined}
                >
                  <Icon className={`size-4 ${selected ? 'text-citron-mark' : 'text-muted-foreground'}`} />
                  <span className="mt-2 block truncate text-xs font-semibold sm:text-sm">
                    {item.shortTitle}
                  </span>
                  <span className={`mt-0.5 hidden text-[10px] sm:block ${selected ? 'text-background/55' : 'text-muted-foreground'}`}>
                    {item.eyebrow}
                  </span>
                </button>
              )
            })}
          </div>

          <div
            className="overflow-hidden rounded-2xl border bg-card shadow-sm"
            style={{ borderColor: 'var(--border)' }}
          >
            <div className="grid min-w-0 lg:grid-cols-[280px_minmax(0,1fr)]">
              <aside
                className="border-b bg-muted/55 p-5 sm:p-6 lg:border-r lg:border-b-0"
                style={{ borderColor: 'var(--border)' }}
              >
                <div className="flex size-10 items-center justify-center rounded-xl bg-foreground text-background">
                  <WorkflowIcon className="size-5 text-citron-mark" />
                </div>
                <p className="mt-4 text-[10px] font-bold uppercase tracking-[0.15em] text-muted-foreground">
                  {workflow.eyebrow}
                </p>
                <h3 className="mt-1 font-serif text-xl font-semibold leading-tight">
                  {workflow.title}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                  {workflow.description}
                </p>
                <div className="mt-5 space-y-2.5">
                  {workflow.outputs.map((output) => (
                    <div key={output} className="flex gap-2 text-[11px] leading-relaxed">
                      <Check
                        className="mt-0.5 size-3.5 shrink-0"
                        style={{ color: 'var(--callout-green)' }}
                      />
                      <span>{output}</span>
                    </div>
                  ))}
                </div>
              </aside>

              <div className="min-w-0 p-4 sm:p-6">
                <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-sm font-semibold">Where are you prompting?</p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      Open the agent in the folder containing your source.
                    </p>
                  </div>
                  <div className="grid grid-cols-2 rounded-lg bg-muted p-1">
                    {([
                      ['codex', 'Codex'],
                      ['claude-code', 'Claude Code'],
                    ] as const).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setPromptAgent(id)}
                        className={`rounded-md px-3 py-2 text-xs font-semibold transition-colors ${
                          promptAgent === id
                            ? 'bg-card text-foreground shadow-sm'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div
                  className="mb-3 rounded-xl border bg-citron-wash/45 px-3.5 py-3 text-xs leading-relaxed"
                  style={{
                    borderColor:
                      'color-mix(in srgb, var(--citron-mark) 55%, transparent)',
                  }}
                >
                  <span className="font-semibold">
                    {promptAgent === 'codex' ? 'In Codex:' : 'In Claude Code:'}
                  </span>{' '}
                  {promptAgent === 'codex'
                    ? 'start a new task for your project and paste the prompt below. Saying “use the html-docs skill” activates the installed workflow.'
                    : 'run Claude Code from the source folder and paste the prompt below. It will discover the installed html-docs skill automatically.'}
                </div>

                <PromptCard
                  prompt={workflow.prompt}
                  label={`Paste into ${promptAgent === 'codex' ? 'Codex' : 'Claude Code'}`}
                  accent="var(--citron-mark)"
                />
              </div>
            </div>
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            {[
              ['1', 'Point at the source', 'A folder, codebase, URL, PDF, document, or pasted topic.'],
              ['2', 'Paste one prompt', 'The agent plans, authors, narrates, audits, and renders.'],
              ['3', 'Review private links', 'Open the document, live player, or Guided Studio and iterate.'],
            ].map(([number, title, text]) => (
              <div
                key={number}
                className="rounded-xl border bg-card p-4"
                style={{ borderColor: 'var(--border)' }}
              >
                <span className="flex size-6 items-center justify-center rounded-full bg-foreground text-[10px] font-bold text-background">
                  {number}
                </span>
                <p className="mt-3 text-sm font-semibold">{title}</p>
                <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                  {text}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* ── 3. AGENT–HUMAN COLLABORATION ─────────────────────── */}
        <section id="collaboration" className="scroll-mt-20 py-10">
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

        {/* ── LEARN MORE ──────────────────────────────────────────── */}
        <section id="learn-more" className="scroll-mt-20 py-10">
          <h2 className="mb-6 font-serif text-2xl font-semibold tracking-tight">
            Go deeper
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {[
              {
                h: 'The review & iterate loop',
                d: 'How agents create, review with comments, and iterate on docs — the core workflow.',
                href: '/learn',
              },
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
              Install it once. Explain anything.
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
              Responsive documents, narrated HTML videos, and complete learning
              sites—authored by Codex or Claude Code.
            </p>
            <a
              href="#install"
              className="mt-5 inline-flex items-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-accent-foreground transition-colors hover:bg-accent-deep"
            >
              Get the skill <ArrowRight className="size-4" />
            </a>
          </div>
        </section>
      </div>

      <SiteFooter />
    </main>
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
      {/* Mockup area */}
      <div className="flex-1 rounded-t-2xl p-4" style={{ background: 'var(--muted)' }}>
        <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-accent">
          {title}
        </div>
        {children}
      </div>
      {/* Copy prompt footer */}
      <div className="flex items-center justify-between border-t px-4 py-2.5" style={{ borderColor: 'var(--border)' }}>
        <span className="text-[11px] text-muted-foreground">Prompt ready to paste</span>
        <button
          type="button"
          onClick={async () => {
            try {
              await copyText(prompt)
              setCopied(true)
              setTimeout(() => setCopied(false), 2000)
            } catch {}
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
