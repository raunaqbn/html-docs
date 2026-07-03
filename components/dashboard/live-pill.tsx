import { getPublishedUrl } from '@/lib/share-url'

interface LivePillProps {
  slug: string
  /** Stop click propagation when the pill sits inside another clickable row. */
  stopPropagation?: boolean
}

/**
 * "Live" status anchor used wherever we surface a published doc — a
 * green dot + mono word (design system: statuses are dots + words,
 * never filled pills; green is reserved for the live/published state).
 */
export function LivePill({ slug, stopPropagation = true }: LivePillProps) {
  return (
    <a
      href={getPublishedUrl(slug)}
      target="_blank"
      rel="noopener noreferrer"
      onClick={stopPropagation ? (e) => e.stopPropagation() : undefined}
      className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 font-mono text-[11px] leading-none flex-shrink-0 transition-colors hover:bg-muted"
      style={{ color: 'var(--callout-green)' }}
      title={`Live at /site/${slug} — open in new tab`}
    >
      <span className="size-1.5 rounded-full" style={{ background: 'var(--callout-green)' }} />
      live
    </a>
  )
}
