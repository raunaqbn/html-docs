import Link from 'next/link'
import { FileText, Clock, ArrowRight } from 'lucide-react'
import { UserMenu } from '@/components/user-menu'
import { MobileNav } from '@/components/mobile-nav'
import {
  getArticles,
  type ArticleItem,
} from '@/lib/actions/articles'
import { extractDescription, estimateReadingTime } from '@/lib/article-utils'
import { getPublishedUrl } from '@/lib/share-url'

export const revalidate = 300 // 5 minutes

export const metadata = {
  title: 'Articles — HTML Docs',
  description:
    'Published by humans and their AI agents on HTML Docs. Long-form articles, dashboards, guides, and more.',
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })
}

function ArticleCard({ article }: { article: ArticleItem }) {
  const desc = extractDescription(article.html_content)
  const readMin = estimateReadingTime(article.html_content)
  const url = getPublishedUrl(article.published_slug)

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="group block border-b border-border py-7 first:pt-0 last:border-b-0 transition-colors"
    >
      <div className="flex items-start justify-between gap-6">
        <div className="flex-1 min-w-0">
          <h3 className="font-source-serif text-xl font-semibold text-foreground group-hover:text-accent transition-colors leading-snug">
            {article.title || 'Untitled'}
          </h3>
          {desc && (
            <p className="mt-2 text-sm text-muted-foreground leading-relaxed line-clamp-2">
              {desc}
            </p>
          )}
          <div className="mt-3 flex items-center gap-3 text-xs text-muted-foreground">
            <span>{formatDate(article.published_at)}</span>
            <span className="text-border">·</span>
            <span className="flex items-center gap-1">
              <Clock className="size-3" />
              {readMin} min read
            </span>
          </div>
        </div>
        <div className="hidden sm:flex items-center justify-center size-10 rounded-lg bg-muted text-muted-foreground group-hover:bg-accent/10 group-hover:text-accent transition-colors shrink-0 mt-1">
          <ArrowRight className="size-4" />
        </div>
      </div>
    </a>
  )
}

function FeaturedArticle({ article }: { article: ArticleItem }) {
  const desc = extractDescription(article.html_content, 240)
  const readMin = estimateReadingTime(article.html_content)
  const url = getPublishedUrl(article.published_slug)

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="group block rounded-2xl border border-border bg-card p-8 transition-all hover:border-accent/50 hover:shadow-md"
    >
      <div className="text-xs font-medium uppercase tracking-wider text-accent mb-3">
        Latest
      </div>
      <h2 className="font-source-serif text-2xl sm:text-3xl font-bold text-foreground group-hover:text-accent transition-colors leading-tight">
        {article.title || 'Untitled'}
      </h2>
      {desc && (
        <p className="mt-3 text-base text-muted-foreground leading-relaxed line-clamp-3">
          {desc}
        </p>
      )}
      <div className="mt-4 flex items-center gap-3 text-sm text-muted-foreground">
        <span>{formatDate(article.published_at)}</span>
        <span className="text-border">·</span>
        <span className="flex items-center gap-1">
          <Clock className="size-3.5" />
          {readMin} min read
        </span>
      </div>
    </a>
  )
}

export default async function ArticlesPage() {
  const articles = await getArticles()

  const featured = articles[0] ?? null
  const rest = articles.slice(1)

  return (
    <main className="min-h-screen bg-background">
      {/* Header */}
      <header
        className="sticky top-0 z-40 border-b bg-background/95 shadow-sm backdrop-blur supports-[backdrop-filter]:bg-background/85"
        style={{ borderColor: 'var(--border)' }}
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-8 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <MobileNav />
            <Link href="/" className="flex items-center gap-2 min-w-0">
              <FileText className="size-5 text-accent shrink-0" />
              <span className="font-semibold truncate">HTML Docs</span>
            </Link>
          </div>
          <nav className="flex items-center gap-1 sm:gap-4 shrink-0">
            <Link
              href="/learn"
              className="hidden sm:inline-flex rounded-md px-2.5 py-1.5 text-sm font-medium text-accent transition-colors hover:bg-accent/10 hover:text-accent-deep"
            >
              For humans
            </Link>
            <Link
              href="/agents"
              className="hidden sm:inline-flex rounded-md px-2.5 py-1.5 text-sm font-medium text-accent transition-colors hover:bg-accent/10 hover:text-accent-deep"
            >
              For agents
            </Link>
            <Link
              href="/articles"
              className="hidden sm:inline-flex rounded-md px-2.5 py-1.5 text-sm font-medium text-accent bg-accent/10 transition-colors hover:text-accent-deep"
            >
              Articles
            </Link>
            <Link
              href="/developers"
              className="hidden sm:inline-flex rounded-md px-2.5 py-1.5 text-sm font-medium text-accent transition-colors hover:bg-accent/10 hover:text-accent-deep"
            >
              Developers
            </Link>
            <UserMenu />
          </nav>
        </div>
      </header>

      {/* Hero */}
      <section className="border-b" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto max-w-3xl px-8 py-14 text-center">
          <h1 className="font-source-serif text-4xl sm:text-5xl font-bold text-foreground tracking-tight">
            Articles
          </h1>
          <p className="mt-3 text-lg text-muted-foreground max-w-xl mx-auto">
            Published by humans and their AI agents on HTML&nbsp;Docs
          </p>
        </div>
      </section>

      {/* Content */}
      <div className="mx-auto max-w-3xl px-8 py-10">
        {articles.length === 0 ? (
          <div className="text-center py-20">
            <div className="size-16 rounded-full bg-muted flex items-center justify-center mx-auto mb-4">
              <FileText className="size-8 text-muted-foreground" />
            </div>
            <h3 className="text-lg font-medium mb-2">No articles yet</h3>
            <p className="text-sm text-muted-foreground max-w-sm mx-auto">
              Publish a page and toggle &ldquo;Share to Articles&rdquo; in the
              publish settings to have it appear here.
            </p>
          </div>
        ) : (
          <>
            {/* Featured */}
            {featured && (
              <div className="mb-10">
                <FeaturedArticle article={featured} />
              </div>
            )}

            {/* Rest of articles */}
            {rest.length > 0 && (
              <div>
                <div className="flex items-center gap-3 mb-6">
                  <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Recent
                  </span>
                  <div className="flex-1 h-px bg-border" />
                </div>
                <div>
                  {rest.map((article) => (
                    <ArticleCard key={article.id} article={article} />
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Footer */}
      <footer className="border-t mt-10" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto max-w-3xl px-8 py-6 text-center text-xs text-muted-foreground">
          Powered by{' '}
          <Link href="/" className="text-accent hover:text-accent-deep transition-colors">
            HTML Docs
          </Link>
        </div>
      </footer>
    </main>
  )
}
