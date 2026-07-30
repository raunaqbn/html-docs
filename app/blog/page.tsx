import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowRight, Check, FileCode2, Sparkles } from 'lucide-react'
import { AppNav } from '@/components/app-nav'
import { ArticleCard } from '@/components/blog/article-card'
import { SiteFooter } from '@/components/site-footer'
import { BLOG_ARTICLES, BLOG_CATEGORIES } from '@/lib/blog'

export const metadata: Metadata = {
  title: 'HTML Guides and Best Practices — HTML Docs',
  description:
    '24 practical HTML guides covering semantic structure, accessibility, performance, publishing, and collaborative review.',
  alternates: { canonical: '/blog' },
  openGraph: {
    title: '24 HTML Best Practices for Fast, Accessible Pages',
    description:
      'Practical guides for building HTML that is clear, fast, accessible, portable, and easy to review.',
    type: 'website',
    url: '/blog',
  },
}

export const revalidate = 3600

export default function BlogPage() {
  const featured = BLOG_ARTICLES.filter((article) => article.featured)
  const remaining = BLOG_ARTICLES.filter((article) => !article.featured)

  return (
    <main className="min-h-screen bg-background">
      <AppNav active="blog" />

      <section className="border-b border-border">
        <div className="mx-auto max-w-6xl px-6 py-16 sm:px-8 lg:py-24">
          <div className="grid gap-12 lg:grid-cols-[1.2fr_0.8fr] lg:items-end">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-accent-soft px-3 py-1.5 text-xs font-semibold">
                <FileCode2 className="size-3.5" />
                The HTML field guide
              </div>
              <h1 className="mt-6 max-w-4xl font-serif text-5xl font-semibold leading-[0.98] tracking-[-0.045em] sm:text-6xl lg:text-7xl">
                24 HTML best practices for fast, accessible pages.
              </h1>
              <p className="mt-6 max-w-2xl text-lg leading-8 text-muted-foreground">
                Practical how-tos for the parts of HTML that determine whether a page
                remains useful: structure, accessibility, performance, publishing,
                and review.
              </p>
            </div>
            <div className="border-l-2 border-citron-mark pl-5">
              <p className="text-sm font-semibold">A better default for every page</p>
              <ul className="mt-4 space-y-3 text-sm leading-6 text-muted-foreground">
                {[
                  'Copy-ready examples with the reasoning behind them.',
                  'Checks you can run before a page reaches production.',
                  'Patterns that hold up when humans and agents both edit.',
                ].map((item) => (
                  <li key={item} className="flex gap-2.5">
                    <Check className="mt-1 size-4 shrink-0 text-foreground" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <nav aria-label="Blog categories" className="mt-12 flex flex-wrap gap-2">
            {BLOG_CATEGORIES.map((category) => (
              <a
                key={category}
                href={category === 'All' ? '#all-guides' : `#${category.toLowerCase()}`}
                className="rounded-full border border-border bg-card px-3.5 py-2 text-xs font-semibold transition-colors hover:bg-accent-soft"
              >
                {category}
              </a>
            ))}
          </nav>
        </div>
      </section>

      <section className="border-b border-border bg-card">
        <div className="mx-auto max-w-6xl px-6 py-16 sm:px-8">
          <div className="flex items-end justify-between gap-6">
            <div>
              <p className="eyebrow">Start here</p>
              <h2 className="mt-3 font-serif text-3xl font-semibold tracking-[-0.025em] sm:text-4xl">
                Four guides that improve almost any page.
              </h2>
            </div>
            <span className="hidden rounded-full bg-citron-mark px-3 py-1 text-xs font-semibold text-[#151513] sm:inline-flex">
              Editor&apos;s picks
            </span>
          </div>
          <div className="mt-10 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
            {featured.map((article) => (
              <ArticleCard key={article.slug} article={article} compact />
            ))}
          </div>
        </div>
      </section>

      <section id="all-guides" className="scroll-mt-20">
        <div className="mx-auto max-w-6xl px-6 py-16 sm:px-8 lg:py-20">
          <div className="max-w-2xl">
            <p className="eyebrow">All guides</p>
            <h2 className="mt-3 font-serif text-3xl font-semibold tracking-[-0.025em] sm:text-4xl">
              From the first doctype to the final review.
            </h2>
            <p className="mt-4 text-base leading-7 text-muted-foreground">
              Browse the complete library, or jump to a topic using the section
              labels below.
            </p>
          </div>

          {BLOG_CATEGORIES.filter((category) => category !== 'All').map((category) => {
            const articles = remaining.filter((article) => article.category === category)
            if (articles.length === 0) return null
            return (
              <section
                key={category}
                id={category.toLowerCase()}
                className="scroll-mt-24 pt-14"
                aria-labelledby={`${category.toLowerCase()}-heading`}
              >
                <div className="flex items-center justify-between border-b border-border pb-4">
                  <h3
                    id={`${category.toLowerCase()}-heading`}
                    className="font-sans text-sm font-semibold uppercase tracking-[0.14em]"
                  >
                    {category}
                  </h3>
                  <span className="font-mono text-xs text-muted-foreground">
                    {String(articles.length).padStart(2, '0')} guides
                  </span>
                </div>
                <div className="mt-2 grid gap-x-10 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
                  {articles.map((article) => (
                    <ArticleCard key={article.slug} article={article} />
                  ))}
                </div>
              </section>
            )
          })}
        </div>
      </section>

      <section className="border-t border-border bg-[#20201d] text-[#f4f2e8]">
        <div className="mx-auto grid max-w-6xl gap-8 px-6 py-14 sm:px-8 lg:grid-cols-[1fr_auto] lg:items-center">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#f0dc55]">
              <Sparkles className="size-4" />
              Put the guides to work
            </div>
            <h2 className="mt-4 max-w-3xl font-serif text-3xl font-semibold tracking-[-0.025em] sm:text-4xl">
              Turn your next HTML draft into a page your team can improve.
            </h2>
          </div>
          <Link
            href="/create"
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#f0dc55] px-5 py-3 text-sm font-semibold text-[#151513] transition-transform hover:-translate-y-0.5"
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
