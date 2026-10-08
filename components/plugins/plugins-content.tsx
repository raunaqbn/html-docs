'use client'

import { useState, type ReactNode } from 'react'
import Link from 'next/link'
import { ArrowRight, ArrowUpRight, Check, Copy, MessageCircle, MessagesSquare } from 'lucide-react'
import { AppNav } from '@/components/app-nav'
import { SiteFooter } from '@/components/site-footer'
import { MUSE_URL, MUSE_SETUP_PROMPT, MUSE_CONNECTOR_BRIEF_URL } from '@/lib/muse-connector'

const MCP_URL = 'https://www.html-docs.com/mcp'
const PUBLIC_MCP_URL = 'https://www.html-docs.com/mcp/public'
const CLAUDE_INSTALL_URL =
  'https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=HTML%20Docs&connectorUrl=https%3A%2F%2Fwww.html-docs.com%2Fmcp'
const CLI_INSTALL = 'npx @html-docs/cli install'
const INSTINCT_WHATSAPP_NUMBER = '16508702892'
const INSTINCT_MESSAGES_URL = 'sms:+16506139878'
const INSTINCT_MESSAGE = `Use HTML Docs whenever you make a substantial report, brief, plan, dashboard, or explainer.

Connect to the public HTML Docs MCP at ${PUBLIC_MCP_URL}. It does not require OAuth. Use create_document, then send me the returned URL. A successful create_document call already created the artifact; do not wait for a separate publication step.

This public MCP creates an anonymous, unlisted collaborative link. Anyone with the link can view and edit it. It is not private and it is not a published public site. Never put sensitive or confidential information in it.

If I need private account-owned storage, search, comments, or versions, ask me to connect the authenticated MCP at ${MCP_URL} instead.`

const focus =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal focus-visible:ring-offset-2'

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

