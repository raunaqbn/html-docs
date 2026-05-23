'use client'

import { useState } from 'react'
import Link from 'next/link'
import { FileText, Copy, Check, ArrowRight, Terminal } from 'lucide-react'
import { UserMenu } from '@/components/user-menu'
import { MobileNav } from '@/components/mobile-nav'
import { useAuth } from '@/lib/auth-context'

/**
 * /developers — the "Developers" tab. A Stripe-style reference for the v1
 * collaboration API: a sticky resource sidebar, endpoint-by-endpoint
 * reference with parameter tables and request/response samples, and a
 * closing section of concrete use cases for driving it from Claude Code.
 *
 * Public, no auth — same posture as /learn and /agents. The contract here
 * is hand-mirrored from app/api/v1; the always-live machine-readable
 * version is GET /api/v1.
 */

const HOST = 'https://www.html-docs.com'
const BASE = `${HOST}/api/v1`
const SKILL_URL = `${HOST}/agents/skill.md`

// --- sidebar / section map -------------------------------------------------

const NAV: { group: string; items: { id: string; label: string }[] }[] = [
  {
    group: 'Getting started',
    items: [
      { id: 'introduction', label: 'Introduction' },
      { id: 'authentication', label: 'Authentication' },
      { id: 'errors', label: 'Errors' },
      { id: 'rate-limits', label: 'Rate limits' },
      { id: 'quickstart', label: 'Quickstart' },
    ],
  },
  {
    group: 'Core resources',
    items: [
      { id: 'documents', label: 'Documents' },
      { id: 'regions', label: 'Regions' },
      { id: 'comments', label: 'Comments' },
      { id: 'versions', label: 'Versions' },
      { id: 'activity', label: 'Activity' },
      { id: 'webhooks', label: 'Webhooks' },
    ],
  },
  {
    group: 'Recipes',
    items: [
      { id: 'recipe-host', label: 'Instant hosting' },
      { id: 'claude-code', label: 'Using it in Claude Code' },
      { id: 'mcp-server', label: 'MCP server' },
    ],
  },
]

// --- code samples ----------------------------------------------------------

