'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  FilePlus2,
  FileSearch,
  MessageSquareText,
  PlugZap,
  RefreshCcw,
  ShieldCheck,
  Terminal,
} from 'lucide-react'
import { AppNav } from '@/components/app-nav'
import { SiteFooter } from '@/components/site-footer'

const MCP_URL = 'https://www.html-docs.com/mcp'
const CLAUDE_INSTALL_URL =
  'https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=HTML%20Docs&connectorUrl=https%3A%2F%2Fwww.html-docs.com%2Fmcp'
const CLAUDE_CODE_COMMAND =
  'claude mcp add html-docs --transport http https://www.html-docs.com/mcp'
const CLAUDE_PLUGIN_COMMAND =
  'claude plugin marketplace add raunaqbn/html-docs-claude-plugin && claude plugin install html-docs@html-docs'
const CLAUDE_PLUGIN_REPO_URL =
  'https://github.com/raunaqbn/html-docs-claude-plugin'
const AGENT_INSTALL_COMMAND = 'npx @html-docs/cli install'
const SKILL_INSTALL_COMMAND =
  'npx skills add raunaqbn/html-docs-skill --skill html-docs -g'
const COMPATIBILITY_DATA_URL =
  '/research/html-docs-agent-compatibility-matrix-2026.json'
const COMPATIBILITY_BIBTEX_URL =
  '/research/html-docs-agent-compatibility-matrix-2026.bib'
const COMPATIBILITY_MARKDOWN_CITATION =
  '[HTML Docs Agent Compatibility Matrix 2026](https://www.html-docs.com/plugins#compatibility-matrix) — Raunaq Naidu, HTML Docs, version 1.4, August 29, 2026.'
const COMPATIBILITY_HTML_CITATION =
  '<a href="https://www.html-docs.com/plugins#compatibility-matrix">HTML Docs Agent Compatibility Matrix 2026</a> — Raunaq Naidu, HTML Docs, version 1.4, August 29, 2026.'
const COMPATIBILITY_DATASET_JSON_LD = {
  '@context': 'https://schema.org',
  '@type': 'Dataset',
  '@id': 'https://www.html-docs.com/plugins#compatibility-matrix',
  name: 'HTML Docs Agent Compatibility Matrix 2026',
  description:
    'Verified installation and compatibility paths for connecting HTML Docs to major AI clients through hosted MCP, plugins, and local installers.',
  url: 'https://www.html-docs.com/plugins#compatibility-matrix',
  creator: {
    '@type': 'Person',
    name: 'Raunaq Naidu',
  },
  publisher: {
    '@type': 'Organization',
    name: 'HTML Docs',
    url: 'https://www.html-docs.com/',
  },
  datePublished: '2026-08-24',
  dateModified: '2026-08-29',
  version: '1.4',
  isAccessibleForFree: true,
  keywords: [
    'MCP compatibility',
    'AI agent publishing',
    'Claude MCP',
    'ChatGPT MCP',
    'Codex MCP',
    'Cursor MCP',
  ],
  distribution: [
    {
      '@type': 'DataDownload',
      encodingFormat: 'application/json',
      contentUrl:
        'https://www.html-docs.com/research/html-docs-agent-compatibility-matrix-2026.json',
    },
    {
      '@type': 'DataDownload',
      encodingFormat: 'text/csv',
      contentUrl:
        'https://www.html-docs.com/research/html-docs-agent-compatibility-matrix-2026.csv',
    },
    {
      '@type': 'DataDownload',
      encodingFormat: 'application/x-bibtex',
      contentUrl:
        'https://www.html-docs.com/research/html-docs-agent-compatibility-matrix-2026.bib',
    },
  ],
}

