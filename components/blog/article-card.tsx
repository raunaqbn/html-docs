import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'
import type { BlogArticle } from '@/lib/blog'

export function ArticleCard({
  article,
  compact = false,
}: {
  article: BlogArticle
  compact?: boolean
}) {
  return (
    <article
      className={`group flex h-full flex-col border-t border-border ${
        compact ? 'pt-5' : 'pt-6'
      }`}
    >
      <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
        <span className="rounded-full bg-accent-soft px-2.5 py-1 text-foreground">
          {article.category}
        </span>
        <span>{article.readingTime}</span>
      </div>
      <h2
        className={`mt-4 font-serif font-semibold leading-tight tracking-[-0.02em] ${
          compact ? 'text-xl' : 'text-2xl'
        }`}
      >
        <Link
          href={`/blog/${article.slug}`}
          className="underline decoration-transparent decoration-2 underline-offset-4 transition-colors group-hover:decoration-citron-mark"
        >
          {article.title}
        </Link>
      </h2>
      <p className="mt-3 flex-1 text-sm leading-6 text-muted-foreground">
        {article.description}
      </p>
      <Link
        href={`/blog/${article.slug}`}
        className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-foreground"
        aria-label={`Read ${article.title}`}
      >
        Read guide
        <ArrowUpRight className="size-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
      </Link>
    </article>
  )
}
