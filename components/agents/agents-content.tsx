'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useState } from 'react'
import {
  ArrowRight,
  AudioWaveform,
  BookOpen,
  Check,
  ChevronRight,
  Copy,
  FileText,
  Github,
  GraduationCap,
  Layers3,
  Play,
  ShieldCheck,
  Sparkles,
  Terminal,
  Video,
} from 'lucide-react'
import { AppNav } from '@/components/app-nav'
import { SiteFooter } from '@/components/site-footer'

const INSTALL_COMMAND =
  'npx skills add raunaqbn/html-docs-skill --skill html-docs -g'

type Agent = 'codex' | 'claude'
type Mode = 'document-video' | 'document' | 'video' | 'course' | 'auto'

const AGENTS: Record<Agent, { label: string; instruction: string }> = {
  codex: {
    label: 'Codex',
    instruction:
      'Run this once, start a new Codex task in your source folder, then mention $html-docs.',
  },
  claude: {
    label: 'Claude Code',
    instruction:
      'Run this once, start a fresh Claude Code session in your source folder, then mention $html-docs.',
  },
}

const MODES: Array<{
  id: Mode
  label: string
  icon: typeof FileText
  promise: string
  prompt: string
}> = [
  {
    id: 'document-video',
    label: 'Document + video',
    icon: Layers3,
    promise: 'The strongest explanation: a detailed reference plus a visual mental model.',
    prompt:
      'Use $html-docs to research transformer attention and create a beautiful cited document with an embedded narrated explanatory video. Keep the video visual and the page detailed. Return the local artifact or private collaborative document.',
  },
  {
    id: 'document',
    label: 'Document',
    icon: FileText,
    promise: 'A responsive, source-grounded reference with diagrams and citations.',
    prompt:
      'Use $html-docs to turn this source into a beautiful private HTML document. Teach the central model with diagrams, examples, and citations.',
  },
  {
    id: 'video',
    label: 'Video',
    icon: Video,
    promise: 'A narrated, captioned HTML explainer with cue-owned animation.',
    prompt:
      'Use $html-docs to turn this URL into a five-minute narrated and captioned explainer video. Build every visual from the final narration timing and return the private Player and Studio links.',
  },
  {
    id: 'course',
    label: 'Complete course',
    icon: GraduationCap,
    promise: 'An adaptive learning site with a learner mission, practice, feedback, and mastery evidence.',
    prompt:
      'Use $html-docs to turn this codebase into a private course for new engineers. Define an observable learner finish line, preserve demonstrated mastery and misconceptions, then create vertical lesson slices with rich pages, explanatory videos, retrieval practice, transfer checks, feedback, transcripts, sources, and a course homepage.',
  },
  {
    id: 'auto',
    label: 'Auto-select',
    icon: Sparkles,
    promise: 'Let the agent choose the clearest format from the source and teaching goal.',
    prompt:
      'Use $html-docs to inspect this source and choose the clearest output: document, video, document + video, or course. Work through the full private-preview workflow automatically.',
  },
]

const EXAMPLES = [
  {
    eyebrow: 'CODEBASE → VIDEO',
    title: 'Guarding a velocity estimator',
    body: 'A defensive-programming lesson turns invalid timestamps and non-finite inputs into a visual contract learners can remember.',
    media: '/showcase/code-course-loop.gif',
    mode: 'Narrated explainer',
  },
  {
    eyebrow: 'BRIEF → DOCUMENT + VIDEO',
    title: 'From terminal to review',
    body: 'The document preserves the launch brief and review context. The companion video teaches the workflow visually.',
    media: '/showcase/document-video-loop.gif',
    mode: 'Document + video',
  },
  {
    eyebrow: 'TECHNICAL CONCEPT → VIDEO',
    title: 'How two samples become velocity',
    body: 'A formula becomes a concrete before-and-after model with narration, timed motion, captions, and a settled visual read.',
    media: '/showcase/math-explainer-loop.gif',
    mode: 'Video · captions on',
  },
]

