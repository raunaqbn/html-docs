import { ReviewTemplates } from './review-templates'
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
    source: 'CODEBASE → EXPLAINER',
    title: 'Poll a live servo at 50 Hz',
    summary:
      'A coding-interview question becomes a visual lesson about timing contracts, monotonic clocks, pacing without drift, implementation structure, and the tests that prove it works.',
    outcome: 'Codebase evidence · narrated lesson · transcript',
    player: '389ee7443b',
    voice: 'ElevenLabs Brian · measured cue timing',
    project: 'https://github.com/raunaqbn/html-docs-skill',
    color: '#d8ff45',
  },
  {
    number: '02',
    source: 'TECHNICAL QUESTION → DOCUMENT + VIDEO',
    title: 'Extend the estimator to a robot arm',
    summary:
      'The detailed page can hold API shape and edge cases while the video builds the multi-joint mental model: one timestamp, vector positions, elementwise rates, and strict shape checks.',
    outcome: 'Detailed page · live video · worked example',
    player: '7a8246a332',
    voice: 'ElevenLabs Brian · measured cue timing',
    project: 'https://github.com/raunaqbn/html-docs-skill',
    color: '#8fc9ff',
  },
  {
    number: '03',
    source: 'DOCUMENT → EXPLAINER',
    title: 'Measure velocity from a large CSV log',
    summary:
      'A flat interview prompt becomes a streaming data lesson: constant memory, adjacent-row state, invalid-sample handling, deterministic output, and boundary tests.',
    outcome: 'Source grounding · narrated video · captions',
    player: 'bc9d482ae2',
    voice: 'ElevenLabs Brian · measured cue timing',
    project: 'https://github.com/raunaqbn/html-docs-skill',
    color: '#ffb4a2',
  },
] as const

const COURSES = [
  {
    eyebrow: 'ROBOT LEARNING · 12 LESSONS',
    title: 'Robot Learning, Gently',
    summary:
      'Move from the observation–policy–action loop through imitation learning, reinforcement learning, action representations, world models, and VLAs—then put the theory to work in a measured ANIMA-Kiwi build.',
    detail: 'ETH Zürich theory × practical Kiwi capstone',
    href: '/c/f0fbf4203a',
    color: '#d8ff45',
  },
  {
    eyebrow: 'LANGUAGE MODELS · 11 LESSONS',
    title: 'Build an LLM from First Principles',
    summary:
      'Build the stack instead of treating it as a black box: scalar autodiff, language modeling, embeddings, training diagnostics, causal attention, byte-pair tokenization, a decoder-only Transformer, and honest evaluation.',
    detail: 'Python · intermediate · build-first',
    href: '/c/affbf55787',
    color: '#8fc9ff',
  },
  {
    eyebrow: 'COMPANY BUILDING · 7 LESSONS',
    title: 'The Inference Company Founder’s Field Course',
    summary:
      'Choose a defensible wedge, run evidence-seeking customer discovery, build and benchmark a production-shaped serving MVP, model the economics, operate it under load, and earn the right to pursue custom silicon.',
    detail: 'Advanced · technical founders and infrastructure leaders',
    href: '/c/3bcab5803e',
    color: '#ffb4a2',
  },
  {
    eyebrow: 'WORLD MODELS · 7 LESSONS',
    title: 'World Models: Prediction, Planning, and Physical AI',
    summary:
      'Trace the predictive loop from latent state and imagined rollouts through Dreamer, MuZero, JEPA, planning, physical AI, and VLAs—then build an evaluation matrix that separates useful capability from hype.',
    detail: 'Advanced · AI engineers · source-grounded',
    href: '/c/c792b2cb99',
    color: '#c9b6ff',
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
        <div className="mx-auto max-w-[1240px] px-5 py-10 sm:px-8 md:py-14">
          <div className="grid gap-10 lg:grid-cols-[1fr_420px] lg:items-end">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-[#d8ff45]/25 bg-[#d8ff45]/10 px-3 py-1.5 text-xs font-bold uppercase tracking-[.18em] text-[#d8ff45]">
                <Sparkles className="size-3.5" />
                webdocs showcase
              </div>
              <h1 className="mt-6 max-w-3xl font-sans text-[clamp(2.25rem,5vw,3rem)] font-semibold leading-[1.04] tracking-[-0.035em]">
                Review templates and real examples.
              </h1>
            </div>
            <div>
              <p className="text-base leading-7 text-white/60">
                Start with a prompt, or explore published work including a servo code walkthrough and the Robot Learning, Gently course.
              </p>
              <Link
                href="#examples"
                className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[#d8ff45] px-5 py-3 text-sm font-bold text-[#11130f] hover:bg-[#e5ff7c]"
              >
                See the examples <ArrowRight className="size-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      <ReviewTemplates />

      {FEATURED.map((example, index) => (
        <section
          key={example.number}
          id={index === 0 ? 'examples' : undefined}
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
                <p className="mt-3 inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold text-foreground/65">
                  <AudioWaveform className="size-3.5 text-accent" />
                  {example.voice}
                </p>
                <a
                  href={example.project}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-7 inline-flex items-center gap-2 rounded-lg border bg-background px-4 py-2.5 text-sm font-semibold hover:bg-muted"
                >
                  <Github className="size-4" /> Inspect the open engine
                </a>
              </div>
              <div className="space-y-5">
                <div className="overflow-hidden rounded-2xl border bg-black shadow-xl">
                  <div className="flex items-center justify-between border-b border-white/10 px-4 py-3 text-[10px] font-bold uppercase tracking-[.15em] text-white/45">
                    <span>Live HTML Player · turn sound on</span>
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

      <section className="border-b bg-[#11130f] text-white">
        <div className="mx-auto max-w-[1240px] px-5 py-14 sm:px-8 md:py-20">
          <div className="grid gap-6 md:grid-cols-[.8fr_1.2fr] md:items-end">
            <div>
              <p className="text-xs font-bold uppercase tracking-[.18em] text-[#d8ff45]">
                Complete learning courses
              </p>
              <h2 className="mt-4 font-serif text-4xl font-semibold tracking-tight sm:text-5xl">
                Learn by building the real thing.
              </h2>
            </div>
            <p className="max-w-2xl leading-7 text-white/60 md:justify-self-end">
              Each course combines source-grounded lessons, narrated explanations,
              practice, feedback, and a concrete finish line—not a playlist of
              disconnected content.
            </p>
          </div>

          <div className="mt-10 grid gap-5 md:grid-cols-2">
            {COURSES.map((course) => (
              <a
                key={course.href}
                href={course.href}
                className="group flex min-h-[340px] flex-col rounded-2xl border border-white/12 bg-white/[.045] p-6 transition hover:-translate-y-1 hover:border-white/25 hover:bg-white/[.075]"
              >
                <span
                  className="text-xs font-bold uppercase tracking-[.16em]"
                  style={{ color: course.color }}
                >
                  {course.eyebrow}
                </span>
                <h3 className="mt-5 font-serif text-3xl font-semibold leading-[1.05] tracking-tight">
                  {course.title}
                </h3>
                <p className="mt-5 text-sm leading-6 text-white/60">{course.summary}</p>
                <div className="mt-auto pt-8">
                  <p className="text-xs font-semibold text-white/40">{course.detail}</p>
                  <span className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-white">
                    Open the course
                    <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
                  </span>
                </div>
              </a>
            ))}
          </div>
        </div>
      </section>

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
