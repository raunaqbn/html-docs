import Link from 'next/link'
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  FileCode2,
  MessageSquareText,
  RefreshCcw,
} from 'lucide-react'
import { AppNav } from '@/components/app-nav'
import { SiteFooter } from '@/components/site-footer'
import { JsonLd } from '@/components/seo/json-ld'
import { SITE_URL, createPageMetadata } from '@/lib/seo'

export const metadata = createPageMetadata({
  title: 'How Utkrusht Uses HTML Docs — Customer Story',
  description:
    'How technical assessment company Utkrusht uses HTML Docs to turn complex work into clear, reviewable, and revisable HTML artifacts.',
  path: '/customers/utkrusht',
  keywords: ['HTML collaboration customer story', 'technical review workflow'],
  type: 'article',
})

export const revalidate = 3600

const workflow = [
  {
    icon: FileCode2,
    title: 'Keep the full artifact',
    body: 'Detailed technical content, structured sections, tables, and interactive HTML stay in the form reviewers will actually use.',
  },
  {
    icon: MessageSquareText,
    title: 'Collect feedback in context',
    body: 'Questions and corrections sit beside the relevant region instead of becoming detached screenshots and chat threads.',
  },
  {
    icon: RefreshCcw,
    title: 'Revise one current link',
    body: 'The page keeps moving forward while version history preserves the decisions that shaped it.',
  },
]

