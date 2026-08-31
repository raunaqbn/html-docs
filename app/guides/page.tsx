import Link from 'next/link'
import { ArrowRight, BookOpen, Download, MessageSquare, Terminal } from 'lucide-react'
import { AppNav } from '@/components/app-nav'
import { SiteFooter } from '@/components/site-footer'
import { JsonLd } from '@/components/seo/json-ld'
import { SEO_GUIDES } from '@/lib/seo-guides'
import { SITE_URL, createPageMetadata } from '@/lib/seo'

const title = 'AI HTML Publishing and Review Guides | HTML Docs'
const description =
  'Practical guides for hosting, sharing, reviewing, and revising AI-generated HTML from Claude, Codex, ChatGPT, Cursor, and the command line.'

export const metadata = createPageMetadata({
  title,
  description,
  path: '/guides',
  keywords: ['AI HTML guides', 'HTML publishing guides', 'AI artifact review'],
})

export const revalidate = 86400

export default function GuidesPage() {
  return (
    <main className="min-h-screen bg-background">
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: title,
          description,
          url: `${SITE_URL}/guides`,
          hasPart: [
            {
              '@type': 'Article',
              position: 1,
              headline: 'HTML Artifact Collaboration Checklist 2026',
              url: `${SITE_URL}/guides/html-artifact-collaboration-checklist`,
            },
            {
              '@type': 'Dataset',
              position: 2,
              name: 'Open HTML Artifact Sharing Benchmark Protocol 2026',
              url: `${SITE_URL}/guides/html-artifact-sharing-benchmark`,
            },
            {
              '@type': 'Dataset',
              position: 3,
              name: 'Open HTML Artifact Examples Pack 2026',
              url: `${SITE_URL}/guides/html-artifact-examples-pack`,
            },
            ...SEO_GUIDES.map((guide, index) => ({
              '@type': 'Article',
              position: index + 4,
              headline: guide.heading,
              url: `${SITE_URL}/guides/${guide.slug}`,
            })),
          ],
        }}
      />
      <AppNav />
      <section className="border-b border-border bg-[#11130f] text-white">
        <div className="mx-auto max-w-6xl px-6 py-16 sm:px-8 md:py-24">
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[.18em] text-[#d8ff45]">
            <BookOpen className="size-4" aria-hidden="true" />
            Practical guides
          </p>
          <h1 className="mt-5 max-w-3xl font-sans text-[clamp(2.25rem,5vw,3rem)] font-semibold leading-[1.04] tracking-[-0.035em]">
            Publish the artifact. Keep the review loop.
          </h1>
          <p className="mt-6 max-w-2xl text-lg leading-8 text-white/65">
            Clear, workflow-first answers for turning AI-generated HTML into a
            live page people can review—and an agent can revise.
          </p>
        </div>
      </section>

      <section className="border-b border-border">
        <div className="mx-auto grid max-w-6xl gap-5 px-6 py-14 sm:px-8 md:grid-cols-2 lg:grid-cols-3 md:py-20">
          <article className="flex flex-col rounded-2xl border border-accent/40 bg-[#f4f2e8] p-6 shadow-sm">
            <p className="text-xs font-bold uppercase tracking-[.15em] text-accent">
              Open benchmark protocol
            </p>
            <h2 className="mt-3 font-serif text-2xl font-semibold leading-tight">
              <Link href="/guides/html-artifact-sharing-benchmark" className="hover:text-accent">
                Test ten parts of an HTML artifact handoff
              </Link>
            </h2>
            <p className="mt-3 flex-1 text-sm leading-6 text-muted-foreground">
              A vendor-neutral protocol and blank evidence scorecard for publishing, review, recovery, automation, access, portability, setup time, and price transparency.
            </p>
            <Link href="/guides/html-artifact-sharing-benchmark" className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-accent hover:text-accent-deep">
              Open the benchmark <Download className="size-4" aria-hidden="true" />
            </Link>
          </article>
          <article className="flex flex-col rounded-2xl border border-accent/40 bg-[#f4f2e8] p-6 shadow-sm">
            <p className="text-xs font-bold uppercase tracking-[.15em] text-accent">
              Open research checklist
            </p>
            <h2 className="mt-3 font-serif text-2xl font-semibold leading-tight">
              <Link
                href="/guides/html-artifact-collaboration-checklist"
                className="hover:text-accent"
              >
                HTML Artifact Collaboration Checklist 2026
              </Link>
            </h2>
            <p className="mt-3 flex-1 text-sm leading-6 text-muted-foreground">
              Thirteen reproducible checks for artifact access, review, versions,
              agent continuity, discovery, accessibility, and security—with a
              downloadable CSV and citation text.
            </p>
            <Link
              href="/guides/html-artifact-collaboration-checklist"
              className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-accent hover:text-accent-deep"
            >
              Open the checklist <Download className="size-4" aria-hidden="true" />
            </Link>
          </article>
          <article className="flex flex-col rounded-2xl border border-accent/40 bg-[#f4f2e8] p-6 shadow-sm">
            <p className="text-xs font-bold uppercase tracking-[.15em] text-accent">
              Open examples pack
            </p>
            <h2 className="mt-3 font-serif text-2xl font-semibold leading-tight">
              <Link href="/guides/html-artifact-examples-pack" className="hover:text-accent">
                Five inspectable HTML artifact revisions
              </Link>
            </h2>
            <p className="mt-3 flex-1 text-sm leading-6 text-muted-foreground">
              Download source files, open revised results, and inspect the exact review prompt and change summary for five common team artifacts.
            </p>
            <Link
              href="/guides/html-artifact-examples-pack"
              className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-accent hover:text-accent-deep"
            >
              Open the examples <Download className="size-4" aria-hidden="true" />
            </Link>
          </article>
          {SEO_GUIDES.map((guide) => (
            <article
              key={guide.slug}
              className="flex flex-col rounded-2xl border border-border bg-card p-6 shadow-sm"
            >
              <p className="text-xs font-bold uppercase tracking-[.15em] text-accent">
                {guide.eyebrow}
              </p>
              <h2 className="mt-3 font-serif text-2xl font-semibold leading-tight">
                <Link href={`/guides/${guide.slug}`} className="hover:text-accent">
                  {guide.heading}
                </Link>
              </h2>
              <p className="mt-3 flex-1 text-sm leading-6 text-muted-foreground">
                {guide.intro}
              </p>
              <Link
                href={`/guides/${guide.slug}`}
                className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-accent hover:text-accent-deep"
              >
                Read the guide <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </article>
          ))}
        </div>
      </section>

      <section className="border-b border-border bg-muted/30">
        <div className="mx-auto grid max-w-6xl gap-6 px-6 py-12 sm:px-8 md:grid-cols-2">
          <div className="rounded-2xl border border-border bg-background p-6">
            <Terminal className="size-5 text-accent" aria-hidden="true" />
            <h2 className="mt-4 font-serif text-2xl font-semibold">
              Ready to create review documents with your agent?
            </h2>
            <code className="mt-4 block overflow-x-auto rounded-lg bg-[#11130f] p-4 text-sm text-[#d8ff45]">
              npx @html-docs/cli install
            </code>
            <Link href="/developers" className="mt-4 inline-flex text-sm font-semibold text-accent">
              Read the CLI and API reference →
            </Link>
          </div>
          <div className="rounded-2xl border border-border bg-background p-6">
            <MessageSquare className="size-5 text-accent" aria-hidden="true" />
            <h2 className="mt-4 font-serif text-2xl font-semibold">
              Want to see the review workflow?
            </h2>
            <p className="mt-3 text-sm leading-6 text-muted-foreground">
              Open the guided product tour to see inline comments, live
              collaboration, editing, and publishing before you create an account.
            </p>
            <Link href="/learn" className="mt-4 inline-flex text-sm font-semibold text-accent">
              Try the guided tour →
            </Link>
          </div>
        </div>
      </section>
      <SiteFooter />
    </main>
  )
}
