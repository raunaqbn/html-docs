'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useState } from 'react'
import {
  ArrowDown,
  ArrowRight,
  BookOpen,
  Check,
  Copy,
  FileCode2,
  FileText,
  Globe2,
  GraduationCap,
  Layers3,
  MessageSquareText,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Terminal,
  Video,
} from 'lucide-react'
import { AppNav } from '@/components/app-nav'
import { SiteFooter } from '@/components/site-footer'

const INSTALL_COMMAND =
  'npx skills add raunaqbn/html-docs-skill --skill html-docs -g'

const STARTING_PROMPT =
  'Use $html-docs to inspect this source, choose the clearest format, and create the complete first version for [audience]. Ground the claims, make the explanation visual, and return a local artifact or private collaborative preview.'

type Agent = 'codex' | 'claude'

const AGENTS: Record<Agent, { label: string; instruction: string }> = {
  codex: {
    label: 'Codex',
    instruction:
      'Start a new Codex task in the folder that contains your source, or give the task a URL, PDF, document, or research topic.',
  },
  claude: {
    label: 'Claude Code',
    instruction:
      'Start a fresh Claude Code session in the folder that contains your source, or give the session a URL, PDF, document, or research topic.',
  },
}

const SOURCES = [
  { icon: FileCode2, label: 'Folder or codebase' },
  { icon: Globe2, label: 'Website or URL' },
  { icon: FileText, label: 'PDF or document' },
  { icon: Search, label: 'Research topic' },
] as const

const AGENT_CAPABILITIES = [
  'Research and ground claims',
  'Restructure material for understanding',
  'Design pages, diagrams, and scenes',
  'Write narration and synchronized captions',
  'Build practice and feedback',
  'Audit the finished work',
] as const

const OUTPUTS = [
  { icon: FileText, label: 'Document' },
  { icon: Video, label: 'Video' },
  { icon: Layers3, label: 'Document + video' },
  { icon: GraduationCap, label: 'Course' },
] as const

const MODES = [
  {
    name: 'Document',
    icon: FileText,
    useWhen: 'People need detail, a reference, or a place to review together.',
    result:
      'A responsive HTML page with a deliberate visual system, diagrams, and source-linked claims.',
  },
  {
    name: 'Video',
    icon: Video,
    useWhen: 'Motion, sequence, or spoken explanation is the main value.',
    result:
      'A narrated HTML Player with explanatory scenes, synchronized captions, a transcript, and an MP4 fallback.',
  },
  {
    name: 'Document + video',
    icon: Layers3,
    useWhen: 'One focused subject needs both a mental model and a reference.',
    result:
      'A detailed page and an embedded visual explanation built from the same sources and teaching plan.',
  },
  {
    name: 'Course',
    icon: GraduationCap,
    useWhen: 'A folder or codebase contains several connected learning outcomes.',
    result:
      'A learning site with modules, lesson pages, videos, practice, feedback, transcripts, and progress.',
  },
] as const

const PRODUCTION_STEPS = [
  {
    title: 'Start with the person who needs to understand it',
    body: 'The agent identifies the audience, what they already know, where the confusion is, and what they should be able to do at the end.',
  },
  {
    title: 'Ground the explanation in real sources',
    body: 'It reads the supplied material, researches when needed, freezes the evidence, and connects substantive claims to their sources.',
  },
  {
    title: 'Reorganize the material around understanding',
    body: 'It builds a teaching sequence instead of copying the order of the source. Prerequisites, mechanisms, examples, and limits appear where they help.',
  },
  {
    title: 'Choose a visual and instructional language',
    body: 'The agent sets the typography, color, diagram grammar, narration style, and learning structure before producing the final artifact.',
  },
  {
    title: 'Build the page, video, or course as one system',
    body: 'The page keeps the detail. Video teaches the mental model. Course lessons add practice and feedback. Shared evidence keeps them consistent.',
  },
  {
    title: 'Audit the work before handing it back',
    body: 'Facts, citations, readability, accessibility, responsive layout, captions, timing, and visual quality are checked before the private handoff.',
  },
] as const

const REVIEW_CAPABILITIES = [
  'Read the current document before changing it',
  'Edit the exact block instead of replacing the whole page',
  'Read, add, and resolve review comments',
  'Create recovery versions and restore earlier work',
  'Respond to a selected scene or element in Studio',
  'Refresh only the lessons affected by a changed source',
] as const

