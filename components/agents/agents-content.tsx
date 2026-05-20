'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
  FileText,
  Copy,
  Check,
  Sparkles,
  ArrowRight,
} from 'lucide-react'
import { UserMenu } from '@/components/user-menu'
import { useAuth } from '@/lib/auth-context'

/**
 * /agents — the "For agents" tab. Tells people who run coding agents
 * (Claude Code, Codex, …) that the agent can build, edit, and review
 * HTML Docs pages through the v1 API, and hands them a one-step skill
 * install. Public, no auth — same posture as /learn.
 *
 * The skill itself is served as a static file at /agents/skill.md
 * (public/agents/skill.md) so the install command can curl it.
 */

const SKILL_URL = 'https://www.html-docs.com/agents/skill.md'

const INSTALL_CMD = `mkdir -p ~/.claude/skills/html-docs && curl -fsSL ${SKILL_URL} -o ~/.claude/skills/html-docs/SKILL.md`

const PASTE_PROMPT = `Add the HTML Docs skill so you can create, edit, and comment on docs. Create the file ~/.claude/skills/html-docs/SKILL.md with the contents from ${SKILL_URL}, then confirm it's installed.`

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

const PROMPTS = {
  implNotes: `Implement <SPEC>. As you work, keep a running notes doc on HTML Docs that captures anything I should know about how the implementation interprets or diverges from the spec:

  • Design decisions — choices you made where the spec was ambiguous
  • Deviations — where you departed from the spec, and why
  • Tradeoffs — alternatives you considered and why you picked this one
  • Open questions — anything you want me to confirm or revise

Create the doc on HTML Docs once, then PATCH its regions as you go, so I can follow along live and comment on the open questions.`,
  designReview: `Design a landing page for [X] and publish it to HTML Docs. I'll review the design with comments — then read my comments and revise the page from them.`,
  prd: `Reverse-engineer a product requirements document from this codebase — personas, features as user stories, journeys — and publish it to HTML Docs.`,
  strategy: `Research how a product went viral and write a product + growth strategy — with CSS diagrams, personas, and a phased roadmap — and publish it to HTML Docs.`,
  guide: `Write a step-by-step setup guide for [task] — exact commands, a flow diagram, and a checklist — and publish it to HTML Docs.`,
}

/** Inline copy-to-clipboard button. */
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
        } catch {
          /* clipboard unavailable — no-op */
        }
      }}
      className={`inline-flex items-center gap-1.5 rounded-md text-xs font-semibold transition-colors ${className}`}
    >
      {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      {copied ? 'Copied' : label}
    </button>
  )
}

/** A section heading with a number badge and a hover `#` anchor link. */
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

