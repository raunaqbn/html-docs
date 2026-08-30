'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useState } from 'react'
import {
  ArrowRight,
  Check,
  Copy,
  FileText,
  GraduationCap,
  Layers3,
  Play,
  Terminal,
  Video,
} from 'lucide-react'
import { AppNav } from '@/components/app-nav'
import { SiteFooter } from '@/components/site-footer'

const INSTALL_COMMAND =
  'npx skills add raunaqbn/html-docs-skill --skill html-docs -g'

const STARTING_PROMPT =
  'Use $html-docs to turn this source into a clear explanation for [audience]. Choose the best format, create the full first draft, and return a local artifact or private preview.'

type Agent = 'codex' | 'claude'

const AGENTS: Record<Agent, { label: string; instruction: string }> = {
  codex: {
    label: 'Codex',
    instruction:
      'Start a new Codex task in the folder that contains your source.',
  },
  claude: {
    label: 'Claude Code',
    instruction:
      'Start a fresh Claude Code session in the folder that contains your source.',
  },
}

const USE_CASES = [
  {
    icon: FileText,
    title: 'A long answer needs to become a useful handoff',
    format: 'Ask for a document',
    body: 'Turn research, notes, a PDF, or a website into a clear page with structure, diagrams, and sources.',
  },
  {
    icon: Layers3,
    title: 'One difficult idea needs to click',
    format: 'Ask for a document + video',
    body: 'Keep the detail on the page and use a short narrated explanation to build the mental model.',
  },
  {
    icon: GraduationCap,
    title: 'A folder or codebase needs to teach someone',
    format: 'Ask for a course',
    body: 'Organize the material into lessons, examples, practice, and a clear finish line for the learner.',
  },
] as const

