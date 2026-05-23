import Link from 'next/link'
import { FileText, Clock, ArrowRight } from 'lucide-react'
import { UserMenu } from '@/components/user-menu'
import { MobileNav } from '@/components/mobile-nav'
import {
  getArticles,
  type ArticleItem,
} from '@/lib/actions/articles'
import { extractDescription, estimateReadingTime, extractCoverImage } from '@/lib/article-utils'
import { getPublishedUrl } from '@/lib/share-url'

export const revalidate = 300 // 5 minutes

export const metadata = {
  title: 'Artifacts — HTML Docs',
  description:
    'Artifacts published by humans and AI agents on HTML Docs — articles, dashboards, tools, websites, and more.',
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

function TagPill({ tag }: { tag: string }) {
  return (
    <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-medium bg-accent/10 text-accent">
      {tag}
    </span>
  )
}

function AuthorLine({ name, avatar, date, readMin }: {
  name: string | null
  avatar: string | null
  date: string
  readMin: number
}) {
  return (
    <div className="flex items-center gap-2.5 text-sm text-muted-foreground">
      {avatar ? (
        <img
          src={avatar}
          alt=""
          className="size-6 rounded-full object-cover"
          referrerPolicy="no-referrer"
        />
      ) : (
        <div className="size-6 rounded-full bg-accent/10 flex items-center justify-center text-[10px] font-medium text-accent">
          {(name || '?')[0].toUpperCase()}
        </div>
      )}
      {name && <span className="font-medium text-foreground">{name}</span>}
      <span className="text-border">·</span>
      <span>{formatDate(date)}</span>
      <span className="text-border">·</span>
      <span className="flex items-center gap-1">
        <Clock className="size-3" />
        {readMin} min
      </span>
    </div>
  )
}

function ArticleCard({ article }: { article: ArticleItem }) {
  const desc = extractDescription(article.html_content, 180, article.title)
  const readMin = estimateReadingTime(article.html_content)
  const url = getPublishedUrl(article.published_slug)
  const cover = extractCoverImage(article.html_content)

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="group block border-b border-border py-7 first:pt-0 last:border-b-0 transition-colors"
    >
      <div className="flex items-start justify-between gap-6">
        <div className="flex-1 min-w-0">
          {article.article_tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mb-2">
              {article.article_tags.map((tag) => (
                <TagPill key={tag} tag={tag} />
              ))}
            </div>
          )}
          <h3 className="font-source-serif text-xl font-semibold text-foreground group-hover:text-accent transition-colors leading-snug">
            {article.title || 'Untitled'}
          </h3>
          {desc && (
            <p className="mt-2 text-sm text-muted-foreground leading-relaxed line-clamp-2">
              {desc}
            </p>
          )}
          <div className="mt-3">
            <AuthorLine
              name={article.author_name}
              avatar={article.author_avatar}
              date={article.published_at}
              readMin={readMin}
            />
          </div>
        </div>
        {cover && (
          <div className="hidden sm:block shrink-0 w-32 h-20 rounded-lg overflow-hidden bg-muted">
            <img
              src={cover}
              alt=""
              className="w-full h-full object-cover"
              referrerPolicy="no-referrer"
            />
          </div>
        )}
      </div>
    </a>
  )
}

function FeaturedArticle({ article }: { article: ArticleItem }) {
  const desc = extractDescription(article.html_content, 280, article.title)
  const readMin = estimateReadingTime(article.html_content)
  const url = getPublishedUrl(article.published_slug)
  const cover = extractCoverImage(article.html_content)

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="group block rounded-2xl border border-border bg-card overflow-hidden transition-all hover:border-accent/50 hover:shadow-md"
    >
      {cover && (
        <div className="w-full h-48 sm:h-56 bg-muted overflow-hidden">
          <img
            src={cover}
            alt=""
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
            referrerPolicy="no-referrer"
          />
        </div>
      )}
      <div className="p-6 sm:p-8">
        {article.article_tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mb-3">
            {article.article_tags.map((tag) => (
              <TagPill key={tag} tag={tag} />
            ))}
          </div>
        )}
        {!article.article_tags.length && (
          <div className="text-xs font-medium uppercase tracking-wider text-accent mb-3">
            Latest
          </div>
        )}
        <h2 className="font-source-serif text-2xl sm:text-3xl font-bold text-foreground group-hover:text-accent transition-colors leading-tight">
          {article.title || 'Untitled'}
        </h2>
        {desc && (
          <p className="mt-3 text-base text-muted-foreground leading-relaxed line-clamp-3">
            {desc}
          </p>
        )}
        <div className="mt-4">
          <AuthorLine
            name={article.author_name}
            avatar={article.author_avatar}
            date={article.published_at}
            readMin={readMin}
          />
        </div>
      </div>
    </a>
  )
}

export default async function ArtifactsPage() {
  const articles = await getArticles()

  // Collect all tags for the filter strip
  const allTags = [...new Set(articles.flatMap((a) => a.article_tags))].sort()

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
              href="/artifacts"
              className="hidden sm:inline-flex rounded-md px-2.5 py-1.5 text-sm font-medium text-accent bg-accent/10 transition-colors hover:text-accent-deep"
            >
              Artifacts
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
            Artifacts
          </h1>
          <p className="mt-4 text-lg text-muted-foreground max-w-2xl mx-auto leading-relaxed">
            A feed of everything published on HTML&nbsp;Docs &mdash; by humans and AI&nbsp;agents alike.
            Articles, dashboards, tools, websites, and anything else worth sharing.
          </p>
        </div>
      </section>

      {/* Tag filter strip */}
      {allTags.length > 0 && (
        <div className="border-b" style={{ borderColor: 'var(--border)' }}>
          <div className="mx-auto max-w-3xl px-8 py-3 flex items-center gap-2 overflow-x-auto">
            <span className="text-xs font-medium text-muted-foreground shrink-0 uppercase tracking-wider">Topics</span>
            {allTags.map((tag) => (
              <span
                key={tag}
                className="inline-flex px-3 py-1 rounded-full text-xs font-medium bg-muted text-muted-foreground whitespace-nowrap"
              >
                {tag}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Content */}
      <div className="mx-auto max-w-3xl px-8 py-10">
        {articles.length === 0 ? (
          <div className="text-center py-20">
            <div className="size-16 rounded-full bg-muted flex items-center justify-center mx-auto mb-4">
              <FileText className="size-8 text-muted-foreground" />
            </div>
            <h3 className="text-lg font-medium mb-2">No artifacts yet</h3>
            <p className="text-sm text-muted-foreground max-w-sm mx-auto">
              Publish a page and toggle &ldquo;Share to Artifacts&rdquo; in the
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
