import { Globe } from 'lucide-react'
import { getPublishedUrl } from '@/lib/share-url'

interface LivePillProps {
  slug: string
  /** Stop click propagation when the pill sits inside another clickable row. */
  stopPropagation?: boolean
}

/**
 * Small green "Live" anchor used wherever we surface a published doc:
 * the dashboard list rows, the recent-pages cards, and anywhere else
 * the user might want a one-click jump to the public URL.
 */
export function LivePill({ slug, stopPropagation = true }: LivePillProps) {
  return (
    <a
      href={getPublishedUrl(slug)}
      target="_blank"
      rel="noopener noreferrer"
      onClick={stopPropagation ? (e) => e.stopPropagation() : undefined}
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 hover:bg-emerald-200 text-[11px] font-medium leading-none flex-shrink-0 transition-colors"
      title={`Live at /site/${slug} — open in new tab`}
    >
      <Globe className="size-3" />
      Live
    </a>
  )
}
