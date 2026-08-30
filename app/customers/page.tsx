import Link from 'next/link'
import { ArrowRight, Building2, FileCheck2, MessageSquareText, RefreshCw } from 'lucide-react'
import { AppNav } from '@/components/app-nav'
import { SiteFooter } from '@/components/site-footer'
import { createPageMetadata } from '@/lib/seo'

export const metadata = createPageMetadata({
  title: 'Customer Stories — HTML Docs',
  description:
    'See how teams use HTML Docs to turn complex HTML artifacts into clear, reviewable pages that keep improving.',
  path: '/customers',
  keywords: ['HTML Docs customer stories', 'AI artifact review examples'],
})

export const revalidate = 3600

export default function CustomersPage() {
  return (
    <main className="min-h-screen bg-background">
      <AppNav active="customers" />

      <section className="border-b border-border">
        <div className="mx-auto max-w-6xl px-6 py-16 sm:px-8 lg:py-24">
          <div className="max-w-4xl">
            <div className="inline-flex items-center gap-2 rounded-full bg-accent-soft px-3 py-1.5 text-xs font-semibold">
              <Building2 className="size-3.5" />
              Customer stories
            </div>
            <h1 className="mt-6 max-w-3xl font-sans text-[clamp(2.25rem,5vw,3rem)] font-semibold leading-[1.04] tracking-[-0.035em]">
              3 simple steps from complex work to clear review.
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-8 text-muted-foreground">
              See how AI-forward teams turn detailed product thinking and technical
              artifacts into pages their companies can review, discuss, and keep current.
            </p>
          </div>
        </div>
      </section>

      <section className="border-b border-border bg-card">
        <div className="mx-auto max-w-6xl px-6 py-16 sm:px-8 lg:py-20">
          <article className="grid overflow-hidden rounded-2xl border border-border bg-background lg:grid-cols-[0.95fr_1.05fr]">
            <div className="flex flex-col justify-between p-7 sm:p-10 lg:p-12">
              <div>
                <div className="flex items-center gap-3">
                  <span className="flex size-11 items-center justify-center rounded-xl bg-[#111827] font-serif text-xl font-semibold text-white">
                    U
                  </span>
                  <div>
                    <p className="text-lg font-semibold">Utkrusht</p>
                    <p className="text-sm text-muted-foreground">
                      Technical assessment platform
                    </p>
                  </div>
                </div>
                <p className="mt-10 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  Featured story
                </p>
                <h2 className="mt-3 font-serif text-4xl font-semibold leading-tight tracking-[-0.03em]">
                  Turning complex technical work into a page every team can follow.
                </h2>
                <p className="mt-5 text-base leading-7 text-muted-foreground">
                  Utkrusht uses HTML Docs to package detailed, evolving work as a
                  durable review experience—without flattening it into screenshots
                  or scattering feedback across tools.
                </p>
              </div>
              <Link
                href="/customers/utkrusht"
                className="mt-9 inline-flex items-center gap-2 text-sm font-semibold"
              >
                Read the Utkrusht story
                <ArrowRight className="size-4" />
              </Link>
            </div>

            <div className="bg-[#20201d] p-6 text-[#f4f2e8] sm:p-10 lg:p-12">
              <div className="rounded-xl border border-white/10 bg-white/[0.04] p-5">
                <div className="flex items-center justify-between border-b border-white/10 pb-4">
                  <div>
                    <p className="text-sm font-semibold">Technical assessment brief</p>
                    <p className="mt-1 text-xs text-white/45">Current review version</p>
                  </div>
                  <span className="rounded-full bg-[#f0dc55] px-2.5 py-1 text-[11px] font-semibold text-[#151513]">
                    Ready for review
                  </span>
                </div>
                <div className="mt-5 space-y-3">
                  {[
                    ['01', 'Hiring problem and role context'],
                    ['02', 'Real-world task design'],
                    ['03', 'Evaluation signals and tradeoffs'],
                    ['04', 'Review notes and next revision'],
                  ].map(([number, label]) => (
                    <div key={label} className="flex items-center gap-3 rounded-lg bg-white/[0.04] p-3.5">
                      <span className="font-mono text-xs text-[#f0dc55]">{number}</span>
                      <span className="text-sm">{label}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="mt-5 grid gap-3 sm:grid-cols-3">
                {[
                  [FileCheck2, 'One current artifact'],
                  [MessageSquareText, 'Feedback in context'],
                  [RefreshCw, 'Clear revision loop'],
                ].map(([Icon, label]) => {
                  const StoryIcon = Icon as typeof FileCheck2
                  return (
                    <div key={label as string} className="rounded-lg border border-white/10 p-3">
                      <StoryIcon className="size-4 text-[#f0dc55]" />
                      <p className="mt-2 text-xs leading-5 text-white/65">{label as string}</p>
                    </div>
                  )
                })}
              </div>
            </div>
          </article>
        </div>
      </section>

      <section>
        <div className="mx-auto grid max-w-6xl gap-10 px-6 py-16 sm:px-8 lg:grid-cols-[0.8fr_1.2fr] lg:py-20">
          <div>
            <p className="eyebrow">A shared pattern</p>
            <h2 className="mt-3 font-serif text-3xl font-semibold tracking-[-0.025em] sm:text-4xl">
              From useful output to useful review.
            </h2>
          </div>
          <div className="grid gap-8 sm:grid-cols-3">
            {[
              ['Publish', 'Turn the working HTML into a durable page without setting up another project.'],
              ['Review', 'Keep comments beside the exact content or component they refer to.'],
              ['Revise', 'Apply feedback to the same artifact and preserve the decision history.'],
            ].map(([title, body], index) => (
              <div key={title} className="border-t border-border pt-5">
                <span className="font-mono text-xs text-muted-foreground">0{index + 1}</span>
                <h3 className="mt-3 font-sans text-base font-semibold">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <SiteFooter />
    </main>
  )
}