const EXAMPLES = [
  {
    source: 'Codebase',
    title: 'Guarding a velocity estimator',
    body: 'A defensive-programming lesson turns invalid inputs into a visual contract learners can remember.',
    media: '/showcase/code-course-loop.gif',
    output: 'Narrated explainer',
  },
  {
    source: 'Launch brief',
    title: 'From terminal to review',
    body: 'The document preserves the brief and sources. The companion video teaches the workflow visually.',
    media: '/showcase/document-video-loop.gif',
    output: 'Document + video',
  },
  {
    source: 'Technical concept',
    title: 'How two samples become velocity',
    body: 'A formula becomes a before-and-after model with narration, motion, and synchronized captions.',
    media: '/showcase/math-explainer-loop.gif',
    output: 'Video',
  },
] as const

function CopyButton({ value, light = false }: { value: string; light?: boolean }) {
  const [copied, setCopied] = useState(false)

  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(value)
        setCopied(true)
        window.setTimeout(() => setCopied(false), 4_000)
      }}
      className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-md px-3 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
        light
          ? 'bg-white/10 text-white hover:bg-white/15 focus-visible:ring-offset-[#171814]'
          : 'border border-border bg-background hover:bg-muted'
      }`}
      aria-label={copied ? 'Copied to clipboard' : 'Copy to clipboard'}
    >
      {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      <span aria-live="polite">{copied ? 'Copied' : 'Copy'}</span>
    </button>
  )
}

function CapabilityMap() {
  return (
    <figure className="rounded-2xl border bg-[#f4f2e8] p-4 sm:p-6">
      <figcaption className="flex items-center justify-between gap-4 border-b pb-4 text-xs font-semibold text-muted-foreground">
        <span>Source</span>
        <span>HTML Docs production path</span>
        <span>Private result</span>
      </figcaption>

      <div className="mt-5 grid gap-4 lg:grid-cols-[1fr_auto_1.35fr_auto_1fr] lg:items-center">
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
          {SOURCES.map(({ icon: Icon, label }) => (
            <div
              key={label}
              className="flex min-h-12 items-center gap-2 rounded-lg bg-background px-3 text-xs font-semibold"
            >
              <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              {label}
            </div>
          ))}
        </div>

        <div className="flex justify-center text-muted-foreground">
          <ArrowRight className="hidden size-5 lg:block" aria-hidden="true" />
          <ArrowDown className="size-5 lg:hidden" aria-hidden="true" />
        </div>

        <div className="rounded-xl bg-[#171814] p-5 text-white">
          <p className="text-sm font-semibold">Your existing agent learns how to</p>
          <div className="mt-4 grid gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            {AGENT_CAPABILITIES.map((capability) => (
              <div key={capability} className="flex gap-2 text-xs leading-5 text-white/72">
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-[#f0dc55]" />
                {capability}
              </div>
            ))}
          </div>
        </div>

        <div className="flex justify-center text-muted-foreground">
          <ArrowRight className="hidden size-5 lg:block" aria-hidden="true" />
          <ArrowDown className="size-5 lg:hidden" aria-hidden="true" />
        </div>

        <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
          {OUTPUTS.map(({ icon: Icon, label }) => (
            <div
              key={label}
              className="flex min-h-12 items-center gap-2 rounded-lg bg-background px-3 text-xs font-semibold"
            >
              <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              {label}
            </div>
          ))}
        </div>
      </div>
    </figure>
  )
}

export function AgentsContent() {
  const [agent, setAgent] = useState<Agent>('codex')

  return (
    <main className="min-h-screen bg-background">
      <AppNav />

      <section className="border-b">
        <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 md:py-24">
          <div className="grid gap-12 lg:grid-cols-[.88fr_1.12fr] lg:items-center">
            <div>
              <p className="text-sm font-semibold text-muted-foreground">
                HTML Docs agent skill · Codex and Claude Code
              </p>
              <h1 className="mt-5 max-w-3xl text-balance font-sans text-[clamp(2.7rem,5.5vw,4.75rem)] font-semibold leading-[0.98] tracking-[-0.04em]">
                Transform any source into a clear explanation with one simple,
                powerful skill.
              </h1>
              <p className="mt-6 max-w-2xl text-pretty text-lg leading-8 text-muted-foreground">
                Install HTML Docs into the coding agent you already use. It
                gives that agent a complete process for researching, teaching,
                designing, narrating, checking, and handing off a private result.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <a
                  href="#install"
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-foreground px-6 text-sm font-semibold text-background transition hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  <Terminal className="size-4" /> Add the skill to my agent
                </a>
                <a
                  href="#when-to-use"
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border px-6 text-sm font-semibold transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  See everything it can do <ArrowDown className="size-4" />
                </a>
              </div>
            </div>

            <CapabilityMap />
          </div>

          <p className="mt-8 max-w-4xl text-sm leading-6 text-muted-foreground">
            This is not a separate prompt box or a hidden authoring model. Codex
            or Claude does the research and creative work; HTML Docs supplies
            the open production instructions and local tools that turn it into
            a finished artifact.
          </p>
        </div>
      </section>

      <section id="when-to-use" className="scroll-mt-20 border-b">
        <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 md:py-24">
          <div className="grid gap-10 lg:grid-cols-[.72fr_1.28fr]">
            <div className="lg:sticky lg:top-24 lg:self-start">
              <p className="text-sm font-semibold text-muted-foreground">Choose the outcome</p>
              <h2 className="mt-3 max-w-lg text-balance font-sans text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
                One skill. Four ways to help someone understand.
              </h2>
              <p className="mt-4 max-w-lg text-pretty leading-7 text-muted-foreground">
                Ask for a format directly, or leave the choice open. The agent
                reads the source and teaching goal before deciding what to build.
              </p>
              <div className="mt-7 border-y py-5 text-sm leading-6">
                <p>
                  <span className="font-semibold">Use your agent normally</span>{' '}
                  for a quick fact or throwaway note.
                </p>
                <p className="mt-3 text-muted-foreground">
                  Use HTML Docs when the answer needs evidence, structure,
                  visuals, narration, collaboration, or a place to keep living.
                </p>
              </div>
            </div>

            <div className="border-t">
              {MODES.map(({ name, icon: Icon, useWhen, result }) => (
                <article
                  key={name}
                  className="grid gap-4 border-b py-7 sm:grid-cols-[190px_1fr] sm:gap-8"
                >
                  <div>
                    <span className="flex size-10 items-center justify-center rounded-lg bg-citron-wash">
                      <Icon className="size-5" aria-hidden="true" />
                    </span>
                    <h3 className="mt-4 font-sans text-xl font-semibold tracking-[-0.02em]">
                      {name}
                    </h3>
                  </div>
                  <div className="grid gap-4 md:grid-cols-2 md:gap-8">
                    <div>
                      <p className="text-sm font-semibold">Choose it when</p>
                      <p className="mt-2 text-sm leading-6 text-muted-foreground">{useWhen}</p>
                    </div>
                    <div>
                      <p className="text-sm font-semibold">What comes back</p>
                      <p className="mt-2 text-sm leading-6 text-muted-foreground">{result}</p>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="border-b">
        <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 md:py-24">
          <div className="grid gap-12 lg:grid-cols-[.68fr_1.32fr]">
            <div className="lg:sticky lg:top-24 lg:self-start">
              <p className="text-sm font-semibold text-muted-foreground">The production story</p>
              <h2 className="mt-3 max-w-lg text-balance font-sans text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
                It works backward from understanding—not forward from a template.
              </h2>
              <p className="mt-4 max-w-lg text-pretty leading-7 text-muted-foreground">
                The format is only the visible result. The value is the process
                the agent follows before it gives that result back to you.
              </p>
            </div>

            <ol className="border-t">
              {PRODUCTION_STEPS.map((step, index) => (
                <li
                  key={step.title}
                  className="grid gap-4 border-b py-7 sm:grid-cols-[52px_1fr] sm:gap-6"
                >
                  <span className="flex size-9 items-center justify-center rounded-full bg-foreground text-sm font-semibold text-background">
                    {index + 1}
                  </span>
                  <div>
                    <h3 className="font-sans text-xl font-semibold tracking-[-0.02em]">
                      {step.title}
                    </h3>
                    <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
                      {step.body}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <figure className="mt-16 overflow-hidden rounded-2xl bg-[#171814] text-white sm:mt-20">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <div className="flex items-center gap-2" aria-hidden="true">
                <span className="size-2 rounded-full bg-[#ff6b59]" />
                <span className="size-2 rounded-full bg-[#ffd75d]" />
                <span className="size-2 rounded-full bg-[#63dd83]" />
              </div>
              <span className="text-xs font-medium text-white/60">A real source-grounded output</span>
            </div>
            <Image
              src="/showcase/code-course-loop.gif"
              width={1280}
              height={720}
              unoptimized
              priority
              loading="eager"
              alt="A narrated defensive-programming lesson generated from a codebase"
              className="aspect-video w-full object-cover"
            />
            <figcaption className="grid gap-3 border-t border-white/10 px-5 py-5 sm:grid-cols-[1fr_auto] sm:items-center">
              <div>
                <p className="font-semibold">Guarding a velocity estimator</p>
                <p className="mt-1 text-sm text-white/65">
                  Codebase evidence becomes a lesson, diagram language, narration, captions, and a visual check.
                </p>
              </div>
              <Link
                href="/showcase"
                className="inline-flex items-center gap-2 text-sm font-semibold text-[#f0dc55] hover:text-[#ffe97f] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f0dc55]"
              >
                Open the showcase <ArrowRight className="size-4" />
              </Link>
            </figcaption>
          </figure>
        </div>
      </section>

      <section className="border-b bg-[#f4f2e8]">
        <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 md:py-24">
          <div className="grid gap-10 lg:grid-cols-[.72fr_1.28fr] lg:items-start">
            <div>
              <p className="text-sm font-semibold text-muted-foreground">After the first draft</p>
              <h2 className="mt-3 max-w-lg text-balance font-sans text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
                The artifact stays editable, reviewable, and connected to the agent.
              </h2>
              <p className="mt-4 max-w-lg text-pretty leading-7 text-muted-foreground">
                A generated page is not the end of the workflow. People can
                review the real artifact, and the agent can return to the same
                document without erasing newer human work.
              </p>
            </div>

            <div>
              <div className="grid gap-0 overflow-hidden rounded-2xl border bg-background sm:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr] sm:items-stretch">
                {[
                  ['Private draft', 'A stable preview opens for review'],
                  ['Human review', 'Comments stay attached to the content'],
                  ['Agent revision', 'Only the intended blocks or scenes change'],
                  ['Versioned handoff', 'Earlier work remains recoverable'],
                ].map(([title, body], index) => (
                  <div key={title} className="contents">
                    <div className="flex min-h-36 flex-col justify-center p-4">
                      <p className="text-sm font-semibold">{title}</p>
                      <p className="mt-2 text-xs leading-5 text-muted-foreground">{body}</p>
                    </div>
                    {index < 3 ? (
                      <div className="flex items-center justify-center border-y bg-muted px-2 py-2 text-muted-foreground sm:border-x sm:border-y-0">
                        <ArrowRight className="hidden size-4 sm:block" aria-hidden="true" />
                        <ArrowDown className="size-4 sm:hidden" aria-hidden="true" />
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>

              <ul className="mt-7 grid gap-x-8 gap-y-4 sm:grid-cols-2">
                {REVIEW_CAPABILITIES.map((capability) => (
                  <li key={capability} className="flex gap-3 text-sm leading-6">
                    <Check className="mt-1 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    {capability}
                  </li>
                ))}
              </ul>

              <div className="mt-7 flex gap-3 border-t pt-5 text-sm leading-6 text-muted-foreground">
                <ShieldCheck className="mt-1 size-5 shrink-0" aria-hidden="true" />
                <p>
                  Automatic work stops at a local artifact or private preview.
                  Public or unlisted publishing remains a human action in the editor.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="examples" className="scroll-mt-20 border-b">
        <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 md:py-24">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-muted-foreground">Different sources. Different jobs.</p>
              <h2 className="mt-3 max-w-2xl text-balance font-sans text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
                The output changes because the explanation changes.
              </h2>
            </div>
            <Link
              href="/showcase"
              className="inline-flex items-center gap-2 text-sm font-semibold hover:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              See every example <ArrowRight className="size-4" />
            </Link>
          </div>

          <div className="mt-10 grid gap-8 lg:grid-cols-3">
            {EXAMPLES.map((example) => (
              <article key={example.title}>
                <Image
                  src={example.media}
                  width={900}
                  height={506}
                  unoptimized
                  alt={example.title}
                  className="aspect-video w-full rounded-xl object-cover"
                />
                <div className="mt-5 flex items-center justify-between gap-4 text-xs font-semibold text-muted-foreground">
                  <span>{example.source}</span>
                  <span>{example.output}</span>
                </div>
                <h3 className="mt-3 font-sans text-xl font-semibold tracking-[-0.02em]">
                  {example.title}
                </h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{example.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="install" className="scroll-mt-20">
        <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 md:py-24">
          <div className="grid min-w-0 gap-12 lg:grid-cols-[.72fr_1.28fr]">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-muted-foreground">Put the system to work</p>
              <h2 className="mt-3 max-w-lg text-balance font-sans text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
                Install it once. Then describe the understanding you want.
              </h2>
              <p className="mt-4 max-w-lg text-pretty leading-7 text-muted-foreground">
                You do not need to choose every production detail. Give the
                agent the source, the audience, and the outcome. It handles the
                first complete pass and returns the result privately.
              </p>
            </div>

            <div className="min-w-0 space-y-8">
              <div>
                <div className="mb-4 flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
                  <div>
                    <p className="font-semibold">1. Add the skill</p>
                    <p className="mt-1 text-sm text-muted-foreground">Run this once in your terminal.</p>
                  </div>
                  <div className="inline-flex rounded-lg border bg-muted/50 p-1">
                    {(Object.keys(AGENTS) as Agent[]).map((id) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setAgent(id)}
                        className={`min-h-10 rounded-md px-4 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                          agent === id
                            ? 'bg-background shadow-sm'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                        aria-pressed={agent === id}
                      >
                        {AGENTS[id].label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="min-w-0 overflow-hidden rounded-xl bg-[#171814] text-white">
                  <div className="flex items-center justify-between border-b border-white/10 px-4 py-2">
                    <span className="text-xs text-white/55">terminal</span>
                    <CopyButton value={INSTALL_COMMAND} light />
                  </div>
                  <pre className="max-w-full overflow-x-auto px-5 py-6 font-mono text-sm text-[#f4f7eb]">
                    <span className="text-[#f0dc55]">$ </span>
                    {INSTALL_COMMAND}
                  </pre>
                </div>
                <p className="mt-3 text-sm leading-6 text-muted-foreground">
                  {AGENTS[agent].instruction}
                </p>
              </div>

              <div className="border-t pt-8">
                <p className="font-semibold">2. Ask for the outcome</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  This prompt leaves the format open and gives the agent room to choose well.
                </p>
                <div className="mt-4 rounded-xl border bg-card p-5 sm:p-6">
                  <div className="flex items-start justify-between gap-4">
                    <p className="text-sm font-semibold">Copy into {AGENTS[agent].label}</p>
                    <CopyButton value={STARTING_PROMPT} />
                  </div>
                  <p className="mt-5 max-w-3xl leading-7">{STARTING_PROMPT}</p>
                  <p className="mt-4 text-sm text-muted-foreground">
                    Replace <span className="font-medium text-foreground">[audience]</span> with
                    “a new teammate,” “a client,” or whoever should understand the result.
                  </p>
                </div>
              </div>

              <div className="grid gap-5 border-t pt-8 sm:grid-cols-2">
                <div className="flex gap-3">
                  <MessageSquareText className="mt-1 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <div>
                    <p className="text-sm font-semibold">Need a revision later?</p>
                    <p className="mt-1 text-sm leading-6 text-muted-foreground">
                      Give the agent the HTML Docs link and the requested change or review comments.
                    </p>
                  </div>
                </div>
                <div className="flex gap-3">
                  <RefreshCw className="mt-1 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <div>
                    <p className="text-sm font-semibold">Did the source change?</p>
                    <p className="mt-1 text-sm leading-6 text-muted-foreground">
                      Ask it to refresh the artifact and rebuild only what the change affects.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="border-t bg-[#171814] text-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-7 px-5 py-12 sm:px-8 md:flex-row md:items-center md:justify-between md:py-16">
          <div>
            <BookOpen className="size-6 text-[#f0dc55]" aria-hidden="true" />
            <h2 className="mt-4 max-w-2xl text-balance font-sans text-3xl font-semibold tracking-[-0.03em]">
              Give the agent the source. Let the result teach.
            </h2>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <a
              href="#install"
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-[#f0dc55] px-6 text-sm font-semibold text-[#171814] transition hover:bg-[#ffe97f] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f0dc55] focus-visible:ring-offset-2 focus-visible:ring-offset-[#171814]"
            >
              <Terminal className="size-4" /> Add HTML Docs
            </a>
            <Link
              href="/showcase"
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border border-white/20 px-6 text-sm font-semibold transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#171814]"
            >
              <Play className="size-4" /> Watch the outputs
            </Link>
          </div>
        </div>
      </section>

      <SiteFooter />
    </main>
  )
}