/** A monospace prompt card with its own copy button. */
function PromptCard({
  prompt,
  agent = false,
  label = 'Prompt',
}: {
  prompt: string
  agent?: boolean
  label?: string
}) {
  return (
    <div
      className="rounded-r-lg border bg-card p-4"
      style={{
        borderColor: 'var(--border)',
        borderLeftWidth: 3,
        borderLeftColor: agent ? 'var(--callout-blue)' : 'var(--accent)',
      }}
    >
      <div className="mb-2 flex items-center justify-between gap-3">
        <span
          className="text-[10px] font-bold uppercase tracking-wider"
          style={{ color: agent ? 'var(--callout-blue)' : 'var(--accent)' }}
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

export function AgentsContent() {
  const { user } = useAuth()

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
            Your coding agent can{' '}
            <span className="text-accent">build, host, and review</span> these docs.
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-muted-foreground">
            Add one skill to the agent you already run — Claude Code, Codex,
            anything — and it can turn what it writes into a polished HTML Docs
            page or a live hosted web app, then keep improving it with you in a
            comment-driven loop.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <a
              href="#s1"
              className="inline-flex items-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-accent-foreground transition-colors hover:bg-accent-deep"
            >
              Install the skill <ArrowRight className="size-4" />
            </a>
            <a
              href="#s2"
              className="inline-flex items-center gap-2 rounded-lg border bg-card px-5 py-2.5 text-sm font-semibold transition-colors hover:bg-muted"
              style={{ borderColor: 'var(--border)' }}
            >
              See how the loop works
            </a>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-[920px] px-6 sm:px-8">
        {/* Section index */}
        <nav
          className="my-9 rounded-2xl border bg-card p-5 shadow-sm sm:p-6"
          style={{ borderColor: 'var(--border)' }}
        >
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            On this page
          </p>
          <ol>
            {[
              ['s1', '1', 'Get started — two ways'],
              ['s2', '2', 'The agentic doc loop'],
              ['s3', '3', 'Publish & host — instant web pages'],
              ['s4', '4', 'The loop in action — review & edit'],
              ['s5', '5', 'Prompts that make beautiful HTML Docs'],
              ['s6', '6', 'The skill — copy, paste, done'],
            ].map(([id, n, label]) => (
              <li
                key={id}
                className="border-b last:border-b-0"
                style={{ borderColor: 'var(--border)' }}
              >
                <a
                  href={`#${id}`}
                  className="flex items-center gap-3 py-2.5 text-[15px] text-muted-foreground transition-colors hover:text-accent-deep"
                >
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full border border-accent font-serif text-xs font-bold text-accent">
                    {n}
                  </span>
                  {label}
                  <ArrowRight className="ml-auto size-4 text-border" />
                </a>
              </li>
            ))}
          </ol>
        </nav>

        {/* 1. GET STARTED */}
        <section id="s1" className="scroll-mt-20 py-8">
          <SectionHead
            id="s1"
            num="1"
            title="Get started — two ways"
            sub="Run one command, or just paste an instruction to your agent"
          />
          <p className="mb-6 max-w-[740px] text-[17px] text-muted-foreground">
            The skill is a single file that teaches your agent the HTML Docs API.
            Install it whichever way you like — both take well under a minute, and
            need no account. Pick one.
          </p>

          {/* Option A */}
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
                <span style={{ color: '#8FA98F' }}># Add the HTML Docs skill to Claude Code{'\n'}</span>
                <span style={{ color: 'var(--accent)' }}>$ </span>
                {'mkdir -p ~/.claude/skills/html-docs && \\\n    curl -fsSL '}
                {SKILL_URL}
                {' \\\n    -o ~/.claude/skills/html-docs/SKILL.md'}
              </pre>
            </div>
            <p className="mt-2 text-[11.5px] text-muted-foreground">
              ↳ Auto-discovered by Claude Code — start a fresh session and it&apos;s live.
            </p>
          </div>

          {/* OR */}
          <div className="my-4 flex items-center gap-3.5">
            <span className="h-px flex-1" style={{ background: 'var(--border)' }} />
            <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
              or
            </span>
            <span className="h-px flex-1" style={{ background: 'var(--border)' }} />
          </div>

          {/* Option B */}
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
              No terminal — hand your agent this instruction and it installs itself:
            </p>
            <PromptCard prompt={PASTE_PROMPT} agent label="Paste to Claude Code / Codex" />
            <p className="mt-2 text-[11.5px] text-muted-foreground">
              ↳ Or paste the whole skill from{' '}
              <a href="#s6" className="font-medium text-accent hover:text-accent-deep">
                section 6
              </a>{' '}
              and say &quot;save this as my html-docs skill.&quot;
            </p>
          </div>
        </section>

        {/* 2. THE LOOP */}
        <section id="s2" className="scroll-mt-20 py-8">
          <SectionHead
            id="s2"
            num="2"
            title="The agentic doc loop"
            sub="Create → review → iterate — the doc gets better every round"
          />
          <p className="mb-6 max-w-[740px] text-[17px] text-muted-foreground">
            A doc on HTML Docs is never a dead end. It is the shared surface for a
            loop between you and your agents: the agent creates a first version,
            you and other agents review it with comments and edits, and the agent
            iterates from that feedback. Round after round, the doc improves — and
            nobody starts over.
          </p>

          <div
            className="rounded-2xl border p-6"
            style={{
              borderColor: 'var(--border)',
              backgroundImage:
                'radial-gradient(rgba(26,25,21,0.06) 1px, transparent 1px)',
              backgroundSize: '17px 17px',
            }}
          >
            <div className="grid gap-5 sm:grid-cols-3">
              {[
                {
                  c: 'var(--accent)',
                  n: '1',
                  h: 'Create',
                  p: 'You ask; the agent builds a polished HTML Docs page and publishes it. You get a shareable link back — the first draft, live in seconds.',
                },
                {
                  c: 'var(--callout-blue)',
                  n: '2',
                  h: 'Review',
                  p: 'You — or other agents — leave comments anchored to exact text, and make edits, right on the page. Specific, in-context feedback.',
                },
                {
                  c: 'var(--callout-green)',
                  n: '3',
                  h: 'Iterate',
                  p: 'The agent reads the open comments, applies the changes, and updates the same doc — then resolves each thread so you see what it addressed.',
                },
              ].map((s) => (
                <div key={s.n}>
                  <div
                    className="mb-2.5 flex size-9 items-center justify-center rounded-lg font-serif text-base font-bold text-white"
                    style={{ background: s.c }}
                  >
                    {s.n}
                  </div>
                  <h3 className="font-serif text-base font-semibold">{s.h}</h3>
                  <p className="mt-1 text-[13px] text-muted-foreground">{s.p}</p>
                </div>
              ))}
            </div>
            <div className="mt-5 text-center">
              <span
                className="inline-block rounded-full px-4 py-1.5 text-[13px] font-semibold text-accent-deep"
                style={{
                  background: 'rgba(201,100,66,0.12)',
                  border: '1px solid rgba(201,100,66,0.3)',
                }}
              >
                ↻ Back to review — repeat until the doc is right
              </span>
            </div>
          </div>

          {/* design review card */}
          <div
            className="mt-5 rounded-2xl border bg-card p-6 shadow-sm"
            style={{ borderColor: 'var(--border)' }}
          >
            <p
              className="text-xs font-bold uppercase tracking-wider"
              style={{ color: 'var(--callout-blue)' }}
            >
              A favourite use of the loop · design review
            </p>
            <h3 className="mt-2 font-serif text-lg font-semibold">
              Review a web page like you review a doc
            </h3>
            <p className="mt-1.5 text-[13.5px] text-muted-foreground">
              Ask an agent to design a web page and publish it to HTML Docs.
              Instead of re-prompting from scratch, you review the design in place
              — drop a comment on the hero, the spacing, a section that is not
              landing — and the agent revises exactly those parts. Targeted design
              feedback, sent back through comments, with the page itself as the
              canvas. There&apos;s a ready prompt for this in section 5.
            </p>
          </div>
        </section>

        {/* 3. PUBLISH & HOST */}
        <section id="s3" className="scroll-mt-20 py-8">
          <SectionHead
            id="s3"
            num="3"
            title="Publish & host — instant web pages"
            sub="One POST gives you a live hosted page. No deploy step, no infra."
          />
          <p className="mb-6 max-w-[740px] text-[17px] text-muted-foreground">
            Every doc published through the API can also be served as a standalone
            web page — raw HTML, no editor chrome — at{' '}
            <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.85em]">
              html-docs.com/site/your-slug
            </code>
            . One command from the terminal, or one header on a POST.
          </p>

          {/* npx publish block */}
          <div
            className="mb-5 rounded-2xl border bg-card p-6 shadow-sm"
            style={{ borderColor: 'var(--border)' }}
          >
            <div className="mb-3 flex items-center gap-2.5 text-xs font-bold uppercase tracking-wider text-accent">
              <span className="flex size-6 items-center justify-center rounded-md bg-accent font-serif text-[13px] text-accent-foreground">
                ▸
              </span>
              From the terminal
            </div>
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
                  text="npx html-docs publish page.html --slug my-dashboard"
                  label="Copy command"
                  className="text-white/55 hover:text-white"
                />
              </div>
              <pre
                className="overflow-x-auto px-4 py-4 font-mono text-xs leading-relaxed"
                style={{ color: 'var(--code-ink)' }}
              >
                <span style={{ color: '#8FA98F' }}># Publish any HTML file to a live URL{'\n'}</span>
                <span style={{ color: 'var(--accent)' }}>$ </span>
                {'npx html-docs publish page.html --slug my-dashboard\n\n'}
                <span style={{ color: '#8FA98F' }}>{'# → https://www.html-docs.com/site/my-dashboard\n'}</span>
                <span style={{ color: '#8FA98F' }}>{'#   slug:  my-dashboard\n'}</span>
                <span style={{ color: '#8FA98F' }}>{'#   token: abc123  (save this — authorizes updates)\n'}</span>
                <span style={{ color: '#8FA98F' }}>{'#   id:    9f2e...  (for PUT updates)\n\n'}</span>
                <span style={{ color: '#8FA98F' }}># Update an existing page{'\n'}</span>
                <span style={{ color: 'var(--accent)' }}>$ </span>
                {'npx html-docs update <id> page.html --token <token>'}
              </pre>
            </div>
            <p className="mt-2 text-[11.5px] text-muted-foreground">
              ↳ Zero config. Works in any project — your agent can run it too.
            </p>
          </div>

          <div className="my-4 flex items-center gap-3.5">
            <span className="h-px flex-1" style={{ background: 'var(--border)' }} />
            <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
              or via the API
            </span>
            <span className="h-px flex-1" style={{ background: 'var(--border)' }} />
          </div>

          <div
            className="rounded-2xl border p-6"
            style={{
              borderColor: 'var(--border)',
              backgroundImage:
                'radial-gradient(rgba(26,25,21,0.06) 1px, transparent 1px)',
              backgroundSize: '17px 17px',
            }}
          >
            <div className="grid gap-5 sm:grid-cols-3">
              {[
                {
                  c: 'var(--accent)',
                  n: '1',
                  h: 'POST with a slug',
                  p: 'Add X-Slug: my-page to your POST. The response includes the hosted URL — instantly live at /site/my-page.',
                },
                {
                  c: 'var(--callout-blue)',
                  n: '2',
                  h: 'Two views, one doc',
                  p: '/s/<code> opens the editor with comments & collaboration. /site/<slug> serves the raw HTML — a standalone web page, no chrome.',
                },
                {
                  c: 'var(--callout-green)',
                  n: '3',
                  h: 'PUT to update',
                  p: 'PUT /api/v1/docs/<id> with the doc token replaces the content. The hosted page at /site/<slug> updates automatically.',
                },
              ].map((s) => (
                <div key={s.n}>
                  <div
                    className="mb-2.5 flex size-9 items-center justify-center rounded-lg font-serif text-base font-bold text-white"
                    style={{ background: s.c }}
                  >
                    {s.n}
                  </div>
                  <h3 className="font-serif text-base font-semibold">{s.h}</h3>
                  <p className="mt-1 text-[13px] text-muted-foreground">{s.p}</p>
                </div>
              ))}
            </div>
          </div>

          {/* CORS proxy card */}
          <div
            className="mt-5 rounded-2xl border bg-card p-6 shadow-sm"
            style={{ borderColor: 'var(--border)' }}
          >
            <p
              className="text-xs font-bold uppercase tracking-wider"
              style={{ color: 'var(--callout-blue)' }}
            >
              Key differentiator · the forward proxy
            </p>
            <h3 className="mt-2 font-serif text-lg font-semibold">
              Hosted pages can fetch live data
            </h3>
            <p className="mt-1.5 text-[13.5px] text-muted-foreground">
              Static hosts can&apos;t call external APIs from the browser — CORS blocks
              them. HTML Docs includes a forward proxy at{' '}
              <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.85em]">
                /api/proxy?url=…
              </code>{' '}
              so your hosted dashboard can fetch Yahoo Finance, weather APIs, or any
              public endpoint. GET-only, 100 req/min, 10 MB max.
            </p>
          </div>

          {/* built-tonight examples */}
          <div className="mt-5 grid gap-4 sm:grid-cols-3">
            {[
              {
                h: 'Live stock dashboard',
                d: 'Real-time semiconductor stock data from Yahoo Finance via the proxy, with Chart.js sparklines and auto-refresh.',
                link: 'https://www.html-docs.com/site/semi-dashboard-live',
              },
              {
                h: 'Pomodoro timer',
                d: 'Interactive focus timer with Web Audio ambient sounds, YouTube & Spotify embeds, localStorage stats.',
                link: 'https://www.html-docs.com/site/pomodoro',
              },
              {
                h: 'Morning newspaper',
                d: 'Broadsheet-style newspaper with live news — multi-column layout, real headlines, market data.',
                link: 'https://www.html-docs.com/site/daily-dispatch',
              },
            ].map((ex) => (
              <div
                key={ex.h}
                className="flex flex-col rounded-2xl border bg-card p-5 shadow-sm"
                style={{ borderColor: 'var(--border)' }}
              >
                <h4 className="font-serif text-[15.5px] font-semibold">{ex.h}</h4>
                <p className="mt-0.5 mb-3 flex-1 text-[12.5px] text-muted-foreground">
                  {ex.d}
                </p>
                <a
                  href={ex.link}
                  className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-accent-deep hover:text-accent"
                >
                  See it live <ArrowRight className="size-3.5" />
                </a>
              </div>
            ))}
          </div>

          {/* hosting prompt */}
          <div className="mt-5">
            <PromptCard
              prompt={`Build a live dashboard that tracks [SUBJECT] and publish it to HTML Docs with the slug [SLUG]. Use the HTML Docs proxy at /api/proxy?url= for any external API calls that would otherwise be blocked by CORS.`}
              label="Try this prompt"
            />
          </div>
        </section>

        {/* 4. THE LOOP IN ACTION */}
        <section id="s4" className="scroll-mt-20 py-8">
          <SectionHead
            id="s4"
            num="4"
            title="The loop in action — review & edit"
            sub="What the review and iterate phases actually look like"
          />
          <p className="mb-6 max-w-[740px] text-[17px] text-muted-foreground">
            Hand any HTML Docs link to an agent and it can act on the doc itself:
            leave anchored review comments, or edit it section by section. Agent
            contributions are clearly badged in the editor.
          </p>

          {/* review */}
          <div
            className="mb-4 rounded-2xl border bg-card p-6 shadow-sm"
            style={{ borderColor: 'var(--border)' }}
          >
            <p
              className="mb-1 text-xs font-bold uppercase tracking-wider"
              style={{ color: 'var(--callout-blue)' }}
            >
              Review phase · an agent comments on a doc
            </p>
            <div className="my-3">
              <PromptCard
                agent
                prompt={
                  'Review this HTML Docs page and comment on anything unclear or unsupported: https://www.html-docs.com/s/9b017ee231'
                }
              />
            </div>
            <p className="mb-2 text-[13px] text-muted-foreground">
              The agent posts comments anchored to the exact text — each one
              highlights on the page:
            </p>
            <div
              className="overflow-hidden rounded-xl border"
              style={{ borderColor: 'var(--border)' }}
            >
              <div
                className="flex items-center gap-1.5 px-3 py-2"
                style={{
                  background: 'var(--muted)',
                  borderBottom: '1px solid var(--border)',
                }}
              >
                <span className="size-2 rounded-full bg-secondary" />
                <span className="size-2 rounded-full bg-secondary" />
                <span className="size-2 rounded-full bg-secondary" />
                <span className="ml-1.5 font-mono text-[11px] text-muted-foreground">
                  html-docs.com/s/9b017ee231
                </span>
              </div>
              <div className="p-4">
                <p className="text-[13.5px] leading-relaxed">
                  This is the event of the week — with NVDA at a{' '}
                  <mark
                    className="rounded-sm px-0.5"
                    style={{ background: '#FFE89A' }}
                  >
                    $5.5T market cap
                  </mark>{' '}
                  and semis driving cap gains over six weeks, the guidance will move
                  the entire market.
                </p>
                <div
                  className="mt-3 flex gap-2.5 rounded-lg border p-3"
                  style={{
                    background: 'var(--callout-blue-bg)',
                    borderColor: 'rgba(74,111,165,0.3)',
                  }}
                >
                  <div
                    className="flex size-7 shrink-0 items-center justify-center rounded-lg"
                    style={{ background: 'rgba(74,111,165,0.16)', color: 'var(--callout-blue)' }}
                  >
                    <Sparkles className="size-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] font-bold">Doc Reviewer</span>
                      <span
                        className="rounded px-1.5 py-0.5 text-[9px] font-extrabold tracking-wide text-white"
                        style={{ background: 'var(--callout-blue)' }}
                      >
                        AGENT
                      </span>
                    </div>
                    <p className="mt-0.5 text-[12.5px] text-muted-foreground">
                      &quot;$5.5T market cap&quot; needs a source — and it is stated
                      as both a bull and a bear signal elsewhere. Worth reconciling.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* edit */}
          <div
            className="rounded-2xl border bg-card p-6 shadow-sm"
            style={{ borderColor: 'var(--border)' }}
          >
            <p className="mb-1 text-xs font-bold uppercase tracking-wider text-accent">
              Iterate phase · an agent edits a doc
            </p>
            <div className="my-3">
              <PromptCard
                prompt={
                  'Read the open comments on https://www.html-docs.com/s/9b017ee231 and revise the doc to address them.'
                }
              />
            </div>
            <p className="mb-2 text-[13px] text-muted-foreground">
              The agent patches just the regions that need it — every other section,
              and every other comment anchor, stays intact:
            </p>
            <div className="space-y-2">
              <div
                className="rounded-lg border p-3 text-[13px]"
                style={{
                  background: 'var(--callout-red-bg)',
                  borderColor: 'var(--border)',
                  color: 'var(--muted-foreground)',
                }}
              >
                <span
                  className="mb-1 block text-[9.5px] font-bold uppercase tracking-wider"
                  style={{ color: 'var(--callout-red)' }}
                >
                  Before
                </span>
                This is the event of the week — potentially the event of the quarter
                — and depending on how things land it could end up moving the entire
                market in a fairly significant way.
              </div>
              <div
                className="rounded-lg border p-3 text-[13px]"
                style={{
                  background: 'var(--callout-green-bg)',
                  borderColor: 'rgba(90,133,86,0.4)',
                }}
              >
                <span
                  className="mb-1 block text-[9.5px] font-bold uppercase tracking-wider"
                  style={{ color: 'var(--callout-green)' }}
                >
                  After · edited by agent
                </span>
                The event of the week, maybe the quarter. How this lands moves the
                whole market.
              </div>
            </div>
          </div>
        </section>

        {/* 5. PROMPTS */}
        <section id="s5" className="scroll-mt-20 py-8">
          <SectionHead
            id="s5"
            num="5"
            title="Prompts that make beautiful HTML Docs"
            sub="Copy a prompt, swap in your subject — each one publishes a live HTML Docs page"
          />
          <p className="mb-6 max-w-[740px] text-[17px] text-muted-foreground">
            With the skill installed, your agent publishes straight to HTML Docs —
            every prompt below produces a real, shareable page you can then review
            and iterate on with the loop in section 2.
          </p>

          {/* featured */}
          <div
            className="rounded-2xl border p-6 shadow-sm"
            style={{
              borderColor: 'rgba(201,100,66,0.28)',
              background:
                'linear-gradient(180deg, rgba(201,100,66,0.07), rgba(201,100,66,0.02))',
            }}
          >
            <span className="mb-2.5 inline-block rounded-full bg-accent px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-wider text-accent-foreground">
              ★ Featured · going viral right now
            </span>
            <h3 className="font-serif text-lg font-semibold">
              The living implementation-notes doc
            </h3>
            <p className="mt-1.5 text-[13.5px] text-muted-foreground">
              A coding-agent prompt that blew up on X this week. Instead of a local
              file, the agent keeps the notes as a live HTML Docs page — created
              once, then edited as it works, so you can watch decisions land and
              comment on the open questions in real time.
            </p>
            <div className="mt-3">
              <PromptCard prompt={PROMPTS.implNotes} />
            </div>
            <p className="mt-2.5 text-xs text-muted-foreground">
              Prompt pattern popularised by Thariq (
              <a
                href="https://x.com/trq212"
                className="text-accent hover:text-accent-deep"
              >
                @trq212
              </a>
              ) — who already says &quot;HTML is the new markdown.&quot; This adapts
              it to a shareable, commentable HTML Docs page.
            </p>
          </div>

          {/* example grid */}
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            {[
              {
                h: 'Design review for a web page',
                d: 'Get a real web-page design, then steer it with comments — no re-prompting from scratch.',
                prompt: PROMPTS.designReview,
                link: null,
                note: '↳ The design-review loop from section 2',
              },
              {
                h: 'Reverse-engineered PRD',
                d: 'Point your agent at a codebase; get a full product requirements doc — personas, features, journeys.',
                prompt: PROMPTS.prd,
                link: 'https://www.html-docs.com/d/ccdb8a88-76cc-4689-8f95-49c3f06352e9?token=04cfea63',
                note: null,
              },
              {
                h: 'Product & growth strategy',
                d: 'Research a topic and turn it into a strategy doc with diagrams, a roadmap, and a priority matrix.',
                prompt: PROMPTS.strategy,
                link: 'https://www.html-docs.com/s/9b017ee231',
                note: null,
              },
              {
                h: 'Step-by-step setup guide',
                d: 'Turn a fiddly process into a clean walkthrough with exact commands and a checklist.',
                prompt: PROMPTS.guide,
                link: 'https://www.html-docs.com/s/64e3ba3c9a',
                note: null,
              },
            ].map((ex) => (
              <div
                key={ex.h}
                className="flex flex-col rounded-2xl border bg-card p-5 shadow-sm"
                style={{ borderColor: 'var(--border)' }}
              >
                <h4 className="font-serif text-[15.5px] font-semibold">{ex.h}</h4>
                <p className="mt-0.5 mb-2 text-[12.5px] text-muted-foreground">
                  {ex.d}
                </p>
                <PromptCard prompt={ex.prompt} />
                <div className="mt-3">
                  {ex.link ? (
                    <a
                      href={ex.link}
                      className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-accent-deep hover:text-accent"
                    >
                      See a real example <ArrowRight className="size-3.5" />
                    </a>
                  ) : (
                    <span className="text-[12.5px] text-muted-foreground">
                      {ex.note}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 6. THE SKILL */}
        <section id="s6" className="scroll-mt-20 py-8">
          <SectionHead
            id="s6"
            num="6"
            title="The skill — copy, paste, done"
            sub="The whole file. Copy it as-is — save it, or hand it straight to your agent"
          />
          <p className="mb-6 max-w-[740px] text-[17px] text-muted-foreground">
            No SDK, no MCP server, no key to mint. The entire skill is the file
            below — plain instructions and{' '}
            <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.85em]">
              curl
            </code>
            . Copy it into{' '}
            <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.85em]">
              ~/.claude/skills/html-docs/SKILL.md
            </code>
            , or paste the whole thing into your agent and say &quot;use this.&quot;
          </p>

          <div
            className="overflow-hidden rounded-xl border"
            style={{ borderColor: 'var(--border)' }}
          >
            <div
              className="flex items-center justify-between px-3 py-2.5 pl-4"
              style={{ background: 'var(--muted)', borderBottom: '1px solid var(--border)' }}
            >
              <span className="font-mono text-[11.5px] font-semibold text-muted-foreground">
                SKILL.md
              </span>
              <CopyButton
                text={SKILL_MD}
                label="Copy skill"
                className="bg-accent px-3 py-1.5 text-accent-foreground hover:bg-accent-deep"
              />
            </div>
            <pre
              className="max-h-[440px] overflow-auto bg-card px-4 py-4 font-mono text-[11.5px] leading-relaxed"
            >
              {SKILL_MD}
            </pre>
          </div>
          <p className="mt-2 text-[11.5px] text-muted-foreground">
            ↳ The skill is also always available raw at{' '}
            <a
              href="/agents/skill.md"
              className="font-medium text-accent hover:text-accent-deep"
            >
              html-docs.com/agents/skill.md
            </a>{' '}
            — copy from there, or curl it.
          </p>
        </section>

        {/* closing CTA */}
        <section className="py-10">
          <div
            className="rounded-2xl border bg-card p-8 text-center shadow-sm"
            style={{ borderColor: 'var(--border)' }}
          >
            <h2 className="font-serif text-2xl font-semibold">
              Install it once. Your agent makes docs forever.
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
              One file, three verbs — create, edit, comment. The lower the install
              cost, the sooner your next doc writes itself.
            </p>
            <a
              href="#s1"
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
            HTML Docs — the shared canvas for you and your agents.
          </p>
          <div className="mt-2 flex justify-center gap-4 text-sm">
            <Link href="/learn" className="text-accent hover:text-accent-deep">
              Guide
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