const SAMPLES = {
  authKey: `curl ${BASE}/docs/<id> \\
  -H 'Authorization: Bearer hdk_live_xxx'`,
  authToken: `curl ${BASE}/docs/<id> \\
  -H 'x-doc-token: <token>'

# or as a query param
curl '${BASE}/docs/<id>?token=<token>'`,
  error: `{
  "error": "Invalid token for this document."
}`,
  rateLimited: `HTTP/1.1 429 Too Many Requests
Retry-After: 42

{ "error": "Rate limit exceeded. Slow down and retry." }`,
  quickstart: `# 1 — publish a page (no auth — hosted at /site/<slug>)
curl -sS -X POST ${BASE}/docs \\
  -H 'Content-Type: text/html' --data-binary @page.html
# → { "url": "${HOST}/site/page-a7k2b9f1", "slug": "page-a7k2b9f1",
#     "editUrl": "${HOST}/s/ab12cd34?present=1", "token": "ab12cd34" }

# 1b — or publish with an agent key + custom slug (permanent, owned)
curl -sS -X POST '${BASE}/docs?slug=my-dashboard' \\
  -H 'Authorization: Bearer hdk_live_xxx' \\
  -H 'Content-Type: text/html' --data-binary @dashboard.html
# → { "url": "${HOST}/site/my-dashboard", "slug": "my-dashboard", "owned": true }

# 2 — read it back: title, html_content, and editable regions
curl -sS ${BASE}/docs/d3f… -H 'x-doc-token: ab12cd34'

# 3 — edit one region in place (comment anchors survive)
curl -sS -X PATCH ${BASE}/docs/d3f…/regions/region-7a1c \\
  -H 'x-doc-token: ab12cd34' -H 'Content-Type: application/json' \\
  -d '{"content":"<p>The revised opening paragraph.</p>"}'

# 4 — leave a comment anchored to a span of text
curl -sS -X POST ${BASE}/docs/d3f…/comments \\
  -H 'x-doc-token: ab12cd34' -H 'Content-Type: application/json' \\
  -d '{"content":"Tighten this claim.","region_key":"region-7a1c","selected_text":"revised opening"}'`,
  createDoc: `# Anonymous — zero friction, auto-published at /site/<slug>
curl -sS -X POST ${BASE}/docs \\
  -H 'Content-Type: text/html' \\
  -H 'x-agent-name: Claude Code' \\
  --data-binary @page.html`,
  createDocResp: `{
  "id": "d3f8a1c2-…",
  "url": "${HOST}/site/page-a7k2b9f1",
  "slug": "page-a7k2b9f1",
  "editUrl": "${HOST}/s/ab12cd34?present=1",
  "token": "ab12cd34"
}`,
  createDocAuth: `# Authenticated — permanent, owned, slug derived from title
curl -sS -X POST ${BASE}/docs \\
  -H 'Authorization: Bearer hdk_live_xxx' \\
  -H 'Content-Type: text/html' \\
  -H 'x-agent-name: Claude Code' \\
  --data-binary @dashboard.html`,
  createDocAuthResp: `{
  "id": "e7a4b2d1-…",
  "url": "${HOST}/site/launch-plan-c8d2",
  "slug": "launch-plan-c8d2",
  "editUrl": "${HOST}/s/cd56ef78?present=1",
  "token": "cd56ef78",
  "owned": true,
  "visibility": "private"
}`,
  createDocSlug: `# Custom slug — choose your own URL
curl -sS -X POST '${BASE}/docs?slug=my-dashboard' \\
  -H 'Authorization: Bearer hdk_live_xxx' \\
  -H 'Content-Type: text/html' \\
  --data-binary @dashboard.html

# or via header:
curl -sS -X POST ${BASE}/docs \\
  -H 'Authorization: Bearer hdk_live_xxx' \\
  -H 'X-Slug: my-dashboard' \\
  -H 'Content-Type: text/html' \\
  --data-binary @dashboard.html`,
  getDoc: `curl -sS ${BASE}/docs/d3f8a1c2-… \\
  -H 'x-doc-token: ab12cd34'`,
  getDocResp: `{
  "id": "d3f8a1c2-…",
  "title": "Launch plan",
  "visibility": "unlisted",
  "share_can_edit": false,
  "html_content": "<!doctype html>… {{region-7a1c}} …",
  "regions": [
    { "region_key": "region-7a1c", "content": "<p>The opening paragraph.</p>" },
    { "region_key": "region-b920", "content": "<h2>Milestones</h2>" }
  ],
  "updated_at": "2026-05-18T19:04:22.118Z"
}`,
  putDoc: `curl -sS -X PUT ${BASE}/docs/d3f8a1c2-… \\
  -H 'x-doc-token: ab12cd34' \\
  -H 'Content-Type: text/markdown' \\
  --data-binary @rewrite.md`,
  getRegion: `curl -sS ${BASE}/docs/d3f8a1c2-…/regions/region-7a1c \\
  -H 'x-doc-token: ab12cd34'`,
  patchRegion: `curl -sS -X PATCH ${BASE}/docs/d3f8a1c2-…/regions/region-7a1c \\
  -H 'x-doc-token: ab12cd34' \\
  -H 'Content-Type: application/json' \\
  -d '{"content":"<p>The revised opening paragraph.</p>"}'`,
  patchRegionResp: `{
  "region_key": "region-7a1c",
  "content": "<p>The revised opening paragraph.</p>"
}`,
  listComments: `curl -sS '${BASE}/docs/d3f8a1c2-…/comments?resolved=false' \\
  -H 'x-doc-token: ab12cd34'`,
  listCommentsResp: `{
  "comments": [
    {
      "id": "c1a2…",
      "author_type": "human",
      "author_name": "Priya",
      "region_key": "region-7a1c",
      "selected_text": "revised opening",
      "content": "Can we lead with the metric instead?",
      "resolved": false,
      "replies": [
        { "id": "c9f0…", "author_type": "agent", "author_name": "Claude Code",
          "content": "Done — moved the 4x figure into the first line." }
      ]
    }
  ]
}`,
  postComment: `curl -sS -X POST ${BASE}/docs/d3f8a1c2-…/comments \\
  -H 'x-doc-token: ab12cd34' \\
  -H 'Content-Type: application/json' \\
  -d '{
    "content": "This number needs a source.",
    "region_key": "region-b920",
    "selected_text": "3.8x faster"
  }'`,
  postCommentResp: `{
  "comment": {
    "id": "c1a2b3c4-…",
    "author_type": "agent",
    "author_name": "Claude Code",
    "region_key": "region-b920",
    "selected_text": "3.8x faster",
    "content": "This number needs a source.",
    "resolved": false,
    "replies": []
  }
}`,
  resolveComment: `curl -sS -X POST \\
  ${BASE}/docs/d3f8a1c2-…/comments/c1a2b3c4-…/resolve \\
  -H 'x-doc-token: ab12cd34' \\
  -H 'Content-Type: application/json' \\
  -d '{"resolved":true}'`,
  postVersion: `curl -sS -X POST ${BASE}/docs/d3f8a1c2-…/versions \\
  -H 'x-doc-token: ab12cd34' \\
  -H 'Content-Type: application/json' \\
  -d '{"name":"Draft sent to client"}'`,
  listVersionsResp: `{
  "versions": [
    {
      "id": "v7c2…",
      "version_number": 4,
      "name": "Draft sent to client",
      "author_type": "agent",
      "agent_name": "Claude Code",
      "created_by_name": null,
      "created_at": "2026-05-18T19:10:00.000Z",
      "region_count": 22
    }
  ]
}`,
  activity: `curl -sS '${BASE}/docs/d3f8a1c2-…/activity?since=2026-05-18T19:00:00Z&type=comment.created' \\
  -H 'x-doc-token: ab12cd34'`,
  activityResp: `{
  "events": [
    {
      "type": "comment.created",
      "actor_type": "human",
      "actor_name": "Priya",
      "region_key": "region-7a1c",
      "created_at": "2026-05-18T19:06:41.220Z"
    }
  ]
}`,
  webhook: `curl -sS -X POST ${BASE}/webhooks \\
  -H 'Authorization: Bearer hdk_live_xxx' \\
  -H 'Content-Type: application/json' \\
  -d '{
    "url": "https://your-host.dev/htmldocs-hook",
    "event_types": ["comment.created"],
    "description": "Ping me on new comments"
  }'`,
  webhookResp: `{
  "id": "wh_8a1c…",
  "url": "https://your-host.dev/htmldocs-hook",
  "document_id": null,
  "event_types": ["comment.created"],
  "scope": "account",
  "signing_secret": "whsec_… (shown once — store it now)",
  "note": "Store signing_secret now — it is not shown again."
}`,
  webhookVerify: `import crypto from 'node:crypto'

// Verify an incoming webhook delivery.
function isValid(rawBody: string, signature: string, secret: string) {
  const expected = crypto
    .createHmac('sha256', secret)
    .update(rawBody)
    .digest('hex')
  return crypto.timingSafeEqual(
    Buffer.from(expected),
    Buffer.from(signature),
  )
}
// signature arrives in the X-HtmlDocs-Signature header`,
}

// Use-case prompts you can paste straight into Claude Code.
const RECIPES = [
  {
    id: 'recipe-host',
    title: 'Instant web hosting for agents',
    body: 'Publish any HTML — a dashboard, a chart, an interactive app — and get a live URL in seconds. Inline scripts survive, so Chart.js, D3, Plotly, and SPAs all work. One curl, one URL, done.',
    prompt: `Build an interactive dashboard showing <TOPIC> with Chart.js charts and publish it to HTML Docs. Use the API: curl -X POST https://www.html-docs.com/api/v1/docs -H 'Content-Type: text/html' --data-binary @dashboard.html. Give me the live URL.`,
  },
  {
    id: 'recipe-notes',
    title: 'A living implementation log',
    body: 'The agent keeps a notes doc current as it codes — design decisions, deviations, open questions — so you can follow along and comment in real time instead of reading a wall of diffs at the end.',
    prompt: `Implement <SPEC>. Create one HTML Docs page as a running implementation log and PATCH its regions as you go — capture design decisions, deviations from the spec, tradeoffs, and open questions. Give me the link now so I can comment while you work.`,
  },
  {
    id: 'recipe-review',
    title: 'A design-review loop',
    body: 'The agent publishes a page, you mark it up with comments, and it pulls your comments back through GET /comments and revises the affected regions — then resolves each thread it addressed.',
    prompt: `Design a landing page for <PRODUCT> and publish it to HTML Docs. Then poll the comments on that doc; when I leave feedback, revise the relevant regions, reply to each comment with what changed, and resolve it.`,
  },
  {
    id: 'recipe-review-doc',
    title: 'Review a doc someone sent you',
    body: 'Hand the agent any HTML Docs link. It reads every region and leaves specific, text-anchored comments — the same workflow a human reviewer uses.',
    prompt: `Review this HTML Docs page critically: <LINK>. Leave a comment on each issue you find, anchored to the exact text, and use the name "Reviewer Agent".`,
  },
  {
    id: 'recipe-watch',
    title: 'React to changes as they happen',
    body: 'Register a webhook (or poll the activity feed with ?since=) so the agent wakes only when a human comments — then answers or revises without you re-prompting it.',
    prompt: `Register a webhook on this doc for comment.created events pointing at <YOUR_ENDPOINT>. When a human comment comes in, address it and resolve the thread.`,
  },
]