function CopyButton({ value, label = 'Copy' }: { value: string; label?: string }) {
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
      className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-md border border-foreground/15 px-3.5 text-sm font-medium transition-colors hover:bg-muted ${focus}`}
      aria-live="polite"
    >
      {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
      {copied ? 'Copied' : label}
    </button>
  )
}

function Step({ number, children }: { number: number; children: ReactNode }) {
  return (
    <li className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-3 text-sm leading-6 text-muted-foreground">
      <span className="flex size-7 items-center justify-center rounded-full border border-foreground/15 text-xs font-semibold text-foreground">
        {number}
      </span>
      <span className="pt-0.5">{children}</span>
    </li>
  )
}

export function PluginsContent({ compatibilityMatrix }: { compatibilityMatrix: ReactNode }) {
  const whatsAppUrl = `https://wa.me/${INSTINCT_WHATSAPP_NUMBER}?text=${encodeURIComponent(INSTINCT_MESSAGE)}`

  const openMessages = async () => {
    await copyText(INSTINCT_MESSAGE)
    window.location.href = INSTINCT_MESSAGES_URL
  }

  return (
    <main className="min-h-dvh bg-background text-foreground">
      <AppNav active="plugins" />

      <div className="mx-auto w-full max-w-5xl px-5 pb-16 pt-14 sm:px-8 sm:pt-20">
        <header className="max-w-2xl">
          <p className="text-sm font-medium text-muted-foreground">Agent setup</p>
          <h1 className="mt-3 text-balance font-sans text-[clamp(2.25rem,5vw,3.5rem)] font-semibold leading-[1.04] tracking-[-0.035em]">
            Give your agent an artifact drive.
          </h1>
          <p className="mt-5 max-w-xl text-pretty text-base leading-7 text-muted-foreground sm:text-lg">
            Connect once. Your agent can create and update HTML Docs, while every new document stays private by default.
          </p>
        </header>

        <section aria-label="MCP endpoint" className="mt-10 flex flex-col gap-3 border-y border-foreground/10 py-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold">Authenticated MCP endpoint</p>
            <code className="mt-1 block break-all text-sm text-muted-foreground">{MCP_URL}</code>
          </div>
          <CopyButton value={MCP_URL} label="Copy endpoint" />
        </section>

        <div className="divide-y divide-foreground/10">
          <section id="claude" className="grid scroll-mt-6 gap-6 py-10 md:grid-cols-[11rem_minmax(0,1fr)]">
            <div>
              <p className="text-sm font-semibold">Claude</p>
              <p className="mt-1 text-xs text-muted-foreground">Direct connector</p>
            </div>
            <div className="max-w-2xl">
              <h2 className="font-sans text-xl font-semibold tracking-[-0.02em]">Install in one click</h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Claude opens its connector setup with HTML Docs and the MCP endpoint already filled in. Sign in to HTML Docs when OAuth opens.
              </p>
              <a
                href={CLAUDE_INSTALL_URL}
                target="_blank"
                rel="noreferrer"
                className={`mt-5 inline-flex min-h-10 items-center gap-2 rounded-md bg-foreground px-4 text-sm font-semibold text-background transition-colors hover:bg-foreground/85 ${focus}`}
              >
                Add to Claude
                <ArrowUpRight className="size-4" aria-hidden="true" />
              </a>
            </div>
          </section>

          <section id="chatgpt" className="grid scroll-mt-6 gap-6 py-10 md:grid-cols-[11rem_minmax(0,1fr)]">
            <div>
              <p className="text-sm font-semibold">ChatGPT</p>
              <p className="mt-1 text-xs text-muted-foreground">Custom MCP app</p>
            </div>
            <div className="max-w-2xl">
              <h2 className="font-sans text-xl font-semibold tracking-[-0.02em]">Add the MCP endpoint</h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Full MCP access, including HTML Docs write actions, is currently documented for ChatGPT Business and Enterprise/Edu on the web. Pro accounts can use custom apps for read and fetch in developer mode.
                {' '}
                <a
                  href="https://help.openai.com/en/articles/12584461-developer-mode-and-full-mcp-connectors-in-chatgpt"
                  target="_blank"
                  rel="noreferrer"
                  className={`text-foreground underline underline-offset-4 ${focus}`}
                >
                  Check OpenAI&apos;s current plan requirements.
                </a>
              </p>
              <ol className="mt-4 space-y-3">
                <Step number={1}>Open ChatGPT settings and enable developer mode for apps.</Step>
                <Step number={2}>Create a custom app and use <code className="text-foreground">{MCP_URL}</code> as its MCP server.</Step>
                <Step number={3}>Complete the HTML Docs OAuth screen, then ask ChatGPT to create a private HTML Docs artifact.</Step>
              </ol>
              <div className="mt-5 flex flex-wrap gap-2">
                <CopyButton value={MCP_URL} label="Copy endpoint" />
                <a
                  href="https://chatgpt.com/"
                  target="_blank"
                  rel="noreferrer"
                  className={`inline-flex min-h-10 items-center gap-2 rounded-md bg-foreground px-4 text-sm font-semibold text-background transition-colors hover:bg-foreground/85 ${focus}`}
                >
                  Open ChatGPT
                  <ArrowUpRight className="size-4" aria-hidden="true" />
                </a>
              </div>
            </div>
          </section>

          <section id="muse" className="grid scroll-mt-6 gap-6 py-10 md:grid-cols-[11rem_minmax(0,1fr)]">
            <div>
              <p className="text-sm font-semibold">Muse</p>
              <p className="mt-1 text-xs text-muted-foreground">Meta · Custom connector</p>
            </div>
            <div className="max-w-2xl">
              <h2 className="font-sans text-xl font-semibold tracking-[-0.02em]">Give Muse a place to save its work</h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Search your docs, turn an answer into a private page, and make edits together. Give Muse the setup message below to build your HTML Docs connection.
              </p>
              <ol className="mt-4 space-y-3">
                <Step number={1}><Link href="/settings/api-keys" className={`rounded-sm text-foreground underline underline-offset-4 ${focus}`}>Create an API key</Link> named Muse in HTML Docs.</Step>
                <Step number={2}>Copy the setup message and paste it into Muse. Add the key when Muse opens its secure credential setup.</Step>
                <Step number={3}>Muse checks your connection, creates a private welcome document, and sends you the link.</Step>
              </ol>
              <div className="mt-5 flex flex-wrap gap-2">
                <CopyButton value={MUSE_SETUP_PROMPT} label="Copy Muse setup" />
                <a href={MUSE_URL} target="_blank" rel="noreferrer" className={`inline-flex min-h-10 items-center gap-2 rounded-md bg-foreground px-4 text-sm font-semibold text-background transition-colors hover:bg-foreground/85 ${focus}`}>
                  Open Muse <ArrowUpRight className="size-4" aria-hidden="true" />
                </a>
              </div>
              <p className="mt-4 text-sm leading-6 text-muted-foreground">Keep your key out of chat. It gives Muse your account’s document access; revoke the Muse key in settings to disconnect.</p>
              <Link href="/muse" className={`mt-4 inline-flex items-center gap-2 rounded-sm text-sm font-medium underline underline-offset-4 ${focus}`}>Explore Muse collaboration examples <ArrowRight className="size-4" aria-hidden="true" /></Link>
              <details className="mt-5 border-t border-foreground/10 pt-4">
                <summary className={`cursor-pointer rounded-sm text-sm font-medium ${focus}`}>Setup message and troubleshooting</summary>
                <pre className="mt-4 whitespace-pre-wrap break-words rounded-md bg-muted/40 p-4 font-sans text-sm leading-6">{MUSE_SETUP_PROMPT}</pre>
                <p className="mt-4 text-sm leading-6 text-muted-foreground">If authorization fails, check that the Muse key is still active and reconnect through secure credential setup. An empty document list is normal for a new account.</p>
                <a href={MUSE_CONNECTOR_BRIEF_URL} target="_blank" rel="noreferrer" className={`mt-3 inline-flex items-center gap-1.5 rounded-sm text-sm underline underline-offset-4 ${focus}`}>Read the connector brief <ArrowUpRight className="size-3.5" aria-hidden="true" /></a>
                <p className="mt-3 text-xs leading-5 text-muted-foreground">Uses Muse’s custom API connector workflow. Availability and credential setup depend on your Muse account.</p>
              </details>
            </div>
          </section>

          <section id="instinct" className="grid scroll-mt-6 gap-6 py-10 md:grid-cols-[11rem_minmax(0,1fr)]">
            <div>
              <p className="text-sm font-semibold">Instinct</p>
              <p className="mt-1 text-xs text-muted-foreground">Send it a message</p>
            </div>
            <div className="max-w-2xl">
              <h2 className="font-sans text-xl font-semibold tracking-[-0.02em]">Tell Instinct to use HTML Docs</h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Instinct can use the public compatibility MCP without an OAuth flow. The complete instruction is ready to send.
              </p>
              <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
                <code className="min-w-0 flex-1 overflow-x-auto rounded-md border border-foreground/10 bg-muted/40 px-3 py-2.5 text-sm">{PUBLIC_MCP_URL}</code>
                <CopyButton value={PUBLIC_MCP_URL} label="Copy public endpoint" />
              </div>
              <blockquote className="mt-5 whitespace-pre-line border-l-2 border-citron-mark pl-4 text-sm leading-6 text-foreground">
                {INSTINCT_MESSAGE}
              </blockquote>
              <div className="mt-5 flex flex-wrap gap-2">
                <a
                  href={whatsAppUrl}
                  target="_blank"
                  rel="noreferrer"
                  className={`inline-flex min-h-10 items-center gap-2 rounded-md bg-foreground px-4 text-sm font-semibold text-background transition-colors hover:bg-foreground/85 ${focus}`}
                >
                  <MessageCircle className="size-4" aria-hidden="true" />
                  Message Instinct on WhatsApp
                </a>
                <button
                  type="button"
                  onClick={openMessages}
                  className={`inline-flex min-h-10 items-center gap-2 rounded-md border border-foreground/15 px-4 text-sm font-medium transition-colors hover:bg-muted ${focus}`}
                >
                  <MessagesSquare className="size-4" aria-hidden="true" />
                  Copy &amp; open Messages
                </button>
                <CopyButton value={INSTINCT_MESSAGE} label="Copy message" />
              </div>
              <a
                href="https://app.instinct.co/login"
                target="_blank"
                rel="noreferrer"
                className={`mt-4 inline-flex items-center gap-1.5 rounded-sm text-sm text-muted-foreground underline decoration-foreground/20 underline-offset-4 hover:text-foreground ${focus}`}
              >
                Open Instinct
                <ArrowUpRight className="size-3.5" aria-hidden="true" />
              </a>
            </div>
          </section>

          <section id="other-agents" className="grid scroll-mt-6 gap-6 py-10 md:grid-cols-[11rem_minmax(0,1fr)]">
            <div>
              <p className="text-sm font-semibold">Other agents</p>
              <p className="mt-1 text-xs text-muted-foreground">Codex, Cursor, more</p>
            </div>
            <div className="max-w-2xl">
              <h2 className="font-sans text-xl font-semibold tracking-[-0.02em]">Use the installer</h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                The installer detects supported coding agents and adds the HTML Docs connection.
              </p>
              <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-center">
                <code className="min-w-0 flex-1 overflow-x-auto rounded-md border border-foreground/10 bg-muted/40 px-3 py-2.5 text-sm">{CLI_INSTALL}</code>
                <CopyButton value={CLI_INSTALL} label="Copy command" />
              </div>
              <Link
                href="/developers#mcp-server"
                className={`mt-4 inline-flex items-center gap-1.5 rounded-sm text-sm text-muted-foreground underline decoration-foreground/20 underline-offset-4 hover:text-foreground ${focus}`}
              >
                Manual setup and API details
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            </div>
          </section>
        </div>

        {compatibilityMatrix}

        <aside className="border-y border-foreground/10 py-6" aria-label="Privacy note">
          <p className="text-sm font-semibold">Private by default means private.</p>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
            Agent-created documents require an authenticated HTML Docs connection and are visible only inside your account until you explicitly change sharing. Creating a document is not the same as publishing it to the web.
          </p>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
            The public compatibility MCP is the explicit exception: it creates anonymous, unlisted links for clients that cannot complete OAuth. Anyone with one of those links can view and edit it.
          </p>
        </aside>
      </div>

      <SiteFooter />
    </main>
  )
}
