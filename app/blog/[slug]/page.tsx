import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, ArrowRight, BookOpen, CheckCircle2, ExternalLink } from 'lucide-react'
import { AppNav } from '@/components/app-nav'
import { ArticleCard } from '@/components/blog/article-card'
import { SiteFooter } from '@/components/site-footer'
import {
  BLOG_ARTICLES,
  getBlogArticle,
  getRelatedArticles,
} from '@/lib/blog'

type BlogArticlePageProps = {
  params: Promise<{ slug: string }>
}

export function generateStaticParams() {
  return BLOG_ARTICLES.map((article) => ({ slug: article.slug }))
}

export async function generateMetadata({
  params,
}: BlogArticlePageProps): Promise<Metadata> {
  const { slug } = await params
  const article = getBlogArticle(slug)
  if (!article) return {}

  return {
    title: `${article.title} — HTML Docs`,
    description: article.description,
    alternates: { canonical: `/blog/${article.slug}` },
    openGraph: {
      title: article.title,
      description: article.description,
      type: 'article',
      url: `/blog/${article.slug}`,
      publishedTime: article.publishedAt,
      modifiedTime: article.updatedAt,
    },
  }
}

export default async function BlogArticlePage({ params }: BlogArticlePageProps) {
  const { slug } = await params
  const article = getBlogArticle(slug)
  if (!article) notFound()

  const related = getRelatedArticles(article)
  const structuredData = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: article.title,
    description: article.description,
    datePublished: article.publishedAt,
    dateModified: article.updatedAt,
    mainEntityOfPage: `https://www.html-docs.com/blog/${article.slug}`,
    author: { '@type': 'Organization', name: 'HTML Docs' },
    publisher: { '@type': 'Organization', name: 'HTML Docs' },
  }

  return (
    <main className="min-h-screen bg-background">
      <AppNav active="blog" />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(structuredData).replace(/</g, '\\u003c'),
        }}
      />

      <article>
        <header className="border-b border-border">
          <div className="mx-auto max-w-4xl px-6 py-12 sm:px-8 lg:py-20">
            <Link
              href="/blog"
              className="inline-flex items-center gap-2 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground"
            >
              <ArrowLeft className="size-4" />
              All HTML guides
            </Link>
            <div className="mt-10 flex flex-wrap items-center gap-3 text-xs font-medium text-muted-foreground">
              <span className="rounded-full bg-accent-soft px-3 py-1.5 text-foreground">
                {article.category}
              </span>
              <span>{article.readingTime}</span>
              <span aria-hidden="true">·</span>
              <time dateTime={article.publishedAt}>
                {new Intl.DateTimeFormat('en-US', {
                  month: 'long',
                  day: 'numeric',
                  year: 'numeric',
                  timeZone: 'UTC',
                }).format(new Date(`${article.publishedAt}T00:00:00Z`))}
              </time>
            </div>
            <h1 className="mt-6 max-w-4xl font-serif text-5xl font-semibold leading-[1.02] tracking-[-0.04em] sm:text-6xl">
              {article.title}
            </h1>
            <p className="mt-6 max-w-3xl text-xl leading-8 text-muted-foreground">
              {article.description}
            </p>
            <div className="mt-10 flex gap-4 border-y border-border py-5">
              <CheckCircle2 className="mt-0.5 size-5 shrink-0" />
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  The short version
                </p>
                <p className="mt-1.5 text-base leading-7">{article.takeaway}</p>
              </div>
            </div>
          </div>
        </header>

        <div className="mx-auto grid max-w-6xl gap-12 px-6 py-14 sm:px-8 lg:grid-cols-[minmax(0,1fr)_230px] lg:py-20">
          <div className="mx-auto w-full max-w-3xl">
            {article.sections.map((section, index) => (
              <section
                key={section.heading}
                className={index === 0 ? '' : 'mt-14 border-t border-border pt-12'}
              >
                <div className="flex items-start gap-4">
                  <span className="mt-1 font-mono text-xs text-muted-foreground">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <h2 className="font-serif text-3xl font-semibold leading-tight tracking-[-0.025em]">
                    {section.heading}
                  </h2>
                </div>
                {section.paragraphs?.map((paragraph) => (
                  <p
                    key={paragraph}
                    className="mt-6 text-[1.05rem] leading-8 text-foreground/85"
                  >
                    {paragraph}
                  </p>
                ))}
                {section.bullets && (
                  <ul className="mt-6 space-y-3">
                    {section.bullets.map((bullet) => (
                      <li
                        key={bullet}
                        className="flex gap-3 text-[1.02rem] leading-7 text-foreground/85"
                      >
                        <span className="mt-2.5 size-1.5 shrink-0 rounded-full bg-citron-mark" />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {section.code && (
                  <div className="mt-7 overflow-hidden rounded-xl bg-[#232320] shadow-[0_16px_40px_rgba(21,21,19,0.12)]">
                    <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
                      <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-white/45">
                        {section.codeLanguage ?? 'html'}
                      </span>
                      <span className="size-2 rounded-full bg-[#f0dc55]" />
                    </div>
                    <pre className="overflow-x-auto p-5 text-sm leading-6 text-[#e8e8e2]">
                      <code>{section.code}</code>
                    </pre>
                  </div>
                )}
              </section>
            ))}

            <section className="mt-16 rounded-xl bg-accent-soft p-6 sm:p-8">
              <div className="flex items-center gap-2">
                <BookOpen className="size-5" />
                <h2 className="font-sans text-base font-semibold">Official references</h2>
              </div>
              <ul className="mt-5 space-y-3">
                {article.sources.map((source) => (
                  <li key={source.href}>
                    <a
                      href={source.href}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-2 text-sm font-semibold underline decoration-foreground/20 underline-offset-4 hover:decoration-foreground"
                    >
                      {source.label}
                      <ExternalLink className="size-3.5" />
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          <aside className="hidden lg:block">
            <div className="sticky top-28 border-l border-border pl-5">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                In this guide
              </p>
              <ol className="mt-4 space-y-3">
                {article.sections.map((section, index) => (
                  <li key={section.heading} className="flex gap-2 text-sm leading-5">
                    <span className="font-mono text-xs text-muted-foreground">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span>{section.heading}</span>
                  </li>
                ))}
              </ol>
              <Link
                href="/create"
                className="mt-8 inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-accent-foreground"
              >
                Publish a page
                <ArrowRight className="size-4" />
              </Link>
            </div>
          </aside>
        </div>
      </article>

      <section className="border-t border-border bg-card">
        <div className="mx-auto max-w-6xl px-6 py-14 sm:px-8">
          <div className="flex items-end justify-between gap-6">
            <div>
              <p className="eyebrow">Keep going</p>
              <h2 className="mt-3 font-serif text-3xl font-semibold tracking-[-0.025em]">
                Related HTML guides
              </h2>
            </div>
            <Link href="/blog" className="hidden text-sm font-semibold sm:inline-flex">
              Browse all 24 guides
            </Link>
          </div>
          <div className="mt-8 grid gap-10 md:grid-cols-3">
            {related.map((candidate) => (
              <ArticleCard key={candidate.slug} article={candidate} compact />
            ))}
          </div>
        </div>
      </section>

      <SiteFooter />
    </main>
  )
}
