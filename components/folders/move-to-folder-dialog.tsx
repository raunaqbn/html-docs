'use client'

import { useEffect, useMemo, useState } from 'react'
import { Folder as FolderIcon, Home, Loader2, ChevronRight } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { getFolderTree } from '@/lib/actions/folders'
import type { Folder } from '@/lib/types'

/**
 * "Move to…" picker. Lists the user's folder tree (indented by depth) plus
 * a "My Documents" (root) option. Used to move both documents and folders.
 * `disabledIds` hides folders you can't move INTO (e.g. the folder being
 * moved and its descendants — the server also rejects cycles).
 */
export function MoveToFolderDialog({
  open,
  onOpenChange,
  title = 'Move to folder',
  currentFolderId,
  disabledIds = [],
  onMove,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title?: string
  currentFolderId?: string | null
  disabledIds?: string[]
  onMove: (folderId: string | null) => Promise<void> | void
}) {
  const [folders, setFolders] = useState<Folder[]>([])
  const [loading, setLoading] = useState(false)
  const [moving, setMoving] = useState(false)

  useEffect(() => {
    if (!open) return
    setLoading(true)
    getFolderTree()
      .then(setFolders)
      .finally(() => setLoading(false))
  }, [open])

  // Order folders as a depth-first tree so indentation reads correctly.
  const ordered = useMemo(() => buildTree(folders), [folders])
  const disabled = useMemo(() => new Set(disabledIds), [disabledIds])

  const handle = async (folderId: string | null) => {
    setMoving(true)
    try {
      await onMove(folderId)
      onOpenChange(false)
    } finally {
      setMoving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>

        <div className="max-h-80 overflow-y-auto rounded-lg border border-border">
          {/* Root */}
          <button
            disabled={moving || currentFolderId == null}
            onClick={() => handle(null)}
            className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm hover:bg-muted/50 disabled:opacity-40"
          >
            <Home className="size-4 text-muted-foreground" />
            My Documents
            {currentFolderId == null && (
              <span className="ml-auto text-xs text-muted-foreground">current</span>
            )}
          </button>

          {loading ? (
            <div className="flex items-center gap-2 px-3 py-6 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Loading folders…
            </div>
          ) : ordered.length === 0 ? (
            <p className="px-3 py-6 text-sm text-muted-foreground">
              No folders yet. Create one first.
            </p>
          ) : (
            ordered.map(({ folder, depth }) => {
              const isDisabled = moving || disabled.has(folder.id)
              const isCurrent = folder.id === currentFolderId
              return (
                <button
                  key={folder.id}
                  disabled={isDisabled || isCurrent}
                  onClick={() => handle(folder.id)}
                  style={{ paddingLeft: 12 + depth * 18 }}
                  className="flex w-full items-center gap-2 border-t border-border px-3 py-2.5 text-left text-sm hover:bg-muted/50 disabled:opacity-40"
                >
                  {depth > 0 && <ChevronRight className="size-3 text-muted-foreground/50" />}
                  <FolderIcon className="size-4 text-accent" />
                  <span className="truncate">{folder.title}</span>
                  {isCurrent && (
                    <span className="ml-auto text-xs text-muted-foreground">current</span>
                  )}
                </button>
              )
            })
          )}
        </div>

        <div className="flex justify-end">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={moving}>
            Cancel
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** Flatten folders into a depth-first list with depth for indentation. */
function buildTree(folders: Folder[]): { folder: Folder; depth: number }[] {
  const byParent = new Map<string | null, Folder[]>()
  for (const f of folders) {
    const key = f.parent_folder_id ?? null
    const arr = byParent.get(key) ?? []
    arr.push(f)
    byParent.set(key, arr)
  }
  const out: { folder: Folder; depth: number }[] = []
  const walk = (parent: string | null, depth: number) => {
    const kids = (byParent.get(parent) ?? []).sort((a, b) =>
      a.title.localeCompare(b.title),
    )
    for (const f of kids) {
      out.push({ folder: f, depth })
      walk(f.id, depth + 1)
    }
  }
  walk(null, 0)
  return out
}
