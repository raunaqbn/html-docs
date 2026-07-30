import Link from 'next/link'
import { ArrowRight, ChevronDown, CircleHelp, MessageSquareText } from 'lucide-react'
import { AppNav } from '@/components/app-nav'
import { SiteFooter } from '@/components/site-footer'
import { FAQ_CATEGORIES, FAQS } from '@/lib/faqs'
import { createPageMetadata } from '@/lib/seo'

export const metadata = createPageMetadata({
  title: 'Frequently Asked Questions — HTML Docs',
  description:
    'Answers about creating, publishing, editing, sharing, collaborating on, and automating HTML Docs.',
  path: '/faq',
  keywords: ['HTML Docs FAQ', 'AI HTML publishing questions'],
})

export const revalidate = 3600

export default function FaqPage() {
  const structuredData = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: FAQS.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  }

  return (
    <main className="min-h-screen bg-background">
      <AppNav />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(structuredData).replace(/</g, '\\u003c'),
        }}
      />

      <section className="border-b border-border">
        <div className="mx-auto max-w-6xl px-6 py-16 sm:px-8 lg:py-24">
          <div className="grid gap-10 lg:grid-cols-[1fr_0.7fr] lg:items-end">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-accent-soft px-3 py-1.5 text-xs font-semibold">
                <CircleHelp className="size-3.5" />
                Frequently asked questions
              </div>
              <h1 className="mt-6 max-w-4xl font-serif text-5xl font-semibold leading-[0.98] tracking-[-0.04em] sm:text-6xl lg:text-7xl">
                18 simple answers for publishing and reviewing HTML.
              </h1>
            </div>
            <p className="max-w-lg text-lg leading-8 text-muted-foreground">
              Clear answers about publishing, collaboration, agents, plans, and the
              practical details of keeping an HTML artifact useful.
            </p>
          </div>
          <nav aria-label="FAQ categories" className="mt-12 flex flex-wrap gap-2">
            {FAQ_CATEGORIES.map((category) => (
              <a
                key={category}
                href={`#${category.toLowerCase().replaceAll(' ', '-').replace('&', 'and')}`}
                className="rounded-full border border-border bg-card px-3.5 py-2 text-xs font-semibold transition-colors hover:bg-accent-soft"
              >
                {category}
              </a>
            ))}
          </nav>
        </div>
      </section>

      <section>
        <div className="mx-auto max-w-5xl px-6 py-14 sm:px-8 lg:py-20">
          {FAQ_CATEGORIES.map((category, categoryIndex) => {
            const items = FAQS.filter((item) => item.category === category)
            const id = category.toLowerCase().replaceAll(' ', '-').replace('&', 'and')
            return (
              <section
                key={category}
                id={id}
                className={`scroll-mt-24 ${
                  categoryIndex === 0 ? '' : 'mt-14 border-t border-border pt-14'
                }`}
                aria-labelledby={`${id}-heading`}
              >
                <div className="grid gap-8 lg:grid-cols-[220px_1fr]">
                  <div>
                    <p className="font-mono text-xs text-muted-foreground">
                      {String(categoryIndex + 1).padStart(2, '0')}
                    </p>
                    <h2
                      id={`${id}-heading`}
                      className="mt-2 font-serif text-2xl font-semibold tracking-[-0.02em]"
                    >
                      {category}
                    </h2>
                  </div>
                  <div className="divide-y divide-border border-y border-border">
                    {items.map((item, index) => (
                      <details key={item.question} className="group" open={categoryIndex === 0 && index === 0}>
                        <summary className="flex list-none items-center justify-between gap-5 py-5 text-left text-base font-semibold marker:hidden">
                          <span>{item.question}</span>
                          <ChevronDown className="size-4 shrink-0 transition-transform group-open:rotate-180" />
                        </summary>
                        <p className="max-w-3xl pb-6 pr-8 text-sm leading-7 text-muted-foreground">
                          {item.answer}
                        </p>
                      </details>
                    ))}
                  </div>
                </div>
              </section>
            )
          })}
        </div>
      </section>

      <section className="border-t border-border bg-card">
        <div className="mx-auto grid max-w-5xl gap-8 px-6 py-14 sm:px-8 lg:grid-cols-[1fr_auto] lg:items-center">
          <div>
            <div className="flex items-center gap-2">
              <MessageSquareText className="size-5" />
              <p className="text-sm font-semibold">Still deciding how to use HTML Docs?</p>
            </div>
            <h2 className="mt-3 font-serif text-3xl font-semibold tracking-[-0.025em]">
              Start with one real artifact.
            </h2>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">
              Publish the HTML you already have, share the review link, and see whether
              the feedback loop is better than the one you use today.
            </p>
          </div>
          <Link
            href="/create"
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-accent px-5 py-3 text-sm font-semibold text-accent-foreground"
          >
            Publish an HTML page
            <ArrowRight className="size-4" />
          </Link>
        </div>
      </section>

      <SiteFooter />
    </main>
  )
}
