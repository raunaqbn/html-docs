import Image from 'next/image'
import Link from 'next/link'
import {
  ArrowRight,
  AudioWaveform,
  Captions,
  Code2,
  FileJson2,
  FileText,
  Github,
  GraduationCap,
  Layers3,
  Play,
  ScanSearch,
  Sparkles,
} from 'lucide-react'
import { AppNav } from '@/components/app-nav'
import { SiteFooter } from '@/components/site-footer'

const FEATURED = [
  {
    number: '01',
    source: 'CODEBASE → COURSE',
    title: 'How deterministic HTML video works',
    summary:
      'A source-grounded engineering course that turns the renderer itself into architecture lessons, live diagrams, narrated videos, transcripts, checks, and an inspectable Studio project.',
    outcome: '6 lessons · course site · 6 videos',
    gif: '/showcase/code-course-loop.gif',
    player: 'ffb067e58a',
    project:
      'https://github.com/raunaqbn/html-docs-skill/tree/main/examples/deterministic-html-video-course',
    color: '#d8ff45',
  },
  {
    number: '02',
    source: 'WEBSITE → DOCUMENT + VIDEO',
    title: 'Inside the browser rendering pipeline',
    summary:
      'A rich standards-backed reference paired with a visual explainer. The page preserves implementation detail; the video builds the causal pipeline one stage at a time.',
    outcome: 'Document · live video · cited sources',
    gif: '/showcase/document-video-loop.gif',
    player: '3653e9c0a7',
    project:
      'https://github.com/raunaqbn/html-docs-skill/tree/main/examples/browser-rendering-pipeline',
    color: '#8fc9ff',
  },
  {
    number: '03',
    source: 'RESEARCH TOPIC → COURSE',
    title: 'How attention routes information',
    summary:
      'Primary papers become an equation construction, token-routing model, worked example, explanatory narration, active-word captions, and grounded knowledge checks.',
    outcome: 'Primary sources · 4 lessons · transcript',
    gif: '/showcase/math-explainer-loop.gif',
    player: '2dc7697694',
    project:
      'https://github.com/raunaqbn/html-docs-skill/tree/main/examples/attention-routing-course',
    color: '#ffb4a2',
  },
] as const

const ARTIFACTS = [
  [FileText, 'Lesson page', 'Responsive HTML, detailed prose, diagrams, citations'],
  [Play, 'Live composition', 'Deterministic HTML scenes with audio-master seeking'],
  [Captions, 'Caption tracks', 'Editable HTML captions, WebVTT, and SRT'],
  [AudioWaveform, 'Audio manifest', 'Segments, final word timing, waveform, pronunciation'],
  [ScanSearch, 'Quality report', 'Cue contact sheets, repeated seeks, visual findings'],
  [FileJson2, 'Project bundle', 'Portable source, storyboard, scenes, evidence, versions'],
] as const