const EXAMPLES = [
  {
    eyebrow: 'Codebase → video',
    title: 'Guarding a velocity estimator',
    body: 'A defensive-programming lesson turned into a visual explanation.',
    media: '/showcase/code-course-loop.gif',
    mode: 'Narrated explainer',
  },
  {
    eyebrow: 'Brief → document + video',
    title: 'From terminal to review',
    body: 'A launch brief preserved as a page, with a companion walkthrough.',
    media: '/showcase/document-video-loop.gif',
    mode: 'Document + video',
  },
  {
    eyebrow: 'Concept → video',
    title: 'How two samples become velocity',
    body: 'A formula made concrete with narration, motion, and captions.',
    media: '/showcase/math-explainer-loop.gif',
    mode: 'Video · captions on',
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
          ? 'bg-white/10 text-white hover:bg-white/15 focus-visible:ring-offset-[#161713]'
          : 'border border-border bg-background hover:bg-muted'
      }`}
      aria-label={copied ? 'Copied to clipboard' : 'Copy to clipboard'}
    >
      {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      <span aria-live="polite">{copied ? 'Copied' : 'Copy'}</span>
    </button>
  )
}

function SectionHeading({
  label,
  title,
  body,
}: {
  label: string
  title: string
  body?: string
}) {
  return (
    <div className="mx-auto max-w-3xl text-center">
      <p className="text-sm font-semibold text-muted-foreground">{label}</p>
      <h2 className="mt-3 text-balance font-sans text-3xl font-semibold tracking-[-0.025em] sm:text-4xl">
        {title}
      </h2>
      {body ? (
        <p className="mx-auto mt-4 max-w-2xl text-pretty text-base leading-7 text-muted-foreground">
          {body}
        </p>
      ) : null}
    </div>
  )
}

export function AgentsContent() {
  const [agent, setAgent] = useState<Agent>('codex')

  return (
    <main className="min-h-screen bg-background">
      <AppNav />

      <section className="border-b">
        <div className="mx-auto max-w-6xl px-5 pb-16 pt-16 sm:px-8 md:pb-24 md:pt-24">
          <div className="mx-auto max-w-4xl text-center">
            <p className="text-sm font-semibold text-muted-foreground">
              An add-on for Codex and Claude Code
            </p>
            <h1 className="mt-5 text-balance font-sans text-[clamp(2.65rem,6vw,4.75rem)] font-semibold leading-[0.98] tracking-[-0.04em]">
              Transform agent work into a clear page in 3 simple steps.
            </h1>
            <p className="mx-auto mt-6 max-w-2xl text-pretty text-lg leading-8 text-muted-foreground">
              Give your agent a folder, link, PDF, or topic. HTML Docs helps it
              create a polished document, narrated video, or course that people
              can understand, review, and share.
            </p>
            <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
              <a
                href="#install"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-foreground px-6 text-sm font-semibold text-background transition hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <Terminal className="size-4" /> Install HTML Docs
              </a>
              <a
                href="#examples"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border bg-background px-6 text-sm font-semibold transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <Play className="size-4" /> See what it creates
              </a>
            </div>
          </div>

          <div className="mx-auto mt-14 max-w-5xl overflow-hidden rounded-2xl bg-[#161713] text-white shadow-[0_24px_70px_-34px_rgba(21,21,19,0.65)] md:mt-18">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <div className="flex items-center gap-2" aria-hidden="true">
                <span className="size-2 rounded-full bg-[#ff6b59]" />
                <span className="size-2 rounded-full bg-[#ffd75d]" />
                <span className="size-2 rounded-full bg-[#63dd83]" />
              </div>
              <span className="text-xs font-medium text-white/55">
                A real HTML Docs output
              </span>
            </div>
            <Image
              src="/showcase/code-course-loop.gif"
              width={1280}
              height={720}
              unoptimized
              priority
              loading="eager"
              alt="A narrated HTML Docs lesson generated from a codebase"
              className="aspect-video w-full object-cover"
            />
          </div>
        </div>
      </section>

      <section className="border-b bg-[#f4f2e8]">
        <div className="mx-auto max-w-5xl px-5 py-14 sm:px-8 md:py-20">
          <SectionHeading
            label="The point"
            title="Your agent does the work. People get something worth opening."
            body="HTML Docs turns source material into a finished explanation instead of leaving the result inside a long chat or a pile of files."
          />

          <div className="mt-10 grid items-stretch gap-0 overflow-hidden rounded-2xl border bg-background md:grid-cols-[1fr_auto_1fr_auto_1fr]">
            {[
              ['You provide', 'A folder, file, link, or topic'],
              ['Your agent creates', 'A document, video, or course'],
              ['You receive', 'A private result ready to review'],
            ].map(([label, value], index) => (
              <div key={label} className="contents">
                <div className="flex min-h-32 flex-col justify-center p-6 text-center">
                  <p className="text-sm font-semibold text-muted-foreground">{label}</p>
                  <p className="mt-2 text-lg font-semibold">{value}</p>
                </div>
                {index < 2 ? (
                  <div className="flex items-center justify-center border-y bg-muted px-2 py-2 text-muted-foreground md:border-x md:border-y-0 md:px-3">
                    <ArrowRight className="size-4 rotate-90 md:rotate-0" aria-hidden="true" />
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="when-to-use" className="scroll-mt-20 border-b">
        <div className="mx-auto max-w-5xl px-5 py-16 sm:px-8 md:py-24">
          <SectionHeading
            label="When to use it"
            title="Use it when the answer needs to be understood, not just delivered."
            body="For a quick fact or a throwaway note, ask your agent normally. Reach for HTML Docs when the result needs structure, visuals, or a life beyond the chat."
          />

          <div className="mt-12 border-y">
            {USE_CASES.map((useCase) => {
              const Icon = useCase.icon
              return (
                <article
                  key={useCase.title}
                  className="grid gap-5 border-b py-7 last:border-b-0 md:grid-cols-[52px_1fr_1fr] md:items-center"
                >
                  <span className="flex size-11 items-center justify-center rounded-xl bg-citron-wash">
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-muted-foreground">
                      {useCase.format}
                    </p>
                    <h3 className="mt-1 font-sans text-xl font-semibold tracking-[-0.015em]">
                      {useCase.title}
                    </h3>
                  </div>
                  <p className="max-w-xl text-sm leading-6 text-muted-foreground">
                    {useCase.body}
                  </p>
                </article>
              )
            })}
          </div>
        </div>
      </section>

      <section id="install" className="scroll-mt-20 border-b">
        <div className="mx-auto max-w-5xl px-5 py-16 sm:px-8 md:py-24">
          <SectionHeading
            label="How to use it"
            title="Install once. Then ask for the outcome you want."
            body="You keep working in Codex or Claude Code. HTML Docs becomes a skill your existing agent can use when you mention it."
          />

          <ol className="mt-12 space-y-12">
            <li className="grid gap-5 md:grid-cols-[180px_1fr]">
              <div>
                <span className="text-sm font-semibold text-muted-foreground">Step 1</span>
                <h3 className="mt-1 font-sans text-xl font-semibold">Install the skill</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  Run this command once in your terminal.
                </p>
              </div>
              <div className="overflow-hidden rounded-xl bg-[#161713] text-white">
                <div className="flex items-center justify-between border-b border-white/10 px-4 py-2">
                  <span className="text-xs text-white/45">terminal</span>
                  <CopyButton value={INSTALL_COMMAND} light />
                </div>
                <pre className="overflow-x-auto px-5 py-6 font-mono text-sm text-[#f4f7eb]">
                  <span className="text-[#f0dc55]">$ </span>
                  {INSTALL_COMMAND}
                </pre>
              </div>
            </li>

            <li className="grid gap-5 border-t pt-12 md:grid-cols-[180px_1fr]">
              <div>
                <span className="text-sm font-semibold text-muted-foreground">Step 2</span>
                <h3 className="mt-1 font-sans text-xl font-semibold">Open your source</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  Pick the agent you already use.
                </p>
              </div>
              <div>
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
                <p className="mt-4 text-base leading-7">
                  {AGENTS[agent].instruction} You can also give the agent a URL,
                  PDF, document, or research topic directly.
                </p>
              </div>
            </li>

            <li className="grid gap-5 border-t pt-12 md:grid-cols-[180px_1fr]">
              <div>
                <span className="text-sm font-semibold text-muted-foreground">Step 3</span>
                <h3 className="mt-1 font-sans text-xl font-semibold">Paste one prompt</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  Say who the explanation is for. The first pass runs automatically.
                </p>
              </div>
              <div className="rounded-xl border bg-card p-5 sm:p-6">
                <div className="flex items-start justify-between gap-4">
                  <p className="text-sm font-semibold">A good prompt to start with</p>
                  <CopyButton value={STARTING_PROMPT} />
                </div>
                <p className="mt-5 max-w-3xl text-base leading-7 text-foreground">
                  {STARTING_PROMPT}
                </p>
                <p className="mt-4 text-sm text-muted-foreground">
                  Replace <span className="font-medium text-foreground">[audience]</span> with
                  “a new teammate,” “a client,” or whoever needs to understand it.
                </p>
              </div>
            </li>
          </ol>
        </div>
      </section>

      <section className="border-b bg-[#161713] text-white">
        <div className="mx-auto grid max-w-5xl gap-10 px-5 py-16 sm:px-8 md:py-24 lg:grid-cols-[1.05fr_.95fr] lg:items-center">
          <div>
            <p className="text-sm font-semibold text-white/55">What comes back</p>
            <h2 className="mt-3 text-balance font-sans text-3xl font-semibold tracking-[-0.025em] sm:text-4xl">
              A finished explanation you can open, review, and hand to someone else.
            </h2>
            <ul className="mt-7 divide-y divide-white/10 border-y border-white/10">
              {[
                'A polished, responsive HTML page',
                'Diagrams and sources where the material needs them',
                'Narration, captions, and a transcript when you ask for video',
                'A local artifact or private collaborative preview',
              ].map((item) => (
                <li key={item} className="flex gap-3 py-4 text-sm leading-6 text-white/75">
                  <Check className="mt-1 size-4 shrink-0 text-[#f0dc55]" aria-hidden="true" />
                  {item}
                </li>
              ))}
            </ul>
            <p className="mt-5 text-sm leading-6 text-white/50">
              Nothing is published automatically. You decide what happens after the preview.
            </p>
          </div>
          <Image
            src="/showcase/document-video-loop.gif"
            width={900}
            height={506}
            unoptimized
            alt="A document and narrated video created by HTML Docs"
            className="aspect-video w-full rounded-xl object-cover"
          />
        </div>
      </section>

      <section id="examples" className="scroll-mt-20 border-b bg-[#f4f2e8]">
        <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 md:py-24">
          <SectionHeading
            label="Real outputs"
            title="See the kind of explanation your agent can create."
          />
          <div className="mt-10 grid gap-6 lg:grid-cols-3">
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
                <div className="pt-5">
                  <div className="flex items-center justify-between gap-3 text-xs font-semibold text-muted-foreground">
                    <span>{example.eyebrow}</span>
                    <span>{example.mode}</span>
                  </div>
                  <h3 className="mt-3 font-sans text-xl font-semibold tracking-[-0.015em]">
                    {example.title}
                  </h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">{example.body}</p>
                </div>
              </article>
            ))}
          </div>
          <div className="mt-10 text-center">
            <Link
              href="/showcase"
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border bg-background px-5 text-sm font-semibold transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              Explore the showcase <ArrowRight className="size-4" />
            </Link>
          </div>
        </div>
      </section>

      <section className="border-b">
        <div className="mx-auto max-w-4xl px-5 py-16 sm:px-8 md:py-24">
          <SectionHeading label="Good to know" title="A few plain answers before you start." />
          <dl className="mt-10 divide-y border-y">
            {[
              [
                'Do I need to know HTML?',
                'No. Tell your agent what the source is, who it is for, and what they should understand.',
              ],
              [
                'Should I use it for every agent answer?',
                'No. Use it when the result deserves a clear presentation, source grounding, visuals, or a reusable place to live.',
              ],
              [
                'Will it publish the result for me?',
                'No. The automatic workflow stops at a local artifact or private preview, so you stay in control of publishing.',
              ],
            ].map(([question, answer]) => (
              <div key={question} className="grid gap-2 py-6 md:grid-cols-[240px_1fr] md:gap-8">
                <dt className="font-semibold">{question}</dt>
                <dd className="text-sm leading-6 text-muted-foreground">{answer}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section>
        <div className="mx-auto flex max-w-4xl flex-col items-center px-5 py-16 text-center sm:px-8 md:py-24">
          <Video className="size-7 text-muted-foreground" aria-hidden="true" />
          <h2 className="mt-5 text-balance font-sans text-3xl font-semibold tracking-[-0.025em] sm:text-4xl">
            Start with the source. End with something people can understand.
          </h2>
          <p className="mt-4 max-w-xl text-base leading-7 text-muted-foreground">
            Install the skill once, open your source, and ask for the outcome you want.
          </p>
          <a
            href="#install"
            className="mt-7 inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-foreground px-6 text-sm font-semibold text-background transition hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <Terminal className="size-4" /> Install HTML Docs
          </a>
        </div>
      </section>

      <SiteFooter />
    </main>
  )
}
