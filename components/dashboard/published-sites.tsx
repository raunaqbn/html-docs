'use client'

import { useMemo, useState, useTransition } from 'react'
import { Globe, Search, EllipsisVertical, Unplug } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { LivePill } from '@/components/dashboard/live-pill'
import { SkillGuideChip } from '@/components/dashboard/skill-guide-chip'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { unpublishDocument } from '@/lib/actions/publish'
import { useRouter } from 'next/navigation'
import type { Document } from '@/lib/types'

interface PublishedSitesListProps {
  sites: Document[]
}

/**
 * Published Sites grid — shows published docs as visual cards.
 *
 * - Primary card click → opens the editor (/documents/<id>) in a new tab
 * - LivePill → opens the live site (/site/<slug>) in a new tab
 */
export function PublishedSitesList({ sites }: PublishedSitesListProps) {
  const [searchQuery, setSearchQuery] = useState('')

  const filteredSites = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return sites
    return sites.filter((doc) => {
      const title = doc.title.toLowerCase()
      const slug = doc.published_slug?.toLowerCase() ?? ''
      return title.includes(q) || slug.includes(q)
    })
  }, [sites, searchQuery])

  return (
    <div className="space-y-5">
      {/* Header row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="eyebrow mb-1">Published Sites</p>
          <p className="text-sm text-muted-foreground">
            {sites.length} {sites.length === 1 ? 'site' : 'sites'} live
          </p>
        </div>

        <div className="flex w-full flex-col items-start gap-2 sm:w-auto sm:flex-row sm:items-center">
          <SkillGuideChip artifact="published sites" />
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
            <Input
              placeholder="Search published sites..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="border-0 bg-muted/50 pl-10 focus-visible:ring-1 focus-visible:ring-citron-signal"
            />
          </div>
        </div>
      </div>

      {/* Empty state */}
      {filteredSites.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-12 text-center">
          <div className="size-16 rounded-full bg-muted flex items-center justify-center mx-auto mb-4">
            <Globe className="size-8 text-muted-foreground" />
          </div>
          <h3 className="text-lg font-medium mb-2">
            {sites.length === 0 ? 'No published sites yet' : 'No results found'}
          </h3>
          <p className="text-sm text-muted-foreground max-w-sm mx-auto">
            {sites.length === 0
              ? 'Publish a page from the editor to see it here. Published sites are live at /site/your-slug.'
              : 'Try a different search query.'}
          </p>
        </div>
      ) : (
        /* Card grid */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredSites.map((doc) => (
            <SiteCard key={doc.id} doc={doc} />
          ))}
        </div>
      )}
    </div>
  )
}

function SiteCard({ doc }: { doc: Document }) {
  const slug = doc.published_slug!
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  const handleUnpublish = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (!confirm(`Unpublish "${doc.title || 'Untitled'}"? The live URL /site/${slug} will stop working.`)) return
    startTransition(async () => {
      const result = await unpublishDocument(doc.id)
      if (result.ok) {
        router.refresh()
      } else {
        alert(result.error)
      }
    })
  }

  return (
    <div className="group relative rounded-xl border border-border bg-card overflow-hidden transition-all hover:border-accent/40 hover:shadow-md hover:-translate-y-0.5">
      {/* Preview area with real iframe */}
      <a
        href={`/documents/${doc.id}`}
        target="_blank"
        rel="noopener"
        className="block"
      >
        <div className="relative h-[152px] bg-muted overflow-hidden">
          <div className="absolute inset-2 rounded-md bg-card shadow-sm overflow-hidden border border-border/50">
            {/* Title bar — the URL is the information */}
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-muted/60 border-b border-border/50">
              <span className="text-[8px] font-mono text-muted-foreground truncate">
                html-docs.com/site/{slug}
              </span>
            </div>
            {/* Live iframe preview */}
            <div className="relative w-full" style={{ height: 'calc(100% - 24px)' }}>
              <iframe
                src={`/site/${slug}`}
                title={doc.title || 'Preview'}
                className="absolute top-0 left-0 border-0"
                style={{
                  width: '400%',
                  height: '400%',
                  transform: 'scale(0.25)',
                  transformOrigin: 'top left',
                  pointerEvents: 'none',
                }}
                loading="lazy"
                sandbox="allow-same-origin"
                tabIndex={-1}
              />
            </div>
          </div>
        </div>
      </a>

      {/* Card body */}
      <div className="px-4 py-3 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <a
            href={`/documents/${doc.id}`}
            target="_blank"
            rel="noopener"
            className="flex-1 min-w-0"
          >
            <h3 className="font-serif text-[15px] font-semibold text-foreground leading-snug truncate group-hover:text-accent transition-colors">
              {doc.title || 'Untitled'}
            </h3>
          </a>

          {/* Actions menu */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                className="shrink-0 size-7 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-colors opacity-0 group-hover:opacity-100"
                onClick={(e) => e.stopPropagation()}
              >
                <EllipsisVertical className="size-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem
                onClick={handleUnpublish}
                disabled={isPending}
                className="cursor-pointer text-destructive focus:text-destructive"
              >
                <Unplug className="mr-2 size-4" />
                {isPending ? 'Unpublishing...' : 'Unpublish'}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <div className="flex items-center gap-2">
          <LivePill slug={slug} />
          <span className="text-[11px] font-mono text-muted-foreground truncate">
            /site/{slug}
          </span>
        </div>

        <p className="text-xs text-muted-foreground">
          Updated{' '}
          {new Date(doc.updated_at).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          })}
        </p>
      </div>
    </div>
  )
}