const USE_CASES = [
  {
    icon: Layers3,
    when: 'One difficult idea needs to click',
    choose: 'Choose document + video',
    why:
      'The page keeps the detail. The video builds the mental model. This is the best default for an explanation people will revisit.',
    prompt:
      'Use $html-docs to turn this material into a cited document with an embedded narrated explainer video for [audience].',
  },
  {
    icon: GraduationCap,
    when: 'A folder or codebase has several lessons',
    choose: 'Choose a complete course',
    why:
      'The agent reorganizes the source into prerequisites, lessons, practice, checks, transcripts, and a navigable learning site.',
    prompt:
      'Use $html-docs to turn this codebase into a private onboarding course for new engineers.',
  },
  {
    icon: Video,
    when: 'Someone needs the short visual version',
    choose: 'Choose video',
    why:
      'The result is a shareable HTML Player with explanatory scenes, warm narration, synchronized captions, transcript, and MP4 fallback.',
    prompt:
      'Use $html-docs to turn this URL into a five-minute narrated explainer video for [audience].',
  },
] as const

const QUICK_START = [
  ['1', 'Install once', 'Run the command below, then start a fresh Codex task or Claude Code session.'],
  ['2', 'Open the source', 'Start the agent in the folder or codebase—or give it a URL, PDF, document, or research topic.'],
  ['3', 'Paste one outcome prompt', 'Mention $html-docs and say who should understand what. The first pass runs automatically.'],
  ['4', 'Open the private preview', 'You receive the page, live Player, transcript, sources, and Studio—not just a loose media file.'],
] as const

const LEARNING_SYSTEM = [
  ['Learner contract', 'Purpose, starting point, constraints, and an observable finish line steer every lesson.'],
  ['Evidence-state mastery', 'Introduced, practiced, demonstrated, and needs-review remain distinct—completion is not mastery.'],
  ['Practice with feedback', 'Retrieval, guided work, transfer, and misconception-specific feedback make the material durable.'],
  ['Course specification', 'Teaching decisions become dependency-aware vertical slices that can be reviewed end to end.'],
] as const

const PIPELINE = [
  ['01', 'Ground sources', 'Freeze files, URLs, papers, and evidence into a versioned manifest.'],
  ['02', 'Define the learner', 'Capture purpose, starting point, constraints, finish line, and demonstrated mastery.'],
  ['03', 'Specify the course', 'Resolve teaching decisions and slice production into dependency-aware learner wins.'],
  ['04', 'Write for listening', 'Lock phrase-shaped narration with delivery direction and pronunciation entries.'],
  ['05', 'Build explanatory scenes', 'Use architecture flows, causal chains, state machines, equations, and code walkthroughs.'],
  ['06', 'Synchronize', 'One final word track owns cues, targets, captions, chapters, and scene boundaries.'],
  ['07', 'Practice and diagnose', 'Use retrieval, guided practice, transfer, and specific misconception feedback.'],
  ['08', 'Audit and refine', 'Review craft and specification fidelity before handing off a private preview.'],
] as const

function CopyButton({ value, light = false }: { value: string; light?: boolean }) {
  const [copied, setCopied] = useState(false)

  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(value)
        setCopied(true)
        window.setTimeout(() => setCopied(false), 1_800)
      }}
      className={`inline-flex items-center gap-2 rounded-md px-3 py-2 text-xs font-semibold transition ${
        light
          ? 'bg-white/10 text-white hover:bg-white/15'
          : 'border border-border bg-background hover:bg-muted'
      }`}
    >
      {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      {copied ? 'Copied' : 'Copy'}
    </button>
  )
}

