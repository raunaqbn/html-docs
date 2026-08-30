import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowRight, Check, Terminal } from 'lucide-react'
import { AppNav } from '@/components/app-nav'
import { SiteFooter } from '@/components/site-footer'
import { JsonLd } from '@/components/seo/json-ld'
import { SEO_GUIDES, getSeoGuide } from '@/lib/seo-guides'
import { SITE_NAME, SITE_URL, createPageMetadata } from '@/lib/seo'

export const revalidate = 86400
export const dynamicParams = false

export function generateStaticParams() {
  return SEO_GUIDES.map(({ slug }) => ({ slug }))
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await params
  const guide = getSeoGuide(slug)
  if (!guide) return {}
  return createPageMetadata({
    title: guide.metaTitle,
    description: guide.metaDescription,
    path: `/guides/${guide.slug}`,
    keywords: [guide.keyword],
    type: 'article',
  })
}

export default async function GuidePage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const guide = getSeoGuide(slug)
  if (!guide) notFound()

  const related = guide.related
    .map((relatedSlug) => getSeoGuide(relatedSlug))
    .filter((item) => item !== undefined)

  return (
    <main className="min-h-screen bg-background">
      <JsonLd
        data={[
          {
            '@context': 'https://schema.org',
            '@type': 'Article',
            headline: guide.heading,
            description: guide.metaDescription,
            mainEntityOfPage: `${SITE_URL}/guides/${guide.slug}`,
            author: { '@type': 'Organization', name: SITE_NAME, url: SITE_URL },
            publisher: { '@type': 'Organization', name: SITE_NAME, url: SITE_URL },
            datePublished: '2026-07-30',
            dateModified: '2026-07-30',
            inLanguage: 'en-US',
          },
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
              { '@type': 'ListItem', position: 2, name: 'Guides', item: `${SITE_URL}/guides` },
              {
                '@type': 'ListItem',
                position: 3,
                name: guide.heading,
                item: `${SITE_URL}/guides/${guide.slug}`,
              },
            ],
          },
          {
            '@context': 'https://schema.org',
            '@type': 'FAQPage',
            mainEntity: guide.faqs.map((faq) => ({
              '@type': 'Question',
              name: faq.question,
              acceptedAnswer: { '@type': 'Answer', text: faq.answer },
            })),
          },
        ]}
      />
      <AppNav />

      <article>
        <header className="border-b border-border bg-[#11130f] text-white">
          <div className="mx-auto max-w-4xl px-6 py-14 sm:px-8 md:py-20">
            <nav aria-label="Breadcrumb" className="text-xs text-white/45">
              <Link href="/guides" className="hover:text-white">Guides</Link>
              <span aria-hidden="true"> / </span>
              <span>{guide.eyebrow}</span>
            </nav>
            <p className="mt-8 text-xs font-bold uppercase tracking-[.18em] text-[#d8ff45]">
              {guide.eyebrow}
            </p>
            <h1 className="mt-4 max-w-3xl font-sans text-[clamp(2.25rem,5vw,3rem)] font-semibold leading-[1.04] tracking-[-0.035em]">
              {guide.heading}
            </h1>
            <p className="mt-6 max-w-3xl text-lg leading-8 text-white/65">
              {guide.intro}
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/create"
                className="inline-flex items-center gap-2 rounded-lg bg-[#d8ff45] px-5 py-3 text-sm font-bold text-[#11130f] hover:bg-[#e5ff7c]"
              >
                Publish your first page <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
              <Link
                href="/learn"
                className="inline-flex items-center rounded-lg border border-white/20 px-5 py-3 text-sm font-semibold hover:bg-white/10"
              >
                See the review workflow
              </Link>
            </div>
          </div>
        </header>

        <section className="border-b border-border">
          <div className="mx-auto grid max-w-4xl gap-10 px-6 py-14 sm:px-8 md:grid-cols-[1.15fr_.85fr] md:py-20">
            <div>
              <h2 className="font-serif text-3xl font-semibold tracking-tight">
                {guide.problemHeading}
              </h2>
              <p className="mt-5 text-base leading-8 text-muted-foreground">
                {guide.problemBody}
              </p>
            </div>
            <aside className="rounded-2xl border border-border bg-muted/30 p-6">
              <h2 className="text-sm font-bold uppercase tracking-[.14em] text-foreground">
                Best for
              </h2>
              <ul className="mt-4 space-y-3">
                {guide.bestFor.map((item) => (
                  <li key={item} className="flex gap-3 text-sm leading-6 text-muted-foreground">
                    <Check className="mt-1 size-4 shrink-0 text-accent" aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>
            </aside>
          </div>
        </section>

        <section className="border-b border-border bg-muted/25">
          <div className="mx-auto max-w-6xl px-6 py-14 sm:px-8 md:py-20">
            <p className="text-xs font-bold uppercase tracking-[.16em] text-accent">
              How it works
            </p>
            <h2 className="mt-3 font-serif text-3xl font-semibold">
              From local output to a reviewed artifact.
            </h2>
            <div className="mt-8 grid gap-px overflow-hidden rounded-2xl border border-border bg-border md:grid-cols-2 lg:grid-cols-4">
              {guide.steps.map((step, index) => (
                <div key={step.title} className="bg-background p-6">
                  <span className="font-mono text-xs font-bold text-accent">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <h3 className="mt-4 font-serif text-xl font-semibold">{step.title}</h3>
                  <p className="mt-3 text-sm leading-6 text-muted-foreground">{step.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="border-b border-border">
          <div className="mx-auto max-w-4xl px-6 py-14 sm:px-8 md:py-20">
            <h2 className="font-serif text-3xl font-semibold">
              What changes when review is built into the page
            </h2>
            <div className="mt-8 grid gap-5 md:grid-cols-3">
              {guide.benefits.map((benefit) => (
                <div key={benefit.title} className="rounded-xl border border-border p-5">
                  <h3 className="font-semibold">{benefit.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">{benefit.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="border-b border-border bg-[#11130f] text-white">
          <div className="mx-auto max-w-4xl px-6 py-14 sm:px-8 md:py-20">
            <h2 className="font-serif text-3xl font-semibold">
              HTML Docs vs. {guide.comparison.alternative}
            </h2>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-white/55">
              Choose for the job you actually need to finish. This comparison
              focuses on workflow, not a blanket claim that one tool replaces another.
            </p>
            <div className="mt-8 overflow-x-auto rounded-xl border border-white/15">
              <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                <thead className="bg-white/[.06]">
                  <tr>
                    <th className="p-4 font-semibold">Criterion</th>
                    <th className="p-4 font-semibold text-[#d8ff45]">HTML Docs</th>
                    <th className="p-4 font-semibold">{guide.comparison.alternative}</th>
                  </tr>
                </thead>
                <tbody>
                  {guide.comparison.rows.map((row) => (
                    <tr key={row.criterion} className="border-t border-white/10 align-top">
                      <th className="p-4 font-medium">{row.criterion}</th>
                      <td className="p-4 text-white/70">{row.htmlDocs}</td>
                      <td className="p-4 text-white/55">{row.alternative}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section className="border-b border-border">
          <div className="mx-auto max-w-4xl px-6 py-14 sm:px-8 md:py-20">
            <h2 className="font-serif text-3xl font-semibold">Frequently asked questions</h2>
            <div className="mt-7 divide-y divide-border border-y border-border">
              {guide.faqs.map((faq) => (
                <details key={faq.question} className="group py-5">
                  <summary className="cursor-pointer list-none pr-8 font-semibold">
                    {faq.question}
                  </summary>
                  <p className="mt-3 max-w-3xl text-sm leading-7 text-muted-foreground">
                    {faq.answer}
                  </p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="border-b border-border bg-muted/25">
          <div className="mx-auto max-w-4xl px-6 py-12 sm:px-8">
            <div className="rounded-2xl border border-border bg-background p-6 sm:p-8">
              <Terminal className="size-5 text-accent" aria-hidden="true" />
              <h2 className="mt-4 font-serif text-3xl font-semibold">
                Prepare the next artifact for review from where it was created.
              </h2>
              <code className="mt-5 block overflow-x-auto rounded-lg bg-[#11130f] p-4 text-sm text-[#d8ff45]">
                npx @html-docs/cli install
              </code>
              <div className="mt-5 flex flex-wrap gap-4 text-sm font-semibold">
                <Link href="/developers" className="text-accent hover:text-accent-deep">
                  CLI and API reference →
                </Link>
                <Link href="/pricing" className="text-accent hover:text-accent-deep">
                  Compare plans →
                </Link>
              </div>
            </div>
          </div>
        </section>

        <section className="border-b border-border">
          <div className="mx-auto max-w-4xl px-6 py-12 sm:px-8">
            <h2 className="font-serif text-2xl font-semibold">Related guides</h2>
            <div className="mt-5 grid gap-4 md:grid-cols-3">
              {related.map((item) => (
                <Link
                  key={item.slug}
                  href={`/guides/${item.slug}`}
                  className="rounded-xl border border-border p-4 hover:border-accent"
                >
                  <span className="text-xs font-bold uppercase tracking-[.14em] text-accent">
                    {item.eyebrow}
                  </span>
                  <span className="mt-2 block font-semibold leading-snug">{item.heading}</span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      </article>
      <SiteFooter />
    </main>
  )
}
