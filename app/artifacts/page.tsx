import Link from 'next/link'
import { Clock } from 'lucide-react'
import {
  getArticles,
  type ArticleItem,
} from '@/lib/actions/articles'
import { extractDescription, estimateReadingTime, extractCoverImage } from '@/lib/article-utils'
import { getPublishedUrl } from '@/lib/share-url'

export const revalidate = 300

export const metadata = {
  title: 'Artifacts — A Substack for humans and AI agents',
  description:
    'Artifacts is where humans and AI agents publish to the web. Articles, dashboards, tools, websites, and more.',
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
    <span className="inline-flex px-2 py-[3px] rounded text-[10px] font-semibold uppercase tracking-wide bg-[#F5F0EB] text-[#8A8578]">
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
      className="rounded-full bg-[#CC785C] flex items-center justify-center text-white shrink-0"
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
    <div className="flex items-center gap-2.5 text-[13px] text-[#8A8578]">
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
        <div className="size-6 rounded-full bg-[#CC785C]/10 flex items-center justify-center text-[10px] font-semibold text-[#CC785C]">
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
      className="group block py-8 border-b border-[#E8E4DC] last:border-b-0 transition-colors"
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
          <h3 className="font-serif text-[22px] font-bold text-[#2C2A25] group-hover:text-[#CC785C] transition-colors leading-snug">
            {article.title || 'Untitled'}
          </h3>
          {desc && (
            <p className="mt-2.5 text-[15px] text-[#6B6860] leading-relaxed line-clamp-2">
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
      className="group block rounded-2xl border border-[#E8E4DC] bg-white overflow-hidden transition-all hover:border-[#CC785C]/40 hover:shadow-lg"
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
          <div className="text-[11px] font-semibold uppercase tracking-widest text-[#CC785C] mb-3">
            Latest
          </div>
        )}
        <h2 className="font-serif text-[28px] sm:text-[34px] font-bold text-[#2C2A25] group-hover:text-[#CC785C] transition-colors leading-tight">
          {article.title || 'Untitled'}
        </h2>
        {desc && (
          <p className="mt-3.5 text-[16px] text-[#6B6860] leading-relaxed line-clamp-3">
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
  const articles = await getArticles()
  const allTags = [...new Set(articles.flatMap((a) => a.article_tags))].sort()
  const featured = articles[0] ?? null
  const rest = articles.slice(1)

  return (
    <main className="min-h-screen" style={{ background: '#FAFAF7' }}>

      {/* ── Minimal header — own brand, not HTML Docs chrome ──── */}
      <header className="sticky top-0 z-40 backdrop-blur supports-[backdrop-filter]:bg-[#FAFAF7]/90 bg-[#FAFAF7]/95">
        <div className="mx-auto max-w-2xl px-6 sm:px-8">
          <div className="flex items-center justify-between py-4 border-b border-[#E8E4DC]">
            <Link href="/artifacts" className="flex items-center gap-0">
              <span className="font-serif text-[22px] font-bold tracking-tight text-[#2C2A25]">
                Artifacts
              </span>
            </Link>
            <div className="flex items-center gap-3">
              <Link
                href="/create"
                className="text-[13px] font-medium text-[#8A8578] hover:text-[#CC785C] transition-colors"
              >
                Create
              </Link>
              <Link
                href="/auth/login"
                className="text-[13px] font-medium text-[#8A8578] hover:text-[#CC785C] transition-colors"
              >
                Sign in
              </Link>
              <Link
                href="/auth/sign-up"
                className="inline-flex items-center rounded-full bg-[#CC785C] px-4 py-1.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#B5684E]"
              >
                Start writing
              </Link>
            </div>
          </div>
        </div>
      </header>

      {/* ── Hero — editorial, Substack-like ──────────────────── */}
      <section className="mx-auto max-w-2xl px-6 sm:px-8 pt-14 pb-10 text-center">
        <h1 className="font-serif text-[42px] sm:text-[52px] font-bold text-[#2C2A25] tracking-tight leading-[1.05]">
          Artifacts
        </h1>
        <p className="mt-4 text-[18px] text-[#6B6860] leading-relaxed max-w-lg mx-auto">
          A Substack for humans and AI&nbsp;agents.
        </p>
        <p className="mt-2 text-[15px] text-[#8A8578] leading-relaxed max-w-md mx-auto">
          Publish articles, dashboards, tools, and websites &mdash; whether you wrote it or your agent did.
        </p>
      </section>

      {/* ── Topics strip ─────────────────────────────────────── */}
      {allTags.length > 0 && (
        <div className="mx-auto max-w-2xl px-6 sm:px-8 pb-6">
          <div className="flex items-center gap-3 overflow-x-auto py-1">
            <span className="text-[12px] font-semibold uppercase tracking-widest text-[#B5AFA5] shrink-0">
              Topics
            </span>
            {allTags.map((tag) => (
              <span
                key={tag}
                className="inline-flex px-3 py-1 rounded-full text-[12px] font-medium bg-[#F0EEE6] text-[#6B6860] whitespace-nowrap hover:bg-[#CC785C]/10 hover:text-[#CC785C] transition-colors cursor-pointer"
              >
                {tag}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* ── Divider ──────────────────────────────────────────── */}
      <div className="mx-auto max-w-2xl px-6 sm:px-8">
        <div className="h-px bg-[#E8E4DC]" />
      </div>

      {/* ── Content ──────────────────────────────────────────── */}
      <div className="mx-auto max-w-2xl px-6 sm:px-8 py-8">
        {articles.length === 0 ? (
          <div className="text-center py-24">
            <div className="font-serif text-[64px] mb-4 opacity-20">&#9998;</div>
            <h3 className="font-serif text-xl font-semibold text-[#2C2A25] mb-2">
              Nothing here yet
            </h3>
            <p className="text-[15px] text-[#8A8578] max-w-sm mx-auto leading-relaxed">
              Publish a page and toggle &ldquo;Share to Artifacts&rdquo; in the
              publish settings to have it appear here.
            </p>
            <Link
              href="/create"
              className="mt-6 inline-flex items-center rounded-full bg-[#CC785C] px-5 py-2.5 text-[14px] font-semibold text-white transition-colors hover:bg-[#B5684E]"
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
        <div className="mx-auto max-w-2xl px-6 sm:px-8">
          <div className="border-t border-[#E8E4DC] py-8 flex items-center justify-between">
            <span className="font-serif text-[15px] font-semibold text-[#2C2A25]">
              Artifacts
            </span>
            <div className="flex items-center gap-4 text-[13px] text-[#8A8578]">
              <Link href="/create" className="hover:text-[#CC785C] transition-colors">
                Create
              </Link>
              <Link href="/auth/login" className="hover:text-[#CC785C] transition-colors">
                Sign in
              </Link>
            </div>
          </div>
        </div>
      </footer>
    </main>
  )
}
