import Link from 'next/link'
import { ArrowRight, BookOpen, Check, FileUp, ShieldCheck, Sparkles, Terminal } from 'lucide-react'
import { AppNav } from '@/components/app-nav'
import { SiteFooter } from '@/components/site-footer'
import { createPageMetadata } from '@/lib/seo'

export const metadata = createPageMetadata({
  title: 'Create a course — HTML Docs',
  description:
    'Turn a folder, document, website, or research topic into a source-grounded HTML Docs course with lessons, videos, practice, and progress.',
  path: '/courses/create',
  keywords: ['AI course generator', 'source-grounded course creator'],
})

const COURSE_PROMPT =
  'Use $html-docs to turn this source into a private course. Define an observable learner finish line, then create source-grounded lessons with rich pages, explanatory videos, practice, feedback, captions, and progress.'

const STEPS = [
  {
    number: '01',
    title: 'Choose the source',
    body: 'Start with a folder, codebase, document, PDF, website, or research topic. Include the audience and the real capability learners should gain.',
  },
  {
    number: '02',
    title: 'Ask your agent',
    body: 'Use the HTML Docs skill in Codex or Claude Code. The agent researches, structures, writes, builds, and audits the course from the source.',
  },
  {
    number: '03',
    title: 'Review the private preview',
    body: 'Your first version stays private. Check the course map, lesson pages, videos, practice, feedback, citations, and learner finish line.',
  },
  {
    number: '04',
    title: 'Publish when ready',
    body: 'Choose private, unlisted, or public visibility only after the course passes review. Published courses remain editable and versioned.',
  },
] as const

export default function CreateCourseGuidePage() {
  return (
    <main className="min-h-screen bg-background">
      <AppNav />

      <section className="border-b border-border bg-[#11130f] text-white">
        <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 md:py-24">
          <div className="grid gap-10 lg:grid-cols-[1fr_420px] lg:items-end">
            <div>
              <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[.18em] text-[#d8ff45]">
                <Sparkles className="size-4" /> Create a course
              </p>
              <h1 className="mt-5 max-w-4xl font-serif text-5xl font-semibold leading-[.98] tracking-[-.05em] sm:text-6xl">
                Turn source material into a course people can finish.
              </h1>
            </div>
            <p className="leading-7 text-white/60">
              HTML Docs courses combine grounded lesson pages, narrated visual
              explanations, practice, feedback, citations, and progress in one
              learning site.
            </p>
          </div>
        </div>
      </section>

      <section className="border-b border-border">
        <div className="mx-auto max-w-6xl px-5 py-14 sm:px-8 md:py-20">
          <div className="grid gap-px overflow-hidden rounded-2xl border border-border bg-border md:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step) => (
              <article key={step.number} className="bg-background p-6">
                <p className="font-mono text-xs font-bold text-accent">{step.number}</p>
                <h2 className="mt-4 font-serif text-2xl font-semibold">{step.title}</h2>
                <p className="mt-3 text-sm leading-6 text-muted-foreground">{step.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="border-b border-border bg-muted/25">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 sm:px-8 md:py-20 lg:grid-cols-[.85fr_1.15fr]">
          <div>
            <p className="eyebrow">Fastest path</p>
            <h2 className="mt-3 font-serif text-4xl font-semibold tracking-tight">
              Give this prompt to Codex or Claude Code.
            </h2>
            <p className="mt-4 max-w-lg leading-7 text-muted-foreground">
              Attach or point to your source, then add the audience, constraints,
              and desired outcome if you know them. The first result is a private
              preview.
            </p>
            <Link
              href="/agents#install"
              className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-accent hover:text-accent-deep"
            >
              Install the HTML Docs skill <ArrowRight className="size-4" />
            </Link>
          </div>

          <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#11130f] shadow-xl">
            <div className="flex items-center gap-2 border-b border-white/10 px-5 py-3 text-xs font-semibold text-white/50">
              <Terminal className="size-4 text-[#d8ff45]" /> Agent prompt
            </div>
            <p className="p-6 font-mono text-sm leading-7 text-white/80">{COURSE_PROMPT}</p>
          </div>
        </div>
      </section>

      <section className="border-b border-border">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 sm:px-8 md:grid-cols-2 md:py-20">
          <div className="rounded-2xl border border-border bg-card p-7">
            <FileUp className="size-6 text-accent" />
            <h2 className="mt-5 font-serif text-3xl font-semibold">What to bring</h2>
            <ul className="mt-5 space-y-3 text-sm leading-6 text-muted-foreground">
              {[
                'A folder, repository, document, PDF, URL, or research topic',
                'Who the learner is and what they should be able to do',
                'Any time, accessibility, tool, or depth constraints',
              ].map((item) => (
                <li key={item} className="flex gap-3">
                  <Check className="mt-1 size-4 shrink-0 text-accent" /> {item}
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl border border-border bg-card p-7">
            <ShieldCheck className="size-6 text-accent" />
            <h2 className="mt-5 font-serif text-3xl font-semibold">What HTML Docs builds</h2>
            <ul className="mt-5 space-y-3 text-sm leading-6 text-muted-foreground">
              {[
                'A cumulative course map with observable learning outcomes',
                'Detailed lesson pages, explanatory videos, captions, and sources',
                'Diagnostic practice, specific feedback, and progress tracking',
              ].map((item) => (
                <li key={item} className="flex gap-3">
                  <Check className="mt-1 size-4 shrink-0 text-accent" /> {item}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section>
        <div className="mx-auto flex max-w-3xl flex-col items-center px-5 py-16 text-center sm:px-8 md:py-24">
          <BookOpen className="size-7 text-accent" />
          <h2 className="mt-5 font-serif text-4xl font-semibold tracking-tight">
            See what a finished course feels like.
          </h2>
          <p className="mt-4 text-muted-foreground">
            Explore complete courses built from robotics lectures, language-model
            engineering, and inference-company research.
          </p>
          <Link
            href="/showcase"
            className="mt-7 inline-flex items-center gap-2 rounded-lg bg-accent px-5 py-3 text-sm font-bold text-accent-foreground hover:bg-accent-deep"
          >
            Browse course examples <ArrowRight className="size-4" />
          </Link>
        </div>
      </section>

      <SiteFooter />
    </main>
  )
}