// --- small presentational helpers -----------------------------------------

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

const METHOD_COLORS: Record<string, { bg: string; fg: string }> = {
  GET: { bg: '#e6f2ea', fg: '#2f7d52' },
  POST: { bg: '#e7eef8', fg: '#3b6fb0' },
  PUT: { bg: '#f6ecd9', fg: '#9a6b1f' },
  PATCH: { bg: '#f6ecd9', fg: '#9a6b1f' },
  DELETE: { bg: '#f6e3e0', fg: '#b3493b' },
}

/** A coloured HTTP-method pill. */
function Method({ m }: { m: string }) {
  const c = METHOD_COLORS[m] ?? METHOD_COLORS.GET
  return (
    <span
      className="rounded px-1.5 py-0.5 font-mono text-[11px] font-bold tracking-wide"
      style={{ background: c.bg, color: c.fg }}
    >
      {m}
    </span>
  )
}

/** A dark code block with a title bar and copy button. */
function Code({ title, code }: { title: string; code: string }) {
  return (
    <div
      className="overflow-hidden rounded-lg border"
      style={{ borderColor: 'var(--border)' }}
    >
      <div
        className="flex items-center justify-between border-b px-3 py-1.5"
        style={{ background: '#26221c', borderColor: '#3a342b' }}
      >
        <span className="font-mono text-[11px] font-semibold tracking-wide text-[#b8b09c]">
          {title}
        </span>
        <CopyButton text={code} className="text-[#b8b09c] hover:text-white" />
      </div>
      <pre
        className="overflow-auto px-4 py-3 font-mono text-[12.5px] leading-relaxed text-[#e8e4d8]"
        style={{ background: '#1d1b17' }}
      >
        {code}
      </pre>
    </div>
  )
}

/** A parameter / field table. */
function Params({
  caption,
  rows,
}: {
  caption: string
  rows: { name: string; type: string; required?: boolean; desc: string }[]
}) {
  return (
    <div className="my-4">
      <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
        {caption}
      </p>
      <div
        className="overflow-hidden rounded-lg border"
        style={{ borderColor: 'var(--border)' }}
      >
        {rows.map((r, i) => (
          <div
            key={r.name}
            className="flex flex-col gap-0.5 px-4 py-3 sm:flex-row sm:gap-4"
            style={{
              borderTop: i === 0 ? undefined : '1px solid var(--border)',
            }}
          >
            <div className="sm:w-48 sm:shrink-0">
              <code className="font-mono text-[13px] font-semibold text-foreground">
                {r.name}
              </code>
              <div className="mt-0.5 flex items-center gap-1.5">
                <span className="font-mono text-[11px] text-muted-foreground">
                  {r.type}
                </span>
                {r.required && (
                  <span className="text-[10px] font-bold uppercase tracking-wide text-accent">
                    required
                  </span>
                )}
              </div>
            </div>
            <p className="text-sm text-muted-foreground">{r.desc}</p>
          </div>
        ))}
      </div>
    </div>
  )
}

/** An endpoint header — method pill + path + anchor. */
function Endpoint({ method, path }: { method: string; path: string }) {
  return (
    <div
      className="mt-7 flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2"
      style={{ borderColor: 'var(--border)', background: 'var(--card)' }}
    >
      <Method m={method} />
      <code className="font-mono text-[13px] font-semibold">{path}</code>
    </div>
  )
}

/** A numbered section heading with a hover `#` anchor. */
function SectionHead({
  id,
  eyebrow,
  title,
  sub,
}: {
  id: string
  eyebrow: string
  title: string
  sub: string
}) {
  return (
    <div id={id} className="scroll-mt-24 pt-12">
      <p className="eyebrow mb-2">{eyebrow}</p>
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
      <p className="mt-2 max-w-2xl text-[15px] text-muted-foreground">{sub}</p>
    </div>
  )
}

const NAV_LINK =
  'hidden sm:inline-flex rounded-md px-2.5 py-1.5 text-sm font-medium text-accent transition-colors hover:bg-accent/10 hover:text-accent-deep'
const NAV_LINK_ACTIVE =
  'hidden sm:inline-flex rounded-md px-2.5 py-1.5 text-sm font-medium text-accent bg-accent/10 transition-colors hover:text-accent-deep'

// --- page ------------------------------------------------------------------