export default function UtkrushtCustomerStoryPage() {
  return (
    <main className="min-h-screen bg-background">
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'Article',
          headline: 'How Utkrusht Uses HTML Docs',
          description:
            'How technical assessment company Utkrusht turns complex work into clear, reviewable, and revisable HTML artifacts.',
          mainEntityOfPage: `${SITE_URL}/customers/utkrusht`,
          datePublished: '2026-07-29',
          dateModified: '2026-07-30',
          author: { '@type': 'Organization', name: 'HTML Docs', url: SITE_URL },
          publisher: { '@type': 'Organization', name: 'HTML Docs', url: SITE_URL },
        }}
      />
      <AppNav active="customers" />

      <article>
        <header className="border-b border-border">
          <div className="mx-auto max-w-5xl px-6 py-12 sm:px-8 lg:py-20">
            <Link
              href="/customers"
              className="inline-flex items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="size-4" />
              Customer stories
            </Link>
            <div className="mt-10 flex items-center gap-3">
              <span className="flex size-12 items-center justify-center rounded-xl bg-[#111827] font-serif text-2xl font-semibold text-white">
                U
              </span>
              <div>
                <p className="text-lg font-semibold">Utkrusht</p>
                <a
                  href="https://utkrusht.ai/"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
                >
                  utkrusht.ai
                  <ExternalLink className="size-3.5" />
                </a>
              </div>
            </div>
            <p className="mt-10 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Customer story · Technical assessment
            </p>
            <h1 className="mt-4 max-w-3xl font-sans text-[clamp(2.25rem,5vw,3rem)] font-semibold leading-[1.04] tracking-[-0.035em]">
              3 simple ways Utkrusht keeps technical reviews clear.
            </h1>
            <p className="mt-6 max-w-3xl text-xl leading-8 text-muted-foreground">
              A living HTML artifact gives the company one place to present the work,
              gather precise input, and improve the next version without losing context.
            </p>
          </div>
        </header>

        <section className="border-b border-border bg-card">
          <div className="mx-auto grid max-w-5xl gap-10 px-6 py-14 sm:px-8 lg:grid-cols-[0.75fr_1.25fr] lg:py-20">
            <div>
              <p className="eyebrow">About Utkrusht</p>
              <h2 className="mt-3 font-serif text-3xl font-semibold tracking-[-0.025em]">
                Real work needs more than a static summary.
              </h2>
            </div>
            <div className="space-y-6 text-[1.05rem] leading-8 text-foreground/85">
              <p>
                Utkrusht is a technical assessment platform built around a direct idea:
                evaluate how candidates solve real problems in live production
                environments. Its product has to communicate tasks, environments,
                evaluation signals, and the reasoning behind a recommendation.
              </p>
              <p>
                That kind of work is structured and visual. Flattening it into a
                screenshot removes detail. Passing raw files around creates version
                confusion. Separating the explanation from the rendered artifact makes
                feedback less precise.
              </p>
              <p>
                HTML Docs gives Utkrusht a practical middle layer: the fidelity of a web
                page with the review behavior of a collaborative document.
              </p>
            </div>
          </div>
        </section>

        <section className="border-b border-border">
          <div className="mx-auto max-w-5xl px-6 py-16 sm:px-8 lg:py-20">
            <div className="max-w-3xl">
              <p className="eyebrow">The workflow</p>
              <h2 className="mt-3 font-serif text-4xl font-semibold tracking-[-0.03em]">
                One artifact from first draft to company review.
              </h2>
              <p className="mt-5 text-base leading-7 text-muted-foreground">
                The value is not simply hosting the HTML. It is keeping the content,
                conversation, and revision history connected.
              </p>
            </div>
            <div className="mt-10 grid gap-5 md:grid-cols-3">
              {workflow.map((item, index) => (
                <div key={item.title} className="rounded-xl border border-border bg-card p-6">
                  <div className="flex items-center justify-between">
                    <span className="flex size-10 items-center justify-center rounded-lg bg-accent-soft">
                      <item.icon className="size-5" />
                    </span>
                    <span className="font-mono text-xs text-muted-foreground">
                      0{index + 1}
                    </span>
                  </div>
                  <h3 className="mt-6 font-sans text-lg font-semibold">{item.title}</h3>
                  <p className="mt-3 text-sm leading-6 text-muted-foreground">{item.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="border-b border-border bg-[#20201d] text-[#f4f2e8]">
          <div className="mx-auto grid max-w-5xl gap-10 px-6 py-16 sm:px-8 lg:grid-cols-[1fr_1fr] lg:items-center lg:py-20">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#f0dc55]">
                What changes
              </p>
              <h2 className="mt-4 font-serif text-4xl font-semibold leading-tight tracking-[-0.03em]">
                Reviewers see the work, not a proxy for the work.
              </h2>
              <p className="mt-5 text-base leading-7 text-white/60">
                The page stays interactive and readable while the discussion stays
                anchored to the exact details under review.
              </p>
            </div>
            <div className="space-y-3">
              {[
                'A single current link replaces scattered exports.',
                'Structured sections make dense technical content easier to scan.',
                'Comments identify the exact claim or component that needs attention.',
                'New versions move the work forward without erasing its history.',
              ].map((benefit) => (
                <div
                  key={benefit}
                  className="flex gap-3 rounded-lg border border-white/10 bg-white/[0.04] p-4"
                >
                  <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-[#f0dc55]" />
                  <p className="text-sm leading-6 text-white/75">{benefit}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section>
          <div className="mx-auto max-w-5xl px-6 py-16 sm:px-8 lg:py-20">
            <div className="rounded-2xl bg-accent-soft p-7 sm:p-10">
              <p className="eyebrow">The broader lesson</p>
              <h2 className="mt-3 max-w-3xl font-serif text-3xl font-semibold tracking-[-0.025em] sm:text-4xl">
                If the artifact matters, make the review experience part of the artifact.
              </h2>
              <p className="mt-5 max-w-3xl text-base leading-7 text-foreground/70">
                Utkrusht&apos;s work is a useful example for any company producing complex
                technical output. Keep the page high fidelity, give every reviewer a
                clear place to respond, and let the next revision build on the same
                shared context.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link
                  href="/create"
                  className="inline-flex items-center gap-2 rounded-lg bg-accent px-5 py-3 text-sm font-semibold text-accent-foreground"
                >
                  Publish your first page
                  <ArrowRight className="size-4" />
                </Link>
                <a
                  href="https://utkrusht.ai/"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 rounded-lg border border-foreground/15 bg-background px-5 py-3 text-sm font-semibold"
                >
                  Visit Utkrusht
                  <ExternalLink className="size-4" />
                </a>
              </div>
            </div>
          </div>
        </section>
      </article>

      <SiteFooter />
    </main>
  )
}
