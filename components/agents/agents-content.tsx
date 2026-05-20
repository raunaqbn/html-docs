'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
  FileText,
  Copy,
  Check,
  Sparkles,
  ArrowRight,
  ExternalLink,
} from 'lucide-react'
import { UserMenu } from '@/components/user-menu'
import { useAuth } from '@/lib/auth-context'

const SKILL_URL = 'https://www.html-docs.com/agents/skill.md'

const INSTALL_CMD = `mkdir -p ~/.claude/skills/html-docs && curl -fsSL ${SKILL_URL} -o ~/.claude/skills/html-docs/SKILL.md`

const PASTE_PROMPT = `Add the HTML Docs skill so you can create, edit, and comment on docs. Create the file ~/.claude/skills/html-docs/SKILL.md with the contents from ${SKILL_URL}, then confirm it's installed.`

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

/* ── Components ──────────────────────────────────────────────────── */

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

const NAV_LINK =
  'rounded-md px-2 sm:px-2.5 py-1.5 text-sm font-medium text-accent transition-colors hover:bg-accent/10 hover:text-accent-deep'

/* ── Page ─────────────────────────────────────────────────────────── */

export function AgentsContent() {
  const { user } = useAuth()
  const [activeTab, setActiveTab] = useState<'documents' | 'websites'>('documents')

  return (
    <main className="min-h-screen bg-background">
      {/* Header */}
      <header
        className="sticky top-0 z-40 border-b bg-background/95 shadow-sm backdrop-blur supports-[backdrop-filter]:bg-background/85"
        style={{ borderColor: 'var(--border)' }}
      >
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3 sm:px-8 sm:py-4">
          <Link href="/" className="flex min-w-0 items-center gap-2">
            <FileText className="size-5 shrink-0 text-accent" />
            <span className="truncate font-semibold">HTML Docs</span>
          </Link>
          <nav className="flex shrink-0 items-center gap-1 sm:gap-4">
            <Link href="/learn" className={NAV_LINK}>
              Guide
            </Link>
            <Link href="/agents" className={NAV_LINK} aria-current="page">
              For agents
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
        <div className="mx-auto max-w-[920px] px-6 py-16 sm:px-8">
          <p className="eyebrow mb-3">For agents</p>
          <h1 className="font-serif text-4xl font-semibold tracking-tight sm:text-5xl">
            Give your agent the power to{' '}
            <span className="text-accent">publish to the web</span>.
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-muted-foreground">
            One skill file. Your agent can publish documents, host live websites,
            and iterate on both with you through comments. Works with Claude Code,
            Codex, Cursor, and any agent that can run commands.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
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
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-[920px] px-6 sm:px-8">

        {/* ── 1. INSTALL ──────────────────────────────────────────── */}
        <section id="install" className="scroll-mt-20 py-10">
          <SectionHead
            id="install"
            num="1"
            title="Install the skill"
            sub="One command, or paste an instruction to your agent. Takes 30 seconds."
          />

          {/* Option A: Terminal */}
          <div
            className="rounded-2xl border bg-card p-6 shadow-sm"
            style={{ borderColor: 'var(--border)' }}
          >
            <div className="mb-3 flex items-center gap-2.5 text-xs font-bold uppercase tracking-wider text-accent">
              <span className="flex size-6 items-center justify-center rounded-md bg-accent font-serif text-[13px] text-accent-foreground">
                A
              </span>
              Run one command
            </div>
            <p className="mb-3 text-sm text-muted-foreground">
              Paste this into your terminal:
            </p>
            <div
              className="overflow-hidden rounded-xl"
              style={{ background: 'var(--code-bg)' }}
            >
              <div
                className="flex items-center justify-between px-4 py-2.5"
                style={{ borderBottom: '1px solid rgba(255,255,255,0.07)' }}
              >
                <span className="font-mono text-[11px] text-white/40">bash</span>
                <CopyButton
                  text={INSTALL_CMD}
                  label="Copy command"
                  className="text-white/55 hover:text-white"
                />
              </div>
              <pre
                className="overflow-x-auto px-4 py-4 font-mono text-xs leading-relaxed"
                style={{ color: 'var(--code-ink)' }}
              >
                <span style={{ color: '#8FA98F' }}>{'# Add the HTML Docs skill to Claude Code\n'}</span>
                <span style={{ color: 'var(--accent)' }}>$ </span>
                {'mkdir -p ~/.claude/skills/html-docs && \\\n    curl -fsSL '}
                {SKILL_URL}
                {' \\\n    -o ~/.claude/skills/html-docs/SKILL.md'}
              </pre>
            </div>
            <p className="mt-2 text-[11.5px] text-muted-foreground">
              Auto-discovered by Claude Code. Start a fresh session and it&apos;s live.
            </p>
          </div>

          {/* OR divider */}
          <div className="my-4 flex items-center gap-3.5">
            <span className="h-px flex-1" style={{ background: 'var(--border)' }} />
            <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
              or
            </span>
            <span className="h-px flex-1" style={{ background: 'var(--border)' }} />
          </div>

          {/* Option B: Paste to agent */}
          <div
            className="rounded-2xl border bg-card p-6 shadow-sm"
            style={{ borderColor: 'var(--border)' }}
          >
            <div className="mb-3 flex items-center gap-2.5 text-xs font-bold uppercase tracking-wider text-accent">
              <span className="flex size-6 items-center justify-center rounded-md bg-accent font-serif text-[13px] text-accent-foreground">
                B
              </span>
              Paste this to your agent
            </div>
            <p className="mb-3 text-sm text-muted-foreground">
              No terminal needed. Hand your agent this instruction and it installs itself:
            </p>
            <PromptCard prompt={PASTE_PROMPT} label="Paste to Claude Code / Codex / Cursor" accent="var(--callout-blue)" />
          </div>

          {/* OR divider */}
          <div className="my-4 flex items-center gap-3.5">
            <span className="h-px flex-1" style={{ background: 'var(--border)' }} />
            <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
              or
            </span>
            <span className="h-px flex-1" style={{ background: 'var(--border)' }} />
          </div>

          {/* Option C: MCP */}
          <div
            className="rounded-2xl border bg-card p-6 shadow-sm"
            style={{ borderColor: 'var(--border)' }}
          >
            <div className="mb-3 flex items-center gap-2.5 text-xs font-bold uppercase tracking-wider text-accent">
              <span className="flex size-6 items-center justify-center rounded-md bg-accent font-serif text-[13px] text-accent-foreground">
                C
              </span>
              MCP server
            </div>
            <p className="mb-3 text-sm text-muted-foreground">
              For MCP-compatible clients (Claude Code, Cursor, Windsurf, Cline). Add to your MCP config:
            </p>
            <div
              className="overflow-hidden rounded-xl"
              style={{ background: 'var(--code-bg)' }}
            >
              <div
                className="flex items-center justify-between px-4 py-2.5"
                style={{ borderBottom: '1px solid rgba(255,255,255,0.07)' }}
              >
                <span className="font-mono text-[11px] text-white/40">mcp.json</span>
                <CopyButton
                  text={MCP_CONFIG}
                  label="Copy config"
                  className="text-white/55 hover:text-white"
                />
              </div>
              <pre
                className="overflow-x-auto px-4 py-4 font-mono text-xs leading-relaxed"
                style={{ color: 'var(--code-ink)' }}
              >
                {MCP_CONFIG}
              </pre>
            </div>
            <p className="mt-2 text-[11.5px] text-muted-foreground">
              Exposes 6 tools: publish, publish_file, update, read, comment, list_comments.
            </p>
          </div>
        </section>

        {/* ── 2. USE IT ───────────────────────────────────────────── */}
        <section id="use-it" className="scroll-mt-20 py-10">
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
              Install it once. Your agent publishes forever.
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
              One skill file. Documents and websites. No deploy step, no infra.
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

      <footer className="border-t" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto max-w-[920px] px-6 py-8 text-center sm:px-8">
          <p className="text-sm text-muted-foreground">
            HTML Docs — instant web publishing for you and your agents.
          </p>
          <div className="mt-2 flex justify-center gap-4 text-sm">
            <Link href="/learn" className="text-accent hover:text-accent-deep">
              Guide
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
    </main>
  )
}