const COMPATIBILITY_ROWS = [
  {
    client: 'Claude',
    path: 'Hosted custom connector',
    connection: MCP_URL,
    auth: 'Browser OAuth',
    status: 'Direct setup',
    note: 'The connector dialog opens with the name and endpoint prefilled.',
  },
  {
    client: 'Claude Code',
    path: 'Claude plugin or hosted MCP',
    connection: CLAUDE_PLUGIN_COMMAND,
    auth: 'Browser OAuth',
    status: 'Direct setup',
    note: 'Subscription sessions can inherit the Claude connector; other sessions can install the public plugin.',
  },
  {
    client: 'ChatGPT',
    path: 'Custom MCP app',
    connection: MCP_URL,
    auth: 'Browser OAuth',
    status: 'Plan-dependent',
    note: 'Developer mode and workspace policy determine whether a custom app can be created and published.',
  },
  {
    client: 'Codex',
    path: 'HTML Docs installer',
    connection: AGENT_INSTALL_COMMAND,
    auth: 'HTML Docs account',
    status: 'Installer-supported',
    note: 'The installer detects Codex and adds the HTML Docs MCP configuration.',
  },
  {
    client: 'Cursor',
    path: 'HTML Docs installer',
    connection: AGENT_INSTALL_COMMAND,
    auth: 'HTML Docs account',
    status: 'Installer-supported',
    note: 'The installer detects Cursor and adds the HTML Docs MCP configuration.',
  },
  {
    client: 'Gemini CLI',
    path: 'Manual settings.json entry',
    connection: `"httpUrl": "${MCP_URL}"`,
    auth: 'Browser OAuth',
    status: 'Protocol-compatible',
    note: 'Gemini CLI documents Streamable HTTP and automatic OAuth discovery; confirm with /mcp auth after adding the endpoint.',
  },
  {
    client: 'GitHub Copilot (VS Code)',
    path: 'Remote MCP server in mcp.json',
    connection: `"url": "${MCP_URL}"`,
    auth: 'Browser OAuth',
    status: 'Protocol-compatible',
    note: 'Requires VS Code 1.99+ and an enabled MCP policy on managed plans. Copilot cloud agent is excluded because it does not support OAuth-authenticated remote MCP servers.',
  },
  {
    client: 'Devin Desktop (legacy Cascade)',
    path: 'Remote HTTP in mcp_config.json',
    connection: `"serverUrl": "${MCP_URL}"`,
    auth: 'Browser OAuth',
    status: 'Protocol-compatible',
    note: 'Official docs cover Streamable HTTP and OAuth; team policy can disable or allowlist MCP. This config applies to legacy Cascade, not the default Devin Local Agent.',
  },
  {
    client: 'Other MCP clients',
    path: 'Manual remote-server setup',
    connection: MCP_URL,
    auth: 'Client-dependent',
    status: 'Protocol-compatible',
    note: 'Requires Streamable HTTP plus MCP OAuth support for the hosted, account-scoped connection.',
  },
]

async function copyText(value: string) {
  try {
    await navigator.clipboard.writeText(value)
    return true
  } catch {
    const textarea = document.createElement('textarea')
    textarea.value = value
    textarea.setAttribute('readonly', '')
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    textarea.select()
    const copied = document.execCommand('copy')
    textarea.remove()
    return copied
  }
}

