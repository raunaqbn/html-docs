'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { ChevronDown, Folder as FolderIcon } from 'lucide-react'
import type { Folder } from '@/lib/types'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { useDocumentsLibrary } from '@/components/dashboard/documents-library-context'

export function SharedFoldersSection({ folders }: { folders: Folder[] }) {
  const [open, setOpen] = useState(true)
  const library = useDocumentsLibrary()
  const searchQuery = library?.searchQuery.trim().toLowerCase() ?? ''
  const isOpen = searchQuery ? true : open

  const visibleFolders = useMemo(() => {
    if (!searchQuery) return folders
    return folders.filter((folder) => folder.title.toLowerCase().includes(searchQuery))
  }, [folders, searchQuery])

  return (
    <Collapsible
      open={isOpen}
      onOpenChange={(nextOpen) => {
        if (!searchQuery) setOpen(nextOpen)
      }}
    >
      <div className="border-b border-border pb-3">
        <CollapsibleTrigger asChild>
          <button
            type="button"
            className="flex min-w-0 items-center gap-2 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal focus-visible:ring-offset-2"
          >
            <ChevronDown
              className={`size-4 shrink-0 text-muted-foreground transition-transform ${isOpen ? '' : '-rotate-90'}`}
            />
            <span className="truncate font-serif text-xl font-semibold">
              Folders shared with me
            </span>
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums text-muted-foreground">
              {searchQuery ? `${visibleFolders.length}/${folders.length}` : folders.length}
            </span>
          </button>
        </CollapsibleTrigger>
      </div>

      <CollapsibleContent className="pt-3">
        {visibleFolders.length > 0 ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {visibleFolders.map((folder) => (
              <Link
                key={folder.id}
                href={`/documents?folder=${folder.id}`}
                className="flex items-center gap-3 rounded-xl border border-border bg-card px-3 py-3 transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal focus-visible:ring-offset-2"
              >
                <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent/10">
                  <FolderIcon className="size-5 text-accent" />
                </div>
                <span className="min-w-0 flex-1 truncate text-sm font-medium">
                  {folder.title}
                </span>
              </Link>
            ))}
          </div>
        ) : (
          <p className="rounded-lg bg-muted/40 px-4 py-5 text-sm text-muted-foreground">
            No shared folders match “{library?.searchQuery.trim()}”.
          </p>
        )}
      </CollapsibleContent>
    </Collapsible>
  )
}