export function ShowcaseContent() {
  return (
    <main className="min-h-screen bg-background">
      <AppNav />

      <section className="overflow-hidden border-b bg-[#11130f] text-white">
        <div className="mx-auto max-w-[1240px] px-5 py-16 sm:px-8 md:py-24">
          <div className="grid gap-10 lg:grid-cols-[1fr_420px] lg:items-end">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-[#d8ff45]/25 bg-[#d8ff45]/10 px-3 py-1.5 text-xs font-bold uppercase tracking-[.18em] text-[#d8ff45]">
                <Sparkles className="size-3.5" />
                Made entirely with HTML Docs
              </div>
              <h1 className="mt-6 max-w-4xl font-serif text-5xl font-semibold leading-[.98] tracking-[-.055em] sm:text-6xl lg:text-7xl">
                Boring source material, rebuilt for understanding.
              </h1>
            </div>
            <div>
              <p className="text-base leading-7 text-white/60">
                These are real engine outputs: live HTML scenes, final narration,
                captions, transcripts, source evidence, MP4 fallbacks, and
                editable project bundles.
              </p>
              <Link
                href="/agents"
                className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[#d8ff45] px-5 py-3 text-sm font-bold text-[#11130f] hover:bg-[#e5ff7c]"
              >
                Make one with your agent <ArrowRight className="size-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {FEATURED.map((example, index) => (
        <section
          key={example.number}
          className={`border-b ${index % 2 === 1 ? 'bg-[#f4f2e8]' : 'bg-background'}`}
        >
          <div className="mx-auto max-w-[1240px] px-5 py-14 sm:px-8 md:py-24">
            <div className="grid gap-10 lg:grid-cols-[.78fr_1.22fr] lg:items-start">
              <div className="lg:sticky lg:top-24">
                <p className="font-mono text-xs font-bold" style={{ color: example.color }}>
                  {example.number} / {example.source}
                </p>
                <h2 className="mt-4 font-serif text-4xl font-semibold leading-[1.03] tracking-tight sm:text-5xl">
                  {example.title}
                </h2>
                <p className="mt-5 max-w-lg leading-7 text-muted-foreground">
                  {example.summary}
                </p>
                <p className="mt-5 text-xs font-bold uppercase tracking-[.16em] text-foreground/55">
                  {example.outcome}
                </p>
                <a
                  href={example.project}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-7 inline-flex items-center gap-2 rounded-lg border bg-background px-4 py-2.5 text-sm font-semibold hover:bg-muted"
                >
                  <Github className="size-4" /> Open the reproduction brief
                </a>
              </div>
              <div className="space-y-5">
                <div className="overflow-hidden rounded-2xl border bg-black shadow-xl">
                  <div className="flex items-center justify-between border-b border-white/10 px-4 py-3 text-[10px] font-bold uppercase tracking-[.15em] text-white/45">
                    <span>Live HTML Player · engine field test</span>
                    <span className="flex items-center gap-1.5 text-[#d8ff45]">
                      <span className="size-1.5 rounded-full bg-[#d8ff45]" /> deterministic
                    </span>
                  </div>
                  <iframe
                    title={`${example.title} live HTML video`}
                    src={`/v/${example.player}?embed=1`}
                    loading="lazy"
                    allow="fullscreen"
                    className="aspect-video w-full border-0 bg-black"
                  />
                </div>
                <div className="overflow-hidden rounded-2xl border bg-card">
                  <div className="flex items-center justify-between border-b px-4 py-3 text-[10px] font-bold uppercase tracking-[.15em] text-muted-foreground">
                    <span>Rendered visual-language excerpt</span>
                    <span>MP4 → GIF</span>
                  </div>
                  <Image
                    src={example.gif}
                    width={1080}
                    height={608}
                    unoptimized
                    alt={`Rendered excerpt from ${example.title}`}
                    className="aspect-video w-full object-cover"
                  />
                </div>
                <div className="grid gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-4">
                  {['Storyboard', 'Transcript', 'Sources', 'Studio'].map((label) => (
                    <div key={label} className="bg-background px-4 py-3 text-center text-xs font-semibold">
                      {label}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>
      ))}

      <section className="border-b">
        <div className="mx-auto max-w-[1240px] px-5 py-14 sm:px-8 md:py-20">
          <div className="max-w-3xl">
            <p className="eyebrow">What ships with every project</p>
            <h2 className="mt-3 font-serif text-4xl font-semibold tracking-tight sm:text-5xl">
              The final video is only one artifact.
            </h2>
            <p className="mt-4 text-muted-foreground">
              Reproduce it, inspect it, edit it, render it elsewhere, or hand an
              exact scene selection back to Codex or Claude.
            </p>
          </div>
          <div className="mt-8 grid gap-px overflow-hidden rounded-2xl border bg-border sm:grid-cols-2 lg:grid-cols-3">
            {ARTIFACTS.map(([Icon, title, body]) => (
              <article key={title} className="bg-background p-6">
                <Icon className="size-5 text-accent" />
                <h3 className="mt-4 font-semibold">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="border-b bg-[#11130f] text-white">
        <div className="mx-auto grid max-w-[1240px] gap-10 px-5 py-14 sm:px-8 md:py-20 lg:grid-cols-[.9fr_1.1fr] lg:items-center">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.18em] text-[#d8ff45]">
              Guided Studio
            </p>
            <h2 className="mt-4 font-serif text-4xl font-semibold tracking-tight sm:text-5xl">
              Edit the teaching, not a pile of anonymous layers.
            </h2>
            <p className="mt-4 max-w-xl leading-7 text-white/60">
              Select a semantic element at an exact timestamp, inspect its
              evidence and spoken cue, adjust structured properties, or attach
              “make this clearer” for your local agent to resolve.
            </p>
          </div>
          <div className="grid gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 sm:grid-cols-2">
            {[
              [Layers3, 'Scene timeline', 'Posters, transitions, chapters, and reorder'],
              [AudioWaveform, 'Narration lanes', 'Waveform, cues, captions, and active words'],
              [Code2, 'Semantic selection', 'Stable data-html-video-id targets'],
              [GraduationCap, 'Evidence-aware', 'Teaching job, sources, comments, versions'],
            ].map(([Icon, title, body]) => {
              const StudioIcon = Icon as typeof Layers3
              return (
                <div key={String(title)} className="bg-[#11130f] p-6">
                  <StudioIcon className="size-5 text-[#d8ff45]" />
                  <h3 className="mt-4 font-semibold">{String(title)}</h3>
                  <p className="mt-2 text-sm leading-6 text-white/55">{String(body)}</p>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      <section className="border-b">
        <div className="mx-auto flex max-w-4xl flex-col items-center px-5 py-16 text-center sm:px-8 md:py-24">
          <h2 className="font-serif text-4xl font-semibold tracking-tight sm:text-5xl">
            Your source is already enough.
          </h2>
          <p className="mt-4 max-w-2xl text-muted-foreground">
            Install one skill, point an agent at the material, and ask for a
            document, video, the combination, or a complete course.
          </p>
          <div className="mt-7 flex flex-col gap-3 sm:flex-row">
            <Link href="/agents#install" className="inline-flex items-center justify-center gap-2 rounded-lg bg-accent px-5 py-3 text-sm font-bold text-accent-foreground hover:bg-accent-deep">
              Install the skill <ArrowRight className="size-4" />
            </Link>
            <a
              href="https://github.com/raunaqbn/html-docs-skill"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-lg border px-5 py-3 text-sm font-semibold hover:bg-muted"
            >
              <Github className="size-4" /> Open source
            </a>
          </div>
        </div>
      </section>

      <SiteFooter />
    </main>
  )
}
