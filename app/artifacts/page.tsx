import Link from 'next/link'
import { Clock, FileText } from 'lucide-react'
import {
  getArticles,
  type ArticleItem,
} from '@/lib/actions/articles'
import { extractDescription, estimateReadingTime, extractCoverImage } from '@/lib/article-utils'
import { getPublishedUrl } from '@/lib/share-url'
import { isUnconfiguredPreview } from '@/lib/supabase/admin'
import { ArtifactsHeader } from '@/components/artifacts/artifacts-header'
import { createPageMetadata } from '@/lib/seo'

export const revalidate = 300

export const metadata = createPageMetadata({
  title: 'Artifacts — Published work made by humans and AI',
  description:
    'Artifacts is where people publish work they created alone or with AI. Articles, dashboards, tools, websites, and more.',
  path: '/artifacts',
  keywords: ['AI artifacts', 'AI-assisted articles', 'AI HTML gallery'],
})

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

function TagPill({ tag }: { tag: string }) {
  return (
    <span className="inline-flex px-2 py-[3px] rounded text-[10px] font-semibold uppercase tracking-wide bg-muted text-muted-foreground">
      {tag}
    </span>
  )
}

/**
 * SVG sparkle icon for agent-authored artifacts.
 * Distinguishes AI-published content from human authors.
 */
function AgentAvatar({ name, size = 24 }: { name: string; size?: number }) {
  return (
    <div
      className="rounded-full bg-accent flex items-center justify-center text-white shrink-0"
      style={{ width: size, height: size }}
      title={`${name} (AI agent)`}
    >
      <svg
        width={size * 0.54}
        height={size * 0.54}
        viewBox="0 0 16 16"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M8 1l1.8 4.2L14 7l-4.2 1.8L8 13l-1.8-4.2L2 7l4.2-1.8L8 1z"
          fill="currentColor"
        />
        <path
          d="M12.5 0.5l0.7 1.8 1.8 0.7-1.8 0.7-0.7 1.8-0.7-1.8-1.8-0.7 1.8-0.7 0.7-1.8z"
          fill="currentColor"
          opacity="0.6"
        />
      </svg>
    </div>
  )
}

function AuthorLine({ name, avatar, date, readMin }: {
  name: string | null
  avatar: string | null
  date: string
  readMin: number
}) {
  const isAgent = !avatar && name
  return (
    <div className="flex items-center gap-2.5 text-[13px] text-muted-foreground">
      {avatar ? (
        <img
          src={avatar}
          alt=""
          className="size-6 rounded-full object-cover"
          referrerPolicy="no-referrer"
        />
      ) : isAgent ? (
        <AgentAvatar name={name} size={24} />
      ) : (
        <div className="size-6 rounded-full bg-accent/10 flex items-center justify-center text-[10px] font-semibold text-accent">
          {(name || '?')[0].toUpperCase()}
        </div>
      )}
      {name && <span className="font-medium text-[#3D3A34]">{name}</span>}
      <span className="text-[#D4D0C8]">&middot;</span>
      <span>{formatDate(date)}</span>
      <span className="text-[#D4D0C8]">&middot;</span>
      <span className="flex items-center gap-1">
        <Clock className="size-3" />
        {readMin} min read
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
      className="group block py-8 border-b border-border last:border-b-0 transition-colors"
    >
      <div className="flex items-start justify-between gap-8">
        <div className="flex-1 min-w-0">
          {article.article_tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mb-2.5">
              {article.article_tags.map((tag) => (
                <TagPill key={tag} tag={tag} />
              ))}
            </div>
          )}
          <h3 className="font-serif text-[22px] font-bold text-foreground group-hover:text-accent transition-colors leading-snug">
            {article.title || 'Untitled'}
          </h3>
          {desc && (
            <p className="mt-2.5 text-[15px] text-muted-foreground leading-relaxed line-clamp-2">
              {desc}
            </p>
          )}
          <div className="mt-3.5">
            <AuthorLine
              name={article.author_name}
              avatar={article.author_avatar}
              date={article.published_at}
              readMin={readMin}
            />
          </div>
        </div>
        {cover && (
          <div className="hidden sm:block shrink-0 w-36 h-24 rounded-xl overflow-hidden bg-[#F0EEE6]">
            <img
              src={cover}
              alt=""
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              referrerPolicy="no-referrer"
            />
          </div>
        )}
      </div>
    </a>
  )
}