export function AgentsContent() {
  const [agent, setAgent] = useState<Agent>('codex')
  const [mode, setMode] = useState<Mode>('document-video')
  const activeMode = MODES.find((item) => item.id === mode) ?? MODES[0]

  return (
    <main className="min-h-screen bg-background">
      <AppNav />

      <section className="overflow-hidden border-b bg-[#11130f] text-white">
        <div className="mx-auto grid max-w-[1240px] gap-12 px-5 py-14 sm:px-8 md:py-20 lg:grid-cols-[1.05fr_.95fr] lg:items-center lg:py-24">
          <div>
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-[#d8ff45]/30 bg-[#d8ff45]/10 px-3 py-1.5 text-xs font-bold uppercase tracking-[.18em] text-[#d8ff45]">
              <Sparkles className="size-3.5" />
              An agent skill for Codex + Claude Code
            </div>
            <h1 className="max-w-4xl font-serif text-5xl font-semibold leading-[.98] tracking-[-.055em] sm:text-6xl lg:text-7xl">
              Give your source to an agent. Get an explanation people can learn from.
            </h1>
            <p className="mt-6 max-w-2xl text-base leading-7 text-white/65 sm:text-lg">
              HTML Docs gives Codex or Claude a production workflow for turning
              a folder, codebase, website, paper, PDF, document, or research
              topic into a beautiful page, narrated video, or complete course.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <a
                href="#when-to-use"
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#d8ff45] px-5 py-3 text-sm font-bold text-[#11130f] transition hover:bg-[#e5ff7c]"
              >
                See when to use it <ArrowRight className="size-4" />
              </a>
              <Link
                href="/showcase"
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/20 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/10"
              >
                <Play className="size-4" /> Watch real outputs
              </Link>
            </div>
            <div className="mt-8 grid max-w-xl grid-cols-3 gap-px overflow-hidden rounded-xl border border-white/10 bg-white/10">
              {[
                ['HTML', 'Live scenes'],
                ['VOICE', 'BYOK or local'],
                ['EVIDENCE', 'Every claim'],
              ].map(([value, label]) => (
                <div key={value} className="bg-[#11130f] p-4">
                  <p className="font-mono text-xs font-bold text-[#d8ff45]">{value}</p>
                  <p className="mt-1 text-xs text-white/45">{label}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="relative">
            <div className="absolute -inset-16 bg-[#d8ff45]/10 blur-3xl" />
            <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-black shadow-2xl">
              <div className="flex items-center gap-2 border-b border-white/10 px-4 py-3 text-[10px] font-bold tracking-[.18em] text-white/45">
                <span className="size-2 rounded-full bg-[#ff6b59]" />
                <span className="size-2 rounded-full bg-[#ffd75d]" />
                <span className="size-2 rounded-full bg-[#63dd83]" />
                <span className="ml-2">SOURCE → COURSE</span>
              </div>
              <Image
                src="/showcase/code-course-loop.gif"
                width={960}
                height={540}
                unoptimized
                priority
                alt="A real HTML Docs course video generated from a codebase"
                className="aspect-video w-full object-cover"
              />
              <div className="grid grid-cols-3 border-t border-white/10 text-center text-[10px] font-bold uppercase tracking-[.14em] text-white/50">
                <span className="border-r border-white/10 px-2 py-3">Document</span>
                <span className="border-r border-white/10 px-2 py-3 text-[#d8ff45]">Video</span>
                <span className="px-2 py-3">Studio</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="when-to-use" className="scroll-mt-20 border-b">
        <div className="mx-auto max-w-[1240px] px-5 py-14 sm:px-8 md:py-20">
          <div className="grid gap-8 lg:grid-cols-[.72fr_1.28fr] lg:items-end">
            <div>
              <p className="eyebrow">When to use HTML Docs</p>
              <h2 className="mt-3 font-serif text-4xl font-semibold tracking-tight sm:text-5xl">
                Use it when the answer needs to teach—not merely exist.
              </h2>
            </div>
            <div className="rounded-2xl border bg-[#f4f2e8] p-5 sm:p-6">
              <p className="text-sm font-semibold">What it is</p>
              <p className="mt-2 leading-7 text-muted-foreground">
                This is not another prompt box. It is an installed set of
                production instructions and open local tools that your existing
                coding agent follows. The agent researches and authors; HTML
                Docs structures, synchronizes, audits, renders, and prepares a
                private handoff.
              </p>
            </div>
          </div>

          <div className="mt-8 grid gap-5 lg:grid-cols-3">
            {USE_CASES.map((useCase) => {
              const UseCaseIcon = useCase.icon
              return (
                <article key={useCase.when} className="flex flex-col rounded-2xl border bg-card p-6 shadow-sm">
                  <span className="flex size-10 items-center justify-center rounded-xl bg-accent text-accent-foreground">
                    <UseCaseIcon className="size-5" />
                  </span>
                  <p className="mt-5 text-xs font-bold uppercase tracking-[.16em] text-accent">
                    {useCase.choose}
                  </p>
                  <h3 className="mt-2 font-serif text-2xl font-semibold leading-tight">
                    {useCase.when}
                  </h3>
                  <p className="mt-3 text-sm leading-6 text-muted-foreground">{useCase.why}</p>
                  <code className="mt-5 block rounded-xl bg-muted/70 p-4 text-xs leading-5 text-foreground">
                    {useCase.prompt}
                  </code>
                </article>
              )
            })}
          </div>

          <div className="mt-8 grid gap-px overflow-hidden rounded-2xl border bg-border sm:grid-cols-2 lg:grid-cols-4">
            {QUICK_START.map(([number, title, body]) => (
              <article key={number} className="bg-background p-5">
                <span className="font-mono text-xs font-bold text-accent">{number.padStart(2, '0')}</span>
                <h3 className="mt-3 font-semibold">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{body}</p>
              </article>
            ))}
          </div>

          <p className="mt-5 text-sm text-muted-foreground">
            For a quick factual answer or a throwaway note, ask your agent
            normally. Use HTML Docs when presentation, source grounding,
            narration, visual explanation, or a reusable learning experience
            matters.
          </p>
        </div>
      </section>

      <section id="install" className="scroll-mt-20 border-b">
        <div className="mx-auto max-w-5xl px-5 py-14 sm:px-8 md:py-20">
          <p className="eyebrow">Start in sixty seconds</p>
          <div className="mt-3 flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div>
              <h2 className="font-serif text-4xl font-semibold tracking-tight">
                Install it, restart the agent, paste a prompt.
              </h2>
              <p className="mt-3 max-w-2xl text-muted-foreground">
                There is no separate HTML Docs chat to learn. Keep working in
                Codex or Claude Code, in the source folder you already have.
              </p>
            </div>
            <div className="flex rounded-lg border bg-muted/40 p-1">
              {(Object.keys(AGENTS) as Agent[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setAgent(id)}
                  className={`rounded-md px-4 py-2 text-sm font-semibold transition ${
                    agent === id ? 'bg-background shadow-sm' : 'text-muted-foreground'
                  }`}
                >
                  {AGENTS[id].label}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-7 overflow-hidden rounded-2xl bg-[#11130f] text-white shadow-xl">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <span className="font-mono text-xs text-white/40">terminal</span>
              <CopyButton value={INSTALL_COMMAND} light />
            </div>
            <pre className="overflow-x-auto px-5 py-6 font-mono text-sm text-[#f4f7eb] sm:text-base">
              <span className="text-[#d8ff45]">$ </span>
              {INSTALL_COMMAND}
            </pre>
          </div>
          <p className="mt-3 text-sm text-muted-foreground">
            {AGENTS[agent].instruction} Provider credentials stay on your machine.
          </p>
        </div>
      </section>

      <section className="border-b bg-[#11130f] text-white">
        <div className="mx-auto max-w-[1240px] px-5 py-14 sm:px-8 md:py-20">
          <div className="grid gap-10 lg:grid-cols-[.85fr_1.15fr] lg:items-end">
            <div>
              <p className="text-xs font-bold uppercase tracking-[.18em] text-[#d8ff45]">
                Courses that remember
              </p>
              <h2 className="mt-3 max-w-xl font-serif text-4xl font-semibold tracking-tight sm:text-5xl">
                A learning system, not a video playlist.
              </h2>
              <p className="mt-4 max-w-xl leading-7 text-white/60">
                The generated workspace preserves why the learner is here, what
                they can actually demonstrate, where misconceptions remain, and
                which lesson is the right next step.
              </p>
            </div>
            <div className="grid gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 sm:grid-cols-2">
              {LEARNING_SYSTEM.map(([title, body]) => (
                <article key={title} className="bg-[#11130f] p-5">
                  <div className="mb-4 size-2 rounded-full bg-[#d8ff45]" />
                  <h3 className="font-semibold">{title}</h3>
                  <p className="mt-2 text-sm leading-6 text-white/55">{body}</p>
                </article>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="border-b">
        <div className="mx-auto max-w-[1240px] px-5 py-14 sm:px-8 md:py-20">
          <div className="max-w-3xl">
            <p className="eyebrow">Ask for an outcome</p>
            <h2 className="mt-3 font-serif text-4xl font-semibold tracking-tight sm:text-5xl">
              Five modes. One simple prompt.
            </h2>
            <p className="mt-4 text-muted-foreground">
              The skill routes the work. You describe the source, audience, and
              teaching goal; it chooses the right production path.
            </p>
          </div>
          <div className="mt-8 grid gap-6 lg:grid-cols-[340px_1fr]">
            <div className="space-y-2">
              {MODES.map((item) => {
                const Icon = item.icon
                const active = item.id === mode
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setMode(item.id)}
                    className={`flex w-full items-center gap-3 rounded-xl border p-4 text-left transition ${
                      active
                        ? 'border-accent bg-accent/10 shadow-sm'
                        : 'border-border bg-card hover:bg-muted/50'
                    }`}
                  >
                    <span className={`flex size-9 items-center justify-center rounded-lg ${active ? 'bg-accent text-accent-foreground' : 'bg-muted'}`}>
                      <Icon className="size-4" />
                    </span>
                    <span className="font-semibold">{item.label}</span>
                    <ChevronRight className="ml-auto size-4 text-muted-foreground" />
                  </button>
                )
              })}
            </div>
            <div className="flex min-h-[370px] flex-col rounded-2xl border bg-card p-6 shadow-sm sm:p-8">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[.18em] text-accent">
                    Copy into {AGENTS[agent].label}
                  </p>
                  <h3 className="mt-2 font-serif text-3xl font-semibold">{activeMode.label}</h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">{activeMode.promise}</p>
                </div>
                <CopyButton value={activeMode.prompt} />
              </div>
              <pre className="mt-7 flex-1 whitespace-pre-wrap rounded-xl bg-muted/60 p-5 font-mono text-sm leading-7 text-foreground">
                {activeMode.prompt}
              </pre>
              <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
                <ShieldCheck className="size-4 text-accent" />
                Automatic generation ends as a local artifact or private document. The skill cannot publish.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="border-b bg-[#f4f2e8]">
        <div className="mx-auto max-w-[1240px] px-5 py-14 sm:px-8 md:py-20">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="eyebrow">Generated with the open engine</p>
              <h2 className="mt-3 font-serif text-4xl font-semibold tracking-tight sm:text-5xl">
                Real outputs, not interface mockups.
              </h2>
            </div>
            <Link href="/showcase" className="inline-flex items-center gap-2 text-sm font-bold text-accent hover:text-accent-deep">
              Open the showcase <ArrowRight className="size-4" />
            </Link>
          </div>
          <div className="mt-8 grid gap-5 lg:grid-cols-3">
            {EXAMPLES.map((example) => (
              <article key={example.title} className="overflow-hidden rounded-2xl border bg-background shadow-sm">
                <Image
                  src={example.media}
                  width={900}
                  height={506}
                  unoptimized
                  alt={example.title}
                  className="aspect-video w-full border-b object-cover"
                />
                <div className="p-5">
                  <div className="flex items-center justify-between gap-3 text-[10px] font-bold uppercase tracking-[.15em] text-accent">
                    <span>{example.eyebrow}</span>
                    <span className="text-muted-foreground">{example.mode}</span>
                  </div>
                  <h3 className="mt-3 font-serif text-2xl font-semibold leading-tight">{example.title}</h3>
                  <p className="mt-3 text-sm leading-6 text-muted-foreground">{example.body}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="border-b">
        <div className="mx-auto max-w-[1240px] px-5 py-14 sm:px-8 md:py-20">
          <div className="grid gap-10 lg:grid-cols-[.8fr_1.2fr]">
            <div>
              <p className="eyebrow">The production loop</p>
              <h2 className="mt-3 font-serif text-4xl font-semibold tracking-tight">
                Educational direction is the feature.
              </h2>
              <p className="mt-4 max-w-lg leading-7 text-muted-foreground">
                Rendering is only the last mile. The system earns its quality by
                grounding claims, adapting to demonstrated understanding,
                choosing the right visual grammar, writing for listening, and
                making narration the timing authority.
              </p>
              <div className="mt-7 rounded-2xl bg-[#11130f] p-6 text-white">
                <AudioWaveform className="size-7 text-[#d8ff45]" />
                <p className="mt-5 font-serif text-2xl font-semibold">
                  Every spoken word has one owner.
                </p>
                <p className="mt-2 text-sm leading-6 text-white/60">
                  Word → cue → semantic target → caption → scene. The same track
                  drives the live Player and rendered MP4.
                </p>
              </div>
            </div>
            <ol className="grid gap-px overflow-hidden rounded-2xl border bg-border sm:grid-cols-2">
              {PIPELINE.map(([number, title, body], index) => (
                <li
                  key={number}
                  className={`bg-background p-5 ${index === PIPELINE.length - 1 ? 'sm:col-span-2' : ''}`}
                >
                  <span className="font-mono text-xs font-bold text-accent">{number}</span>
                  <h3 className="mt-3 font-semibold">{title}</h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">{body}</p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <section className="border-b bg-[#11130f] text-white">
        <div className="mx-auto max-w-[1240px] px-5 py-14 sm:px-8 md:py-20">
          <div className="grid gap-10 lg:grid-cols-2">
            <div>
              <p className="text-xs font-bold uppercase tracking-[.18em] text-[#d8ff45]">
                Open and inspectable
              </p>
              <h2 className="mt-3 font-serif text-4xl font-semibold tracking-tight">
                Producer, Player, and Studio live with the skill.
              </h2>
              <p className="mt-4 max-w-xl leading-7 text-white/60">
                Projects are folders of HTML, CSS, JavaScript, JSON, Markdown,
                audio, captions, evidence, and quality reports. No proprietary
                authoring runtime is required.
              </p>
              <a
                href="https://github.com/raunaqbn/html-docs-skill"
                target="_blank"
                rel="noreferrer"
                className="mt-7 inline-flex items-center gap-2 rounded-lg border border-white/20 px-5 py-3 text-sm font-semibold hover:bg-white/10"
              >
                <Github className="size-4" /> Browse the source
              </a>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                ['LOCAL', 'Research, authoring, voice keys, source files, Chromium rendering'],
                ['HOSTED', 'Private versions, collaborative pages, Player, Studio, course sites'],
                ['VOICE', 'ElevenLabs BYOK, provider-neutral profiles, Kokoro offline fallback'],
                ['DELIVERY', 'Live deterministic HTML, captions, transcript, MP4 fallback'],
              ].map(([label, body]) => (
                <div key={label} className="rounded-xl border border-white/10 bg-white/[.04] p-5">
                  <p className="font-mono text-xs font-bold text-[#d8ff45]">{label}</p>
                  <p className="mt-3 text-sm leading-6 text-white/60">{body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="border-b">
        <div className="mx-auto flex max-w-4xl flex-col items-center px-5 py-16 text-center sm:px-8 md:py-24">
          <BookOpen className="size-8 text-accent" />
          <h2 className="mt-5 font-serif text-4xl font-semibold tracking-tight sm:text-5xl">
            Start with the source. End with understanding.
          </h2>
          <p className="mt-4 max-w-2xl text-muted-foreground">
            Install the skill, open your source folder, and ask for the outcome
            you want. The whole first pass runs automatically.
          </p>
          <div className="mt-7 flex flex-col gap-3 sm:flex-row">
            <a href="#install" className="inline-flex items-center justify-center gap-2 rounded-lg bg-accent px-5 py-3 text-sm font-bold text-accent-foreground hover:bg-accent-deep">
              <Terminal className="size-4" /> Install HTML Docs
            </a>
            <Link href="/showcase" className="inline-flex items-center justify-center gap-2 rounded-lg border px-5 py-3 text-sm font-semibold hover:bg-muted">
              Explore the showcase
            </Link>
          </div>
        </div>
      </section>

      <SiteFooter />
    </main>
  )
}
