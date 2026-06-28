'use client'

import { useEffect, useState } from 'react'
import { BarChart3, Eye, Users } from 'lucide-react'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  getDocumentViewStats,
  type DocumentViewStats,
} from '@/lib/actions/document-views'

/**
 * Owner-facing per-document view stats chip (F2, ported from meta_docs).
 * Shows a compact total-views count in the toolbar; the popover breaks it
 * down into total views vs unique viewers. Only mounted for the owner.
 *
 * `refreshKey` lets the parent re-pull stats after a view is recorded so
 * the number reflects the current session without a reload.
 */
export function ViewStats({
  documentId,
  refreshKey = 0,
}: {
  documentId: string
  refreshKey?: number
}) {
  const [stats, setStats] = useState<DocumentViewStats | null>(null)

  useEffect(() => {
    let cancelled = false
    getDocumentViewStats(documentId)
      .then((s) => {
        if (!cancelled) setStats(s)
      })
      .catch(() => {
        /* stats are best-effort; a failure just hides the chip */
      })
    return () => {
      cancelled = true
    }
  }, [documentId, refreshKey])

  // Nothing to show until at least one view is recorded.
  if (!stats || stats.totalViews === 0) return null

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs text-muted-foreground hover:bg-secondary transition-colors"
          title="View stats"
        >
          <Eye className="size-3.5" />
          <span className="tabular-nums font-medium">
            {stats.totalViews.toLocaleString()}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-60 p-0">
        <div className="flex items-center gap-2 border-b border-border px-4 py-3 text-sm font-medium">
          <BarChart3 className="size-4 text-muted-foreground" />
          View stats
        </div>
        <div className="divide-y divide-border">
          <div className="flex items-center justify-between px-4 py-2.5 text-sm">
            <span className="flex items-center gap-2 text-muted-foreground">
              <Eye className="size-4" /> Total views
            </span>
            <span className="tabular-nums font-medium">
              {stats.totalViews.toLocaleString()}
            </span>
          </div>
          <div className="flex items-center justify-between px-4 py-2.5 text-sm">
            <span className="flex items-center gap-2 text-muted-foreground">
              <Users className="size-4" /> Unique viewers
            </span>
            <span className="tabular-nums font-medium">
              {stats.uniqueViewers.toLocaleString()}
            </span>
          </div>
        </div>
        <p className="px-4 py-2.5 text-xs text-muted-foreground">
          Counts signed-in viewers only. Visible to you as the owner.
        </p>
      </PopoverContent>
    </Popover>
  )
}