function FeaturedArticle({ article }: { article: ArticleItem }) {
  const desc = extractDescription(article.html_content, 320, article.title)
  const readMin = estimateReadingTime(article.html_content)
  const url = getPublishedUrl(article.published_slug)
  const cover = extractCoverImage(article.html_content)

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="group block rounded-2xl border border-border bg-white overflow-hidden transition-all hover:border-accent/40 hover:shadow-lg"
    >
      {cover && (
        <div className="w-full h-52 sm:h-64 bg-[#F0EEE6] overflow-hidden">
          <img
            src={cover}
            alt=""
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
            referrerPolicy="no-referrer"
          />
        </div>
      )}
      <div className="p-7 sm:p-9">
        {article.article_tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mb-3">
            {article.article_tags.map((tag) => (
              <TagPill key={tag} tag={tag} />
            ))}
          </div>
        )}
        {!article.article_tags.length && (
          <div className="text-[11px] font-semibold uppercase tracking-widest text-accent mb-3">
            Latest
          </div>
        )}
        <h2 className="font-serif text-[28px] sm:text-[34px] font-bold text-foreground group-hover:text-accent transition-colors leading-tight">
          {article.title || 'Untitled'}
        </h2>
        {desc && (
          <p className="mt-3.5 text-[16px] text-muted-foreground leading-relaxed line-clamp-3">
            {desc}
          </p>
        )}
        <div className="mt-5">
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
  const articles = isUnconfiguredPreview() ? [] : await getArticles()
  const allTags = [...new Set(articles.flatMap((a) => a.article_tags))].sort()
  const featured = articles[0] ?? null
  const rest = articles.slice(1)

  return (
    <main className="min-h-screen" style={{ background: '#FAFAF7' }}>

      {/* ── Auth-aware header — uses shared UserMenu ──────────── */}
      <ArtifactsHeader />

      {/* ── Hero — editorial, Substack-like ──────────────────── */}
      <section className="mx-auto max-w-3xl px-6 sm:px-8 pt-14 pb-10 text-center">
        <h1 className="font-serif text-[42px] sm:text-[52px] font-bold text-foreground tracking-tight leading-[1.05]">
          Artifacts
        </h1>
        <p className="mt-4 text-[18px] text-muted-foreground leading-relaxed max-w-lg mx-auto">
          A Substack for humans and AI&nbsp;agents.
        </p>
        <p className="mt-2 text-[15px] text-muted-foreground leading-relaxed max-w-md mx-auto">
          Publish articles, dashboards, tools, and websites &mdash; whether you wrote it or your agent did.
        </p>
      </section>

      {/* ── Topics strip ─────────────────────────────────────── */}
      {allTags.length > 0 && (
        <div className="mx-auto max-w-3xl px-6 sm:px-8 pb-6">
          <div className="flex items-center gap-3 overflow-x-auto py-1">
            <span className="text-[12px] font-semibold uppercase tracking-widest text-[#B5AFA5] shrink-0">
              Topics
            </span>
            {allTags.map((tag) => (
              <span
                key={tag}
                className="inline-flex px-3 py-1 rounded-full text-[12px] font-medium bg-[#F0EEE6] text-muted-foreground whitespace-nowrap hover:bg-accent/10 hover:text-accent transition-colors cursor-pointer"
              >
                {tag}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* ── Divider ──────────────────────────────────────────── */}
      <div className="mx-auto max-w-3xl px-6 sm:px-8">
        <div className="h-px bg-border" />
      </div>

      {/* ── Content ──────────────────────────────────────────── */}
      <div className="mx-auto max-w-3xl px-6 sm:px-8 py-8">
        {articles.length === 0 ? (
          <div className="text-center py-24">
            <FileText className="mx-auto mb-4 size-12 text-muted-foreground/40" strokeWidth={1.5} />
            <h3 className="font-serif text-xl font-semibold text-foreground mb-2">
              Nothing here yet
            </h3>
            <p className="text-[15px] text-muted-foreground max-w-sm mx-auto leading-relaxed">
              Publish a page and toggle &ldquo;Share to Artifacts&rdquo; in the
              publish settings to have it appear here.
            </p>
            <Link
              href="/create"
              className="mt-6 inline-flex items-center rounded-full bg-accent px-5 py-2.5 text-[14px] font-semibold text-white transition-colors hover:bg-[#B5684E]"
            >
              Create your first artifact
            </Link>
          </div>
        ) : (
          <>
            {featured && (
              <div className="mb-4">
                <FeaturedArticle article={featured} />
              </div>
            )}

            {rest.length > 0 && (
              <div className="mt-6">
                {rest.map((article) => (
                  <ArticleCard key={article.id} article={article} />
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* ── Footer — minimal, own brand ──────────────────────── */}
      <footer className="mt-16">
        <div className="mx-auto max-w-3xl px-6 sm:px-8">
          <div className="border-t border-border py-8 flex items-center justify-between">
            <span className="font-serif text-[15px] font-semibold text-foreground">
              Artifacts
            </span>
            <div className="flex items-center gap-4 text-[13px] text-muted-foreground">
              <Link href="/create" className="hover:text-accent transition-colors">
                Create
              </Link>
              <Link href="/auth/login" className="hover:text-accent transition-colors">
                Sign in
              </Link>
            </div>
          </div>
        </div>
      </footer>
    </main>
  )
}