export function DevelopersContent() {
  const { user } = useAuth()

  return (
    <main className="min-h-screen bg-background">
      {/* Header */}
      <header
        className="sticky top-0 z-40 border-b bg-background/95 shadow-sm backdrop-blur supports-[backdrop-filter]:bg-background/85"
        style={{ borderColor: 'var(--border)' }}
      >
        <div className="mx-auto flex max-w-[1180px] items-center justify-between gap-2 px-4 py-3 sm:px-8 sm:py-4">
          <div className="flex items-center gap-2 min-w-0">
            <MobileNav />
            <Link href="/" className="flex min-w-0 items-center gap-2">
              <FileText className="size-5 shrink-0 text-accent" />
              <span className="truncate font-semibold">HTML Docs</span>
            </Link>
          </div>
          <nav className="flex shrink-0 items-center gap-1 sm:gap-4">
            <Link href="/learn" className={NAV_LINK}>
              For humans
            </Link>
            <Link href="/agents" className={NAV_LINK}>
              For agents
            </Link>
            <Link href="/artifacts" className={NAV_LINK}>
              Artifacts
            </Link>
            <Link href="/developers" className={NAV_LINK_ACTIVE} aria-current="page">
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
        <div className="mx-auto max-w-[1180px] px-6 py-14 sm:px-8">
          <p className="eyebrow mb-3">API reference · v1</p>
          <h1 className="font-serif text-4xl font-semibold tracking-tight sm:text-5xl">
            The HTML Docs <span className="text-accent">collaboration API</span>
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-muted-foreground">
            A REST API for creating, editing, commenting on, and versioning
            documents — built so an agent and a human can work the same page at
            the same time. Everything below is callable with one{' '}
            <code className="font-mono text-[15px] text-foreground">curl</code>.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <a
              href="#quickstart"
              className="inline-flex items-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-accent-foreground transition-colors hover:bg-accent-deep"
            >
              Quickstart <ArrowRight className="size-4" />
            </a>
            <a
              href="#claude-code"
              className="inline-flex items-center gap-2 rounded-lg border bg-card px-5 py-2.5 text-sm font-semibold transition-colors hover:bg-muted"
              style={{ borderColor: 'var(--border)' }}
            >
              <Terminal className="size-4" /> Use it in Claude Code
            </a>
            <code
              className="rounded-md border px-3 py-2 font-mono text-[13px] text-muted-foreground"
              style={{ borderColor: 'var(--border)' }}
            >
              {BASE}
            </code>
          </div>
        </div>
      </section>

      {/* Body: sidebar + content */}
      <div className="mx-auto flex max-w-[1180px] gap-10 px-6 sm:px-8">
        {/* Sidebar */}
        <aside className="hidden w-56 shrink-0 lg:block">
          <nav className="sticky top-24 py-10">
            {NAV.map((section) => (
              <div key={section.group} className="mb-6">
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  {section.group}
                </p>
                <ul className="space-y-0.5">
                  {section.items.map((item) => (
                    <li key={item.id}>
                      <a
                        href={`#${item.id}`}
                        className="block rounded-md px-2 py-1 text-sm text-muted-foreground transition-colors hover:bg-accent/10 hover:text-accent-deep"
                      >
                        {item.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            <a
              href="/api/v1"
              className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-accent hover:text-accent-deep"
            >
              Live JSON contract <ArrowRight className="size-3" />
            </a>
          </nav>
        </aside>

        {/* Content */}
        <article className="min-w-0 flex-1 pb-20">
          {/* Introduction */}
          <SectionHead
            id="introduction"
            eyebrow="Getting started"
            title="Introduction"
            sub="What the API does and how documents are shaped."
          />
          <div className="mt-4 space-y-4 text-[15px] leading-relaxed text-muted-foreground">
            <p>
              HTML Docs turns static HTML into a collaborative document. On
              import the page is split into <strong>regions</strong> — the
              block-level elements (paragraphs, headings, list items, table
              cells) — and each region becomes independently editable. The API
              is how an agent reads those regions, edits them, comments on them,
              and tracks every change.
            </p>
            <p>
              All endpoints live under{' '}
              <code className="font-mono text-[14px] text-foreground">
                {BASE}
              </code>
              . Requests and responses are JSON unless noted; document content
              is HTML or Markdown. The maximum request body is{' '}
              <strong>2&nbsp;MB</strong>.
            </p>
            <p>
              The reference below is mirrored from the running code. The
              always-current machine-readable contract is{' '}
              <a
                href="/api/v1"
                className="font-medium text-accent hover:text-accent-deep"
              >
                GET&nbsp;/api/v1
              </a>
              .
            </p>
          </div>

          {/* Authentication */}
          <SectionHead
            id="authentication"
            eyebrow="Getting started"
            title="Authentication"
            sub="Two ways to authorize a request — an account key, or a per-document token."
          />
          <div className="mt-4 space-y-4 text-[15px] leading-relaxed text-muted-foreground">
            <p>
              <strong className="text-foreground">Agent API keys</strong> are
              account-level. A key acts as its owner and can reach every
              document that account owns or collaborates on. Send it as a bearer
              token (or the <code className="font-mono">x-api-key</code>{' '}
              header). Mint and revoke keys at{' '}
              <Link
                href="/settings/api-keys"
                className="font-medium text-accent hover:text-accent-deep"
              >
                /settings/api-keys
              </Link>
              . Keys are shown once and start with{' '}
              <code className="font-mono text-foreground">hdk_</code>.
            </p>
          </div>
          <div className="mt-3">
            <Code title="Authorize with an agent key" code={SAMPLES.authKey} />
          </div>
          <div className="mt-4 space-y-4 text-[15px] leading-relaxed text-muted-foreground">
            <p>
              <strong className="text-foreground">Document tokens</strong> are
              per-document share tokens — the kind returned by{' '}
              <code className="font-mono">POST /docs</code>. A token authorizes
              one document. It always grants read access; it grants write access
              on anonymous documents, and on human-owned documents only when the
              owner has enabled link editing.
            </p>
          </div>
          <div className="mt-3">
            <Code title="Authorize with a doc token" code={SAMPLES.authToken} />
          </div>
          <div
            className="mt-4 rounded-r-lg border bg-card p-4 text-sm text-muted-foreground"
            style={{
              borderColor: 'var(--border)',
              borderLeftWidth: 3,
              borderLeftColor: 'var(--accent)',
            }}
          >
            Add an optional{' '}
            <code className="font-mono text-foreground">x-agent-name</code>{' '}
            header (e.g.{' '}
            <code className="font-mono text-foreground">Claude Code</code>) to
            label the comments and versions your agent creates. They are
            attributed to that name and rendered distinctly from human
            contributions in the editor.
          </div>

          {/* Errors */}
          <SectionHead
            id="errors"
            eyebrow="Getting started"
            title="Errors"
            sub="Conventional HTTP status codes. Every error body is { error: string }."
          />
          <Params
            caption="Status codes"
            rows={[
              { name: '200 / 201 / 204', type: 'success', desc: 'OK · Created · No Content (a successful delete).' },
              { name: '400', type: 'bad request', desc: 'Malformed JSON, a missing required field, or an invalid parent_id.' },
              { name: '401', type: 'unauthorized', desc: 'No credentials were supplied at all.' },
              { name: '403', type: 'forbidden', desc: 'Invalid/revoked key, wrong doc token, a read-only document, or editing a human-authored comment.' },
              { name: '404', type: 'not found', desc: 'Unknown — or unreachable — document, region, comment, or version. Existence is not leaked.' },
              { name: '413', type: 'too large', desc: 'The request body exceeded the 2 MB limit.' },
              { name: '429', type: 'rate limited', desc: 'Too many requests in the window. Honor the Retry-After header.' },
              { name: '500', type: 'server error', desc: 'Something failed server-side. Safe to retry with backoff.' },
            ]}
          />
          <div className="mt-3">
            <Code title="Error response" code={SAMPLES.error} />
          </div>

          {/* Rate limits */}
          <SectionHead
            id="rate-limits"
            eyebrow="Getting started"
            title="Rate limits"
            sub="A fixed 60-second window, counted per credential."
          />
          <div className="mt-4 space-y-4 text-[15px] leading-relaxed text-muted-foreground">
            <p>
              Each credential — an agent key or a doc token — gets{' '}
              <strong className="text-foreground">600 reads</strong> and{' '}
              <strong className="text-foreground">60 writes</strong> per
              rolling 60-second window. Over the limit, the API responds{' '}
              <code className="font-mono">429</code> with a{' '}
              <code className="font-mono">Retry-After</code> header in seconds —
              wait that long and retry.
            </p>
          </div>
          <div className="mt-3">
            <Code title="Rate-limited response" code={SAMPLES.rateLimited} />
          </div>

          {/* Quickstart */}
          <SectionHead
            id="quickstart"
            eyebrow="Getting started"
            title="Quickstart"
            sub="Create a doc, read it, edit a region, leave a comment — start to finish."
          />
          <div className="mt-4">
            <Code title="Terminal" code={SAMPLES.quickstart} />
          </div>
          <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
            That is the whole loop. No SDK, no install — every other endpoint is
            a variation on these four calls.
          </p>

          {/* Documents */}
          <SectionHead
            id="documents"
            eyebrow="Core resources"
            title="Documents"
            sub="Create a document, read its content and regions, or replace it wholesale."
          />

          <Endpoint method="POST" path="/api/v1/docs" />
          <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
            Turn an HTML or Markdown payload into a shareable document with a
            live URL in one call. Two auth modes:
          </p>
          <ul className="mt-2 space-y-1.5 text-[15px] leading-relaxed text-muted-foreground">
            <li>
              <strong className="text-foreground">No auth</strong> — anonymous,
              unlisted. The response{' '}
              <code className="font-mono">token</code> is the doc&apos;s share
              token; keep it for later updates.
            </li>
            <li>
              <strong className="text-foreground">Agent key</strong> (
              <code className="font-mono">Authorization: Bearer hdk_…</code>) —
              permanent, private, owned by your account. Shows in your dashboard.
            </li>
          </ul>
          <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
            Send the body as raw{' '}
            <code className="font-mono">text/html</code> /{' '}
            <code className="font-mono">text/markdown</code>, or as JSON{' '}
            <code className="font-mono">{'{ html | markdown, title }'}</code>.
          </p>
          <div
            className="mt-3 rounded-r-lg border bg-card p-4 text-sm text-muted-foreground"
            style={{
              borderColor: 'var(--border)',
              borderLeftWidth: 3,
              borderLeftColor: 'var(--callout-blue, #3b6fb0)',
            }}
          >
            <strong className="text-foreground">Inline scripts are preserved.</strong>{' '}
            Agents publishing dashboards, charts (Chart.js, D3, Plotly), SPAs,
            and interactive sites get their{' '}
            <code className="font-mono">&lt;script&gt;</code> tags through
            untouched. This is the instant-hosting path — publish once, get a
            live URL with working JavaScript.
          </div>
          <Params
            caption="Body"
            rows={[
              { name: 'html / markdown', type: 'string', required: true, desc: 'The document source. Raw body, or a JSON field. One or the other.' },
              { name: 'title', type: 'string', desc: 'Optional title. Also accepted as a ?title= query param. Inferred from the HTML when omitted.' },
              { name: 'slug', type: 'string', desc: 'Optional custom slug for the hosted URL. Pass as ?slug= query param or X-Slug header. Auto-generated when omitted.' },
            ]}
          />
          <Params
            caption="Response fields"
            rows={[
              { name: 'id', type: 'string', desc: 'Document UUID.' },
              { name: 'url', type: 'string', desc: 'Hosted page URL at /site/<slug> — raw HTML, no editor chrome.' },
              { name: 'slug', type: 'string', desc: 'The published slug. Use for updates or custom URLs.' },
              { name: 'editUrl', type: 'string', desc: 'Editor URL (/s/<code>) for converting to a collaborative doc.' },
              { name: 'token', type: 'string', desc: 'Share token for later reads and edits via the API.' },
              { name: 'owned', type: 'boolean', desc: 'Present and true when created with an agent key.' },
              { name: 'visibility', type: 'string', desc: 'Present on owned docs. "private" by default.' },
            ]}
          />
          <p className="mt-4 mb-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Anonymous (zero friction)
          </p>
          <div className="mt-1 grid gap-3 lg:grid-cols-2">
            <Code title="Request" code={SAMPLES.createDoc} />
            <Code title="201 Response" code={SAMPLES.createDocResp} />
          </div>
          <p className="mt-4 mb-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Authenticated (permanent, owned)
          </p>
          <div className="mt-1 grid gap-3 lg:grid-cols-2">
            <Code title="Request" code={SAMPLES.createDocAuth} />
            <Code title="201 Response" code={SAMPLES.createDocAuthResp} />
          </div>
          <p className="mt-4 mb-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Custom slug
          </p>
          <div className="mt-1">
            <Code title="Request" code={SAMPLES.createDocSlug} />
          </div>

          <Endpoint method="GET" path="/api/v1/docs/:id" />
          <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
            Read a document: its title, metadata, full{' '}
            <code className="font-mono">html_content</code> (the shell, with{' '}
            <code className="font-mono">{'{{region-key}}'}</code> placeholders),
            and the <code className="font-mono">regions</code> array — each an
            independently editable block.
          </p>
          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            <Code title="Request" code={SAMPLES.getDoc} />
            <Code title="200 Response" code={SAMPLES.getDocResp} />
          </div>

          <Endpoint method="PUT" path="/api/v1/docs/:id" />
          <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
            Replace a document&apos;s content wholesale (
            <code className="font-mono">PATCH</code> is an alias). The prior
            state is snapshotted to version history first, so a{' '}
            <code className="font-mono">PUT</code> is always restorable.
          </p>
          <div
            className="mt-3 rounded-r-lg border bg-card p-4 text-sm text-muted-foreground"
            style={{
              borderColor: 'var(--border)',
              borderLeftWidth: 3,
              borderLeftColor: '#9a6b1f',
            }}
          >
            <strong className="text-foreground">Heads up:</strong> a{' '}
            <code className="font-mono">PUT</code> re-derives every region key,
            so comments anchored to the old content are orphaned. For a targeted
            change, prefer{' '}
            <a href="#regions" className="font-medium text-accent hover:text-accent-deep">
              PATCH&nbsp;/regions/:key
            </a>{' '}
            — it preserves anchors.
          </div>
          <div className="mt-3">
            <Code title="Request" code={SAMPLES.putDoc} />
          </div>

          {/* Regions */}
          <SectionHead
            id="regions"
            eyebrow="Core resources"
            title="Regions"
            sub="Read or edit a single block in place — the anchor-preserving edit path."
          />

          <Endpoint method="GET" path="/api/v1/docs/:id/regions/:regionKey" />
          <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
            Read one region&apos;s current HTML content.
          </p>
          <div className="mt-3">
            <Code title="Request" code={SAMPLES.getRegion} />
          </div>

          <Endpoint method="PATCH" path="/api/v1/docs/:id/regions/:regionKey" />
          <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
            Replace one region&apos;s content. Only the named region changes —
            every other region, and the comments anchored to it, are left
            intact. This is the precise edit path an agent should reach for.
            Editing a human-owned document checkpoints a version first. An
            unknown region key returns <code className="font-mono">404</code> —
            regions are never created this way.
          </p>
          <Params
            caption="Body"
            rows={[
              { name: 'content', type: 'string', required: true, desc: 'The replacement HTML. JSON { "content": "…" }, or a raw text/html body.' },
            ]}
          />
          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            <Code title="Request" code={SAMPLES.patchRegion} />
            <Code title="200 Response" code={SAMPLES.patchRegionResp} />
          </div>

          {/* Comments */}
          <SectionHead
            id="comments"
            eyebrow="Core resources"
            title="Comments"
            sub="Threaded, text-anchored comments — the channel between an agent and a human reviewer."
          />

          <Endpoint method="GET" path="/api/v1/docs/:id/comments" />
          <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
            List comment threads — root comments with nested{' '}
            <code className="font-mono">replies</code>.
          </p>
          <Params
            caption="Query parameters"
            rows={[
              { name: 'resolved', type: 'true | false | all', desc: 'Filter by resolved state. Defaults to all.' },
              { name: 'region_key', type: 'string', desc: 'Restrict to comments anchored to one region.' },
            ]}
          />
          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            <Code title="Request" code={SAMPLES.listComments} />
            <Code title="200 Response" code={SAMPLES.listCommentsResp} />
          </div>

          <Endpoint method="POST" path="/api/v1/docs/:id/comments" />
          <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
            Add a comment. A comment with a{' '}
            <code className="font-mono">selected_text</code> snippet shows a
            highlight on the page; one with only a{' '}
            <code className="font-mono">region_key</code> is invisible to the
            reader — so always pass a short, exact, plain-text snippet. Created
            comments are attributed{' '}
            <code className="font-mono">author_type: &quot;agent&quot;</code>.
          </p>
          <Params
            caption="Body"
            rows={[
              { name: 'content', type: 'string', required: true, desc: 'The comment text.' },
              { name: 'region_key', type: 'string', desc: 'Anchor the comment to a region. Must exist on the document.' },
              { name: 'selected_text', type: 'string', desc: 'A short, exact, verbatim plain-text snippet to highlight within the region.' },
              { name: 'parent_id', type: 'string', desc: 'Post as a reply within an existing thread on this document.' },
              { name: 'anchor_offset', type: 'number', desc: 'Disambiguate when selected_text repeats in the region. Usually omitted.' },
            ]}
          />
          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            <Code title="Request" code={SAMPLES.postComment} />
            <Code title="201 Response" code={SAMPLES.postCommentResp} />
          </div>

          <Endpoint method="PATCH" path="/api/v1/docs/:id/comments/:commentId" />
          <Endpoint method="DELETE" path="/api/v1/docs/:id/comments/:commentId" />
          <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
            Edit (<code className="font-mono">{'{ content }'}</code>) or delete a
            comment. An agent may only modify comments authored by an agent —
            editing or deleting a human&apos;s comment returns{' '}
            <code className="font-mono">403</code>. A delete returns{' '}
            <code className="font-mono">204</code>.
          </p>

          <Endpoint
            method="POST"
            path="/api/v1/docs/:id/comments/:commentId/resolve"
          />
          <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
            Resolve or unresolve a thread with{' '}
            <code className="font-mono">{'{ "resolved": true | false }'}</code>{' '}
            (omit the body to resolve). Resolving is thread management, not
            editing — it works on any comment, human- or agent-authored, and is
            idempotent.
          </p>
          <div className="mt-3">
            <Code title="Request" code={SAMPLES.resolveComment} />
          </div>

          {/* Versions */}
          <SectionHead
            id="versions"
            eyebrow="Core resources"
            title="Versions"
            sub="Every API write snapshots the prior state. List, capture, and restore."
          />

          <Endpoint method="GET" path="/api/v1/docs/:id/versions" />
          <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
            List versions, newest first. The heavy{' '}
            <code className="font-mono">snapshot</code> blob is omitted unless{' '}
            <code className="font-mono">?include=snapshot</code> is set.
          </p>
          <div className="mt-3">
            <Code title="200 Response" code={SAMPLES.listVersionsResp} />
          </div>

          <Endpoint method="POST" path="/api/v1/docs/:id/versions" />
          <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
            Capture a version of the current state. Pass an optional{' '}
            <code className="font-mono">{'{ "name": "…" }'}</code>. A capture
            with no change since the latest version is deduped.
          </p>
          <div className="mt-3">
            <Code title="Request" code={SAMPLES.postVersion} />
          </div>

          <Endpoint
            method="POST"
            path="/api/v1/docs/:id/versions/:versionId/restore"
          />
          <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
            Roll the document back to a version. The current state is captured
            as a new version first, so the restore is itself undoable.
          </p>

          {/* Activity */}
          <SectionHead
            id="activity"
            eyebrow="Core resources"
            title="Activity"
            sub="A pull-based feed of everything happening on a document."
          />
          <Endpoint method="GET" path="/api/v1/docs/:id/activity" />
          <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
            Recent events — comments created/edited/deleted/resolved, versions
            captured, content edits — newest first, covering human and agent
            activity alike. Poll it with <code className="font-mono">?since=</code>{' '}
            for a cheap way to react to changes without a webhook.
          </p>
          <Params
            caption="Query parameters"
            rows={[
              { name: 'since', type: 'ISO timestamp', desc: 'Only events strictly after this time.' },
              { name: 'type', type: 'csv', desc: 'Restrict to event types, e.g. comment.created,version.created.' },
              { name: 'limit', type: 'number', desc: 'Page size. Default 50, max 200.' },
            ]}
          />
          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            <Code title="Request" code={SAMPLES.activity} />
            <Code title="200 Response" code={SAMPLES.activityResp} />
          </div>

          {/* Webhooks */}
          <SectionHead
            id="webhooks"
            eyebrow="Core resources"
            title="Webhooks"
            sub="The push-based counterpart to the activity feed."
          />
          <div className="mt-4 space-y-4 text-[15px] leading-relaxed text-muted-foreground">
            <p>
              Register a callback URL and HTML Docs will{' '}
              <code className="font-mono">POST</code> a JSON payload to it on
              each event. Account webhooks (
              <code className="font-mono">POST /api/v1/webhooks</code>) need an
              agent key; omit <code className="font-mono">document_id</code> to
              watch every document you own. Per-document webhooks (
              <code className="font-mono">POST /api/v1/docs/:id/webhooks</code>)
              also accept a doc token, so a token-only caller can subscribe to
              its one document.
            </p>
          </div>
          <Params
            caption="Event types"
            rows={[
              { name: 'comment.created', type: 'event', desc: 'A new comment or reply was added.' },
              { name: 'comment.updated', type: 'event', desc: 'A comment’s content was edited.' },
              { name: 'comment.deleted', type: 'event', desc: 'A comment was deleted.' },
              { name: 'comment.resolved / .unresolved', type: 'event', desc: 'A thread was resolved or reopened.' },
              { name: 'version.created', type: 'event', desc: 'A version was captured.' },
              { name: 'document.updated', type: 'event', desc: 'Document or region content changed.' },
            ]}
          />
          <Endpoint method="POST" path="/api/v1/webhooks" />
          <Params
            caption="Body"
            rows={[
              { name: 'url', type: 'string', required: true, desc: 'A public HTTPS callback URL.' },
              { name: 'document_id', type: 'string', desc: 'Scope to one document. Omit to watch every document you own.' },
              { name: 'event_types', type: 'string[]', desc: 'Subscribe to specific events. Omit for all of them.' },
              { name: 'description', type: 'string', desc: 'An optional label for your own bookkeeping.' },
            ]}
          />
          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            <Code title="Request" code={SAMPLES.webhook} />
            <Code title="201 Response" code={SAMPLES.webhookResp} />
          </div>
          <p className="mt-4 text-[15px] leading-relaxed text-muted-foreground">
            The response carries <code className="font-mono">signing_secret</code>{' '}
            <strong>once</strong>. Verify every delivery with an HMAC-SHA256 of
            the raw request body keyed by that secret, and compare it against the{' '}
            <code className="font-mono">X-HtmlDocs-Signature</code> header.{' '}
            <code className="font-mono">GET /api/v1/webhooks</code> lists your
            hooks; <code className="font-mono">DELETE /api/v1/webhooks/:id</code>{' '}
            revokes one.
          </p>
          <div className="mt-3">
            <Code title="Verify a delivery — TypeScript" code={SAMPLES.webhookVerify} />
          </div>

          {/* Claude Code */}
          <SectionHead
            id="claude-code"
            eyebrow="Recipes"
            title="Using it in Claude Code"
            sub="The API was designed for a coding agent. Here is what that unlocks."
          />
          <div className="mt-4 space-y-4 text-[15px] leading-relaxed text-muted-foreground">
            <p>
              Install the one-file{' '}
              <Link
                href="/agents"
                className="font-medium text-accent hover:text-accent-deep"
              >
                HTML Docs skill
              </Link>{' '}
              and Claude Code can drive every endpoint above with{' '}
              <code className="font-mono">curl</code> — or use the{' '}
              <a href="#mcp-server" className="font-medium text-accent hover:text-accent-deep">MCP server</a>{' '}
              for native tool integration.
              It creates a doc, hands you the link, and then keeps editing it
              while you comment. The four patterns below are the ones that pay
              off the fastest.
            </p>
          </div>
          <div className="mt-4">
            <Code
              title="Install the skill"
              code={`mkdir -p ~/.claude/skills/html-docs \\
  && curl -fsSL ${SKILL_URL} -o ~/.claude/skills/html-docs/SKILL.md`}
            />
          </div>

          <div className="mt-6 space-y-5">
            {RECIPES.map((r) => (
              <div
                key={r.id}
                id={r.id}
                className="scroll-mt-24 rounded-xl border bg-card p-5 shadow-sm"
                style={{ borderColor: 'var(--border)' }}
              >
                <h3 className="font-serif text-xl font-semibold">{r.title}</h3>
                <p className="mt-1.5 text-[15px] leading-relaxed text-muted-foreground">
                  {r.body}
                </p>
                <div
                  className="mt-3 rounded-r-lg border p-3"
                  style={{
                    borderColor: 'var(--border)',
                    borderLeftWidth: 3,
                    borderLeftColor: 'var(--callout-blue)',
                  }}
                >
                  <div className="mb-1.5 flex items-center justify-between gap-3">
                    <span
                      className="text-[10px] font-bold uppercase tracking-wider"
                      style={{ color: 'var(--callout-blue)' }}
                    >
                      Prompt for Claude Code
                    </span>
                    <CopyButton
                      text={r.prompt}
                      label="Copy prompt"
                      className="text-muted-foreground hover:text-accent-deep"
                    />
                  </div>
                  <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-muted-foreground">
                    {r.prompt}
                  </pre>
                </div>
              </div>
            ))}
          </div>

          <div
            className="mt-6 rounded-r-lg border bg-card p-4 text-sm text-muted-foreground"
            style={{
              borderColor: 'var(--border)',
              borderLeftWidth: 3,
              borderLeftColor: 'var(--accent)',
            }}
          >
            <strong className="text-foreground">Why it works:</strong> region{' '}
            <code className="font-mono">PATCH</code>es keep comment anchors
            stable across a long editing session, every write is snapshotted so
            nothing is lost, and the comment thread gives the agent a structured
            channel to receive your feedback. The agent edits; you review in
            place; it revises from your comments. That is the loop.
          </div>

          {/* MCP Server */}
          <SectionHead
            id="mcp-server"
            eyebrow="Recipes"
            title="MCP Server"
            sub="Use HTML Docs as a native tool in any MCP-compatible client."
          />
          <div className="mt-4 space-y-4 text-[15px] leading-relaxed text-muted-foreground">
            <p>
              The <code className="font-mono">@html-docs/cli</code> package
              includes a built-in{' '}
              <a
                href="https://modelcontextprotocol.io"
                className="font-medium text-accent hover:text-accent-deep"
                target="_blank"
                rel="noopener noreferrer"
              >
                Model Context Protocol
              </a>{' '}
              server. MCP gives your agent native tools for publishing,
              reading, editing, and commenting — no curl commands, no skill
              file required.
            </p>
          </div>

          <Code
            title="Add to your MCP config (~/.claude/mcp.json, .cursor/mcp.json, etc.)"
            code={`{
  "mcpServers": {
    "html-docs": {
      "command": "npx",
      "args": ["@html-docs/cli", "--mcp"]
    }
  }
}`}
          />

          <div className="mt-6 space-y-3">
            <h3 className="font-serif text-lg font-semibold">Available tools</h3>
            <div className="overflow-x-auto rounded-xl border" style={{ borderColor: 'var(--border)' }}>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/50" style={{ borderColor: 'var(--border)' }}>
                    <th className="px-4 py-2.5 text-left font-semibold">Tool</th>
                    <th className="px-4 py-2.5 text-left font-semibold">Description</th>
                    <th className="px-4 py-2.5 text-left font-semibold">Required params</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--border)' }}>
                  <tr>
                    <td className="px-4 py-2.5 font-mono text-xs text-accent">publish</td>
                    <td className="px-4 py-2.5 text-muted-foreground">Publish HTML content to a live URL</td>
                    <td className="px-4 py-2.5 font-mono text-xs">html</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 font-mono text-xs text-accent">publish_file</td>
                    <td className="px-4 py-2.5 text-muted-foreground">Publish a local HTML file</td>
                    <td className="px-4 py-2.5 font-mono text-xs">path</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 font-mono text-xs text-accent">update</td>
                    <td className="px-4 py-2.5 text-muted-foreground">Update an existing document</td>
                    <td className="px-4 py-2.5 font-mono text-xs">id, html</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 font-mono text-xs text-accent">read</td>
                    <td className="px-4 py-2.5 text-muted-foreground">Read document content and regions</td>
                    <td className="px-4 py-2.5 font-mono text-xs">id</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 font-mono text-xs text-accent">comment</td>
                    <td className="px-4 py-2.5 text-muted-foreground">Add a comment anchored to text</td>
                    <td className="px-4 py-2.5 font-mono text-xs">id, content, region_key, selected_text</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 font-mono text-xs text-accent">list_comments</td>
                    <td className="px-4 py-2.5 text-muted-foreground">List all comments on a document</td>
                    <td className="px-4 py-2.5 font-mono text-xs">id</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="text-sm text-muted-foreground">
              All tools also accept optional{' '}
              <code className="font-mono text-xs">api_key</code>,{' '}
              <code className="font-mono text-xs">token</code>,{' '}
              <code className="font-mono text-xs">slug</code>, and{' '}
              <code className="font-mono text-xs">title</code> params where
              applicable. Auth falls back to the{' '}
              <code className="font-mono text-xs">HTMLDOCS_API_KEY</code> env
              var or <code className="font-mono text-xs">~/.htmldocs/credentials</code>{' '}
              (saved via <code className="font-mono text-xs">npx @html-docs/cli auth</code>).
            </p>
          </div>

          <div
            className="mt-6 rounded-r-lg border bg-card p-4 text-sm text-muted-foreground"
            style={{
              borderColor: 'var(--border)',
              borderLeftWidth: 3,
              borderLeftColor: 'var(--accent)',
            }}
          >
            <strong className="text-foreground">Three ways to integrate:</strong>{' '}
            <strong>MCP</strong> for native tool support in Claude Code, Cursor,
            Windsurf, and Cline. <strong>Skill file</strong> for agents that
            read instructions and use curl. <strong>Direct API</strong> for
            anything that can make HTTP requests. Same API underneath — pick
            whatever fits your agent.
          </div>

          {/* closing CTA */}
          <div
            className="mt-10 rounded-2xl border bg-card p-8 text-center shadow-sm"
            style={{ borderColor: 'var(--border)' }}
          >
            <h2 className="font-serif text-2xl font-semibold">
              One curl away from a collaborative doc.
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
              Start with the quickstart, or hand the skill to your agent and let
              it make the first one.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <a
                href="#quickstart"
                className="inline-flex items-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-accent-foreground transition-colors hover:bg-accent-deep"
              >
                Quickstart <ArrowRight className="size-4" />
              </a>
              <Link
                href="/agents"
                className="inline-flex items-center gap-2 rounded-lg border bg-background px-5 py-2.5 text-sm font-semibold transition-colors hover:bg-muted"
                style={{ borderColor: 'var(--border)' }}
              >
                Get the agent skill
              </Link>
            </div>
          </div>
        </article>
      </div>

      <footer className="border-t" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto max-w-[1180px] px-6 py-8 text-center sm:px-8">
          <p className="text-sm text-muted-foreground">
            HTML Docs — the shared canvas for you and your agents.
          </p>
          <div className="mt-2 flex justify-center gap-4 text-sm">
            <Link href="/learn" className="text-accent hover:text-accent-deep">
              For humans
            </Link>
            <Link href="/agents" className="text-accent hover:text-accent-deep">
              For agents
            </Link>
            <Link href="/artifacts" className="text-accent hover:text-accent-deep">
              Artifacts
            </Link>
            <a href="/api/v1" className="text-accent hover:text-accent-deep">
              JSON contract
            </a>
            <Link href="/" className="text-accent hover:text-accent-deep">
              Home
            </Link>
          </div>
        </div>
      </footer>
    </main>
  )
}