function CopyButton({
  value,
  label = 'Copy',
  tone = 'dark',
}: {
  value: string
  label?: string
  tone?: 'dark' | 'light'
}) {
  const [copied, setCopied] = useState(false)

  return (
    <button
      type="button"
      onClick={async () => {
        if (await copyText(value)) {
          setCopied(true)
          window.setTimeout(() => setCopied(false), 1_800)
        }
      }}
      className={`inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-md border px-3 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal ${
        tone === 'light'
          ? 'border-border bg-background text-foreground hover:bg-muted'
          : 'border-white/15 bg-white/5 text-white hover:bg-white/10'
      }`}
      aria-live="polite"
    >
      {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      {copied ? 'Copied' : label}
    </button>
  )
}

function Command({ command, shell = true }: { command: string; shell?: boolean }) {
  return (
    <div className="flex w-full min-w-0 max-w-full items-center justify-between gap-3 overflow-hidden rounded-lg bg-[#232320] px-4 py-3 text-[#e8e8e2]">
      <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-xs sm:text-sm">
        {shell && <span className="text-[#f0dc55]">$ </span>}
        {command}
      </code>
      <CopyButton value={command} />
    </div>
  )
}

const CAPABILITIES = [
  {
    icon: FileSearch,
    title: 'Find the work you already did',
    body: 'Search personal documents and company workspaces, then read only the sources needed for the task.',
  },
  {
    icon: FilePlus2,
    title: 'Give every artifact a durable home',
    body: 'Turn a report, dashboard, plan, or explainer into a private collaborative HTML Doc instead of leaving it trapped in chat.',
  },
  {
    icon: MessageSquareText,
    title: 'Keep review attached to the artifact',
    body: 'Read and add comments, update individual blocks, and keep the same review URL across revisions.',
  },
  {
    icon: RefreshCcw,
    title: 'Revise without losing the past',
    body: 'Inspect document versions and restore an earlier state when a rewrite goes in the wrong direction.',
  },
]

export function PluginsContent() {
  return (
    <main className="min-h-screen overflow-x-clip bg-background">
      <script
        id="compatibility-matrix-dataset"
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(COMPATIBILITY_DATASET_JSON_LD),
        }}
      />
      {/*
        THESIS: HTML Docs is the handoff layer between AI output and durable company knowledge; this page refuses a generic integrations grid.
        OWN-WORLD: Warm paper, editorial ink, citron actions, ruled installation sheets, and one dark connection console.
        STORY: Choose an AI, connect one permission-scoped account, then let finished work live beyond the chat.
        FIRST VIEWPORT: Direct install actions sit beside a live connection receipt with the MCP endpoint and granted capabilities.
        FORM: A sequential installation desk, candidate four, staged as one clear route per client; seed b2d7de47.
      */}
      <AppNav active="plugins" />

      <section className="border-b" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto grid min-w-0 max-w-6xl gap-10 px-5 py-14 sm:px-8 md:py-20 lg:grid-cols-[1.05fr_.95fr] lg:items-center lg:py-24">
          <div className="min-w-0">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full bg-citron-wash px-3 py-1.5 text-xs font-bold uppercase tracking-[.14em] text-foreground">
              <PlugZap className="size-3.5" />
              Plugins &amp; connectors
            </div>
            <h1 className="max-w-3xl text-balance font-serif text-5xl font-semibold leading-[1.02] tracking-[-.035em] sm:text-6xl">
              Give your AI a place to put the work.
            </h1>
            <p className="mt-6 max-w-2xl text-base leading-7 text-muted-foreground sm:text-lg">
              Connect HTML Docs to Claude, ChatGPT, Codex, or any MCP client.
              Your AI can use the knowledge you already have—and create private
              artifacts with stable HTML Docs URLs your company can edit, review,
              and keep.
            </p>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">
              Private creation returns a URL immediately. Public or unlisted
              publishing stays a separate human action.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <a
                href={CLAUDE_INSTALL_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-accent px-5 py-3 text-sm font-bold text-accent-foreground transition hover:bg-accent-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal focus-visible:ring-offset-2"
              >
                Connect Claude + Claude Code <ArrowUpRight className="size-4" />
              </a>
              <a
                href="#agent-apps"
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-border bg-card px-5 py-3 text-sm font-semibold text-foreground transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal"
              >
                Install the Claude Code plugin <ArrowRight className="size-4" />
              </a>
              <a
                href="#chatgpt"
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-border bg-card px-5 py-3 text-sm font-semibold text-foreground transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal"
              >
                Set up ChatGPT <ArrowRight className="size-4" />
              </a>
            </div>
            <p className="mt-4 text-xs leading-5 text-muted-foreground">
              Claude opens with the connector name and URL prefilled. If Claude
              Code uses your Claude.ai subscription, the same connection appears
              there automatically.
            </p>
          </div>

          <div className="min-w-0 overflow-hidden rounded-xl bg-[#232320] text-[#e8e8e2] shadow-[0_18px_50px_rgba(21,21,19,.18)]">
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[.14em] text-white/55">
                <span className="size-2 rounded-full bg-[#f0dc55]" />
                Connection receipt
              </div>
              <span className="rounded-full bg-white/10 px-2.5 py-1 text-xs font-semibold text-white/70">
                Hosted MCP
              </span>
            </div>
            <div className="space-y-5 p-5 sm:p-6">
              <div>
                <p className="text-xs text-white/45">Server</p>
                <div className="mt-2 flex min-w-0 items-center justify-between gap-3 rounded-lg border border-white/10 bg-black/20 px-3 py-2.5">
                  <code className="min-w-0 flex-1 truncate font-mono text-xs text-white sm:text-sm">{MCP_URL}</code>
                  <CopyButton value={MCP_URL} label="Copy URL" />
                </div>
              </div>
              <div className="grid gap-px overflow-hidden rounded-lg border border-white/10 bg-white/10 sm:grid-cols-2">
                {[
                  ['Identity', 'Your HTML Docs account'],
                  ['Transport', 'Streamable HTTP'],
                  ['Access', 'Permission-scoped'],
                  ['Documents', 'Private by default'],
                ].map(([label, value]) => (
                  <div key={label} className="bg-[#232320] p-3.5">
                    <p className="text-xs uppercase tracking-[.12em] text-white/35">{label}</p>
                    <p className="mt-1 text-sm font-medium text-white/85">{value}</p>
                  </div>
                ))}
              </div>
              <div className="flex items-start gap-3 border-t border-white/10 pt-5">
                <ShieldCheck className="mt-0.5 size-5 shrink-0 text-[#f0dc55]" />
                <p className="text-sm leading-6 text-white/60">
                  Each person authorizes their own account. The connector inherits
                  that person&apos;s document and workspace permissions.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="border-b" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto max-w-6xl px-5 py-14 sm:px-8 md:py-20">
          <div className="grid min-w-0 gap-10 lg:grid-cols-[.72fr_1.28fr]">
            <div className="min-w-0 lg:sticky lg:top-28 lg:self-start">
              <p className="eyebrow">Choose where you work</p>
              <h2 className="mt-3 max-w-md text-balance font-serif text-4xl font-semibold tracking-tight">
                One server. A short path for every client.
              </h2>
              <p className="mt-4 max-w-md leading-7 text-muted-foreground">
                The hosted MCP server is the product. These setup paths simply
                tell your preferred AI where to find it.
              </p>
            </div>

            <div className="min-w-0 divide-y divide-border border-y border-border">
              <article className="grid min-w-0 gap-5 py-8 sm:grid-cols-[9rem_1fr]">
                <div className="min-w-0">
                  <p className="font-serif text-2xl font-semibold">Claude + Claude Code</p>
                  <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[var(--callout-green-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--callout-green)]">
                    <CheckCircle2 className="size-3.5" /> One-click setup
                  </span>
                </div>
                <div className="min-w-0">
                  <p className="max-w-2xl leading-7 text-muted-foreground">
                    Open Claude&apos;s official custom-connector dialog with HTML Docs
                    and the MCP URL already filled in. Review it, choose Add, then
                    complete HTML Docs OAuth. Claude Code picks it up automatically
                    when it is signed in with the same Claude.ai subscription.
                  </p>
                  <a
                    href={CLAUDE_INSTALL_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-5 inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-bold text-accent-foreground hover:bg-accent-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal"
                  >
                    Connect Claude + Claude Code <ArrowUpRight className="size-4" />
                  </a>
                  <p className="mt-3 text-xs leading-5 text-muted-foreground">
                    In Claude Code, run <code className="font-mono">/mcp</code> to
                    confirm it is available. API-key, Bedrock, and Vertex sessions
                    do not inherit Claude.ai connectors; install the public plugin below.
                  </p>
                </div>
              </article>

              <article id="chatgpt" className="scroll-mt-24 grid min-w-0 gap-5 py-8 sm:grid-cols-[9rem_1fr]">
                <div className="min-w-0">
                  <p className="font-serif text-2xl font-semibold">ChatGPT + Codex</p>
                  <span className="mt-2 inline-flex rounded-full bg-citron-wash px-2.5 py-1 text-xs font-semibold text-foreground">
                    Directory approval pending
                  </span>
                </div>
                <div className="min-w-0">
                  <p className="max-w-2xl leading-7 text-muted-foreground">
                    ChatGPT and Codex share one public Plugins Directory. After
                    approval, one HTML Docs plugin install will cover both products.
                    Until then, add the MCP to ChatGPT here and use the agent setup
                    command below for Codex.
                  </p>
                  <ol className="mt-5 space-y-3 text-sm leading-6">
                    <li className="flex gap-3">
                      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-bold">1</span>
                      <span>In ChatGPT, open <strong>Settings → Apps → Advanced settings</strong> and enable Developer mode.</span>
                    </li>
                    <li className="flex gap-3">
                      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-bold">2</span>
                      <span>Select <strong>Create</strong>, name the app <strong>HTML Docs</strong>, and paste the MCP URL below.</span>
                    </li>
                    <li className="flex gap-3">
                      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-bold">3</span>
                      <span>Scan the tools, choose <strong>Create</strong>, then sign in to HTML Docs when prompted.</span>
                    </li>
                  </ol>
                  <div className="mt-5">
                    <Command command={MCP_URL} shell={false} />
                  </div>
                  <a
                    href="https://chatgpt.com/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-accent hover:text-accent-deep hover:underline"
                  >
                    Open ChatGPT <ArrowUpRight className="size-4" />
                  </a>
                </div>
              </article>

              <article id="agent-apps" className="scroll-mt-24 grid min-w-0 gap-5 py-8 sm:grid-cols-[9rem_1fr]">
                <div className="min-w-0">
                  <p className="font-serif text-2xl font-semibold">Codex + Claude Code</p>
                  <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs font-semibold text-foreground">
                    <Terminal className="size-3.5" /> Public plugin live
                  </span>
                </div>
                <div className="min-w-0 space-y-5">
                  <div>
                    <p className="max-w-2xl leading-7 text-muted-foreground">
                      Install the public HTML Docs plugin for Claude Code. It includes
                      the hosted MCP connection plus the instruction layer that makes
                      HTML Docs the default home for substantial, lasting artifacts.
                    </p>
                    <div className="mt-4">
                      <Command command={CLAUDE_PLUGIN_COMMAND} />
                    </div>
                    <a
                      href={CLAUDE_PLUGIN_REPO_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-3 inline-flex items-center gap-2 text-xs font-semibold text-accent hover:text-accent-deep hover:underline"
                    >
                      Inspect the public plugin source <ArrowUpRight className="size-3.5" />
                    </a>
                  </div>
                  <div>
                    <p className="max-w-2xl leading-7 text-muted-foreground">
                      For Codex and other supported local agents, run the HTML Docs
                      installer once. It adds the hosted MCP connection; authenticate
                      with your existing HTML Docs account when prompted.
                    </p>
                    <div className="mt-4">
                      <Command command={AGENT_INSTALL_COMMAND} />
                    </div>
                  </div>
                  <div className="grid gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-2">
                    <div className="min-w-0 bg-card p-4">
                      <p className="text-sm font-semibold">MCP-only fallback</p>
                      <p className="mt-1 text-xs leading-5 text-muted-foreground">
                        Add only the hosted MCP server when you do not want the
                        artifact-defaulting skill included with the plugin.
                      </p>
                      <div className="mt-3">
                        <Command command={CLAUDE_CODE_COMMAND} />
                      </div>
                    </div>
                    <div className="min-w-0 bg-card p-4">
                      <p className="text-sm font-semibold">Anthropic directory</p>
                      <p className="mt-1 text-xs leading-5 text-muted-foreground">
                        The same public package is being submitted to Anthropic&apos;s
                        official marketplace. Until approval, the command above
                        installs it from the HTML Docs marketplace.
                      </p>
                    </div>
                  </div>
                  <div className="border-t border-border pt-5">
                    <p className="text-sm font-semibold">Optional: richer artifact authoring</p>
                    <p className="mt-1 max-w-2xl text-xs leading-5 text-muted-foreground">
                      You do not need the skill to search, read, create, update, or
                      comment on HTML Docs. Install it when you want the full
                      source-grounded document, video, and course workflow.
                    </p>
                    <div className="mt-3">
                      <Command command={SKILL_INSTALL_COMMAND} />
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">
                      Start a new Codex task or Claude Code session after installation.
                    </p>
                  </div>
                </div>
              </article>

              <article className="grid min-w-0 gap-5 py-8 sm:grid-cols-[9rem_1fr]">
                <div className="min-w-0">
                  <p className="font-serif text-2xl font-semibold">Other MCP clients</p>
                </div>
                <div className="min-w-0">
                  <p className="max-w-2xl leading-7 text-muted-foreground">
                    Add the hosted endpoint as a Streamable HTTP server. Clients
                    that support MCP OAuth will open HTML Docs sign-in automatically.
                  </p>
                  <div className="mt-5">
                    <Command command={MCP_URL} shell={false} />
                  </div>
                  <Link
                    href="/developers#mcp-server"
                    className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-accent hover:text-accent-deep hover:underline"
                  >
                    Read the MCP reference <ArrowRight className="size-4" />
                  </Link>
                </div>
              </article>
            </div>
          </div>
        </div>
      </section>

      <section id="compatibility-matrix" className="scroll-mt-24 border-b bg-card" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto max-w-6xl px-5 py-14 sm:px-8 md:py-20">
          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div className="max-w-3xl">
              <p className="eyebrow">Compatibility matrix · 2026</p>
              <h2 className="mt-3 text-balance font-serif text-4xl font-semibold tracking-tight">
                The shortest verified route for each AI client.
              </h2>
              <p className="mt-4 max-w-2xl leading-7 text-muted-foreground">
                A practical reference for teams comparing hosted MCP, plugins,
                and local installers. Product paths were checked on August 29,
                2026; plan availability and client policy can still change.
              </p>
              <p className="mt-3 text-sm font-medium text-foreground">
                Maintained by Raunaq Naidu · Version 1.4 · Updated August 29, 2026
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <a
                href={COMPATIBILITY_DATA_URL}
                className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-4 py-2.5 text-sm font-semibold hover:bg-muted"
              >
                Download JSON <ArrowUpRight className="size-4" />
              </a>
              <a
                href="/research/html-docs-agent-compatibility-matrix-2026.csv"
                className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-4 py-2.5 text-sm font-semibold hover:bg-muted"
              >
                Download CSV <ArrowUpRight className="size-4" />
              </a>
              <a
                href={COMPATIBILITY_BIBTEX_URL}
                className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-4 py-2.5 text-sm font-semibold hover:bg-muted"
              >
                BibTeX <ArrowUpRight className="size-4" />
              </a>
            </div>
          </div>

          <div className="mt-10 overflow-x-auto rounded-xl border border-border bg-background">
            <table className="w-full min-w-[900px] border-collapse text-left text-sm">
              <caption className="sr-only">
                HTML Docs compatibility and installation paths by AI client
              </caption>
              <thead className="border-b border-border bg-muted/70 text-xs uppercase tracking-[.1em] text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-semibold">Client</th>
                  <th className="px-4 py-3 font-semibold">Recommended path</th>
                  <th className="px-4 py-3 font-semibold">Connection</th>
                  <th className="px-4 py-3 font-semibold">Authentication</th>
                  <th className="px-4 py-3 font-semibold">Support level</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {COMPATIBILITY_ROWS.map((row) => (
                  <tr key={row.client} className="align-top">
                    <th className="px-4 py-4 font-serif text-lg font-semibold text-foreground">
                      {row.client}
                    </th>
                    <td className="px-4 py-4 font-medium text-foreground">{row.path}</td>
                    <td className="max-w-xs px-4 py-4">
                      <code className="break-all font-mono text-xs text-accent">{row.connection}</code>
                    </td>
                    <td className="px-4 py-4 text-muted-foreground">{row.auth}</td>
                    <td className="max-w-sm px-4 py-4">
                      <span className="inline-flex rounded-full bg-citron-wash px-2.5 py-1 text-xs font-semibold text-foreground">
                        {row.status}
                      </span>
                      <p className="mt-2 text-xs leading-5 text-muted-foreground">{row.note}</p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-6 grid gap-4 text-sm leading-6 text-muted-foreground md:grid-cols-[1fr_auto] md:items-start">
            <div className="space-y-3">
              <p>
                <strong className="text-foreground">Methodology.</strong> “Direct
                setup” and “installer-supported” describe an HTML Docs product
                path. “Protocol-compatible” means the client documents the required
                transport and authentication, but HTML Docs does not control that
                client&apos;s release, workspace policy, or confirmation UI.
              </p>
              <p className="text-xs">
                Cite as: Raunaq Naidu, “HTML Docs Agent Compatibility Matrix
                2026,” version 1.4, HTML Docs, August 29, 2026.
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <CopyButton
                  value={COMPATIBILITY_MARKDOWN_CITATION}
                  label="Copy Markdown citation"
                  tone="light"
                />
                <CopyButton
                  value={COMPATIBILITY_HTML_CITATION}
                  label="Copy HTML citation"
                  tone="light"
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-2 font-semibold">
              <Link href="/developers#mcp-server" className="text-accent hover:underline">
                HTML Docs MCP reference
              </Link>
              <a
                href="https://github.com/google-gemini/gemini-cli/blob/main/docs/tools/mcp-server.md"
                target="_blank"
                rel="noopener noreferrer"
                className="text-accent hover:underline"
              >
                Gemini CLI MCP docs
              </a>
              <a
                href="https://help.openai.com/en/articles/12584461-developer-mode-and-full-mcp-connectors-in-chatgpt"
                target="_blank"
                rel="noopener noreferrer"
                className="text-accent hover:underline"
              >
                ChatGPT app requirements
              </a>
              <a
                href="https://docs.github.com/en/copilot/how-tos/provide-context/use-mcp-in-your-ide/extend-copilot-chat-with-mcp?tool=vscode"
                target="_blank"
                rel="noopener noreferrer"
                className="text-accent hover:underline"
              >
                GitHub Copilot MCP docs
              </a>
              <a
                href="https://docs.devin.ai/desktop/cascade/mcp"
                target="_blank"
                rel="noopener noreferrer"
                className="text-accent hover:underline"
              >
                Devin Desktop MCP docs
              </a>
            </div>
          </div>
        </div>
      </section>

      <section className="border-b bg-card" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto max-w-6xl px-5 py-14 sm:px-8 md:py-20">
          <div className="max-w-3xl">
            <p className="eyebrow">What it changes</p>
            <h2 className="mt-3 text-balance font-serif text-4xl font-semibold tracking-tight">
              The artifact stops being an answer. It becomes shared knowledge.
            </h2>
          </div>
          <div className="mt-10 divide-y divide-border border-y border-border">
            {CAPABILITIES.map(({ icon: Icon, title, body }) => (
              <div key={title} className="grid gap-4 py-6 sm:grid-cols-[3rem_16rem_1fr] sm:items-start">
                <span className="flex size-10 items-center justify-center rounded-lg bg-citron-wash text-foreground">
                  <Icon className="size-5" />
                </span>
                <h3 className="font-serif text-xl font-semibold">{title}</h3>
                <p className="max-w-2xl text-sm leading-6 text-muted-foreground">{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section>
        <div className="mx-auto max-w-6xl px-5 py-14 sm:px-8 md:py-20">
          <div className="grid gap-8 rounded-xl bg-[#232320] p-6 text-[#e8e8e2] sm:p-8 lg:grid-cols-[1fr_auto] lg:items-center">
            <div>
              <p className="text-xs font-bold uppercase tracking-[.14em] text-[#f0dc55]">Already use HTML Docs?</p>
              <h2 className="mt-3 max-w-2xl text-balance font-serif text-3xl font-semibold">
                Connect the account you already trust with your company&apos;s work.
              </h2>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-white/60">
                OAuth keeps access tied to your identity. The AI sees only the
                personal documents and workspaces that account can access.
              </p>
            </div>
            <a
              href={CLAUDE_INSTALL_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#f0dc55] px-5 py-3 text-sm font-bold text-[#151513] transition hover:bg-[#ffe66e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              Connect Claude + Claude Code <ArrowUpRight className="size-4" />
            </a>
          </div>
        </div>
      </section>

      <SiteFooter />
    </main>
  )
}
