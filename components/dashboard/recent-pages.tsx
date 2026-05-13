import Link from 'next/link'
import { Clock, FileText } from 'lucide-react'
import type { Document } from '@/lib/types'
import { LivePill } from '@/components/dashboard/live-pill'

interface RecentPagesProps {
  documents: Document[]
}

/**
 * Three large cards showing the user's most-recently-touched pages.
 * Sits above the All Pages list and gives returning users a one-click
 * jump back into whatever they were last working on.
 *
 * Caller decides whether to render — we expect them to skip this when
 * the user has fewer than 4 docs (otherwise this duplicates the list
 * below it). That gate lives in app/documents/page.tsx so this stays
 * a dumb display component.
 */
export function RecentPages({ documents }: RecentPagesProps) {
  const recent = documents.slice(0, 3)
  if (recent.length === 0) return null

  return (
    <section className="mx-auto max-w-6xl px-8 py-10 border-t" style={{ borderColor: 'var(--border)' }}>
      <p className="eyebrow mb-2">Pick up where you left off</p>
      <h2 className="font-serif text-2xl md:text-3xl font-semibold tracking-tight leading-[1.1] mb-6">
        Recent
      </h2>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {recent.map((doc) => (
          <RecentCard key={doc.id} doc={doc} />
        ))}
      </div>
    </section>
  )
}

function RecentCard({ doc }: { doc: Document }) {
  return (
    <Link
      href={`/documents/${doc.id}`}
      target="_blank"
      rel="noopener"
      className="group flex flex-col gap-3 p-5 rounded-xl border border-border bg-card hover:bg-muted/40 hover:border-border/80 transition-colors min-h-[140px]"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="size-9 rounded-lg bg-accent/10 text-accent flex items-center justify-center flex-shrink-0">
          <FileText className="size-5" />
        </div>
        {doc.published_at && doc.published_slug && (
          <LivePill slug={doc.published_slug} stopPropagation={false} />
        )}
      </div>
      <div className="flex-1">
        <div className="text-sm font-semibold line-clamp-2 group-hover:text-foreground">
          {doc.title || 'Untitled'}
        </div>
      </div>
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Clock className="size-3" />
        {new Date(doc.updated_at).toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        })}
      </div>
    </Link>
  )
}
