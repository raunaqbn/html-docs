'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  Folder as FolderIcon,
  FolderPlus,
  Home,
  ChevronDown,
  ChevronRight,
  MoreVertical,
  Pencil,
  Share2,
  FolderInput,
  Trash2,
  Globe,
} from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { CreateFolderDialog } from '@/components/folders/create-folder-dialog'
import { MoveToFolderDialog } from '@/components/folders/move-to-folder-dialog'
import { FolderShareDialog } from '@/components/folders/folder-share-dialog'
import { PublishSiteDialog } from '@/components/sites/publish-site-dialog'
import { renameFolder, deleteFolder, moveFolder } from '@/lib/actions/folders'
import type { Folder } from '@/lib/types'
import { toast } from 'sonner'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { useDocumentsLibrary } from '@/components/dashboard/documents-library-context'

export interface Crumb {
  id: string
  title: string
}

/**
 * Drive-style folder browser: breadcrumbs, a "New folder" action, and a
 * grid of folder cards for the current location. Documents are rendered
 * separately by the page (DocumentsList) beneath this.
 */
export function FolderBrowser({
  breadcrumb,
  currentFolderId,
  currentFolderTitle,
  subfolders,
}: {
  breadcrumb: Crumb[]
  currentFolderId: string | null
  currentFolderTitle?: string | null
  subfolders: Folder[]
}) {
  const router = useRouter()
  const [creating, setCreating] = useState(false)
  const [shareTarget, setShareTarget] = useState<Folder | null>(null)
  const [moveTarget, setMoveTarget] = useState<Folder | null>(null)
  const [renameTarget, setRenameTarget] = useState<Folder | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<Folder | null>(null)
  const [siteTarget, setSiteTarget] = useState<Folder | null>(null)
  const [foldersOpen, setFoldersOpen] = useState(true)
  const library = useDocumentsLibrary()
  const searchQuery = library?.searchQuery.trim().toLowerCase() ?? ''
  const isFoldersOpen = searchQuery ? true : foldersOpen

  const visibleFolders = useMemo(() => {
    if (!searchQuery) return subfolders
    return subfolders.filter((folder) => folder.title.toLowerCase().includes(searchQuery))
  }, [searchQuery, subfolders])

  const refresh = () => router.refresh()

  const submitRename = async () => {
    if (!renameTarget) return
    const next = renameValue.trim()
    const target = renameTarget
    setRenameTarget(null)
    if (!next || next === target.title) return
    const ok = await renameFolder(target.id, next)
    if (!ok) toast.error('Could not rename folder')
    refresh()
  }

  const confirmDelete = async () => {
    if (!deleteTarget) return
    const id = deleteTarget.id
    setDeleteTarget(null)
    const ok = await deleteFolder(id)
    if (!ok) toast.error('Could not delete folder')
    refresh()
  }

  return (
    <div className="space-y-5">
      {/* Breadcrumb + New folder */}
      <div className="flex items-center justify-between gap-3">
        <nav className="flex items-center gap-1 text-sm min-w-0">
          <Link
            href="/documents"
            className="flex items-center gap-1.5 rounded px-1.5 py-1 text-muted-foreground hover:bg-muted/60 hover:text-foreground"
          >
            <Home className="size-4" />
            My Documents
          </Link>
          {breadcrumb.map((c, i) => {
            const isLast = i === breadcrumb.length - 1
            return (
              <span key={c.id} className="flex items-center gap-1 min-w-0">
                <ChevronRight className="size-3.5 shrink-0 text-muted-foreground/50" />
                {isLast ? (
                  <span className="truncate px-1.5 py-1 font-medium text-foreground">{c.title}</span>
                ) : (
                  <Link
                    href={`/documents?folder=${c.id}`}
                    className="truncate rounded px-1.5 py-1 text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                  >
                    {c.title}
                  </Link>
                )}
              </span>
            )
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          {currentFolderId && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  setSiteTarget({
                    id: currentFolderId,
                    title: currentFolderTitle || 'Folder',
                  } as Folder)
                }
              >
                <Globe className="size-4" /> Publish as site
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  setShareTarget({
                    id: currentFolderId,
                    title: currentFolderTitle || 'Folder',
                  } as Folder)
                }
              >
                <Share2 className="size-4" /> Share
              </Button>
            </>
          )}
          <Button size="sm" onClick={() => setCreating(true)}>
            <FolderPlus className="size-4" /> New folder
          </Button>
        </div>
      </div>

      <Collapsible
        open={isFoldersOpen}
        onOpenChange={(open) => {
          if (!searchQuery) setFoldersOpen(open)
        }}
      >
        <div className="border-b border-border pb-3">
          <CollapsibleTrigger asChild>
            <button
              type="button"
              className="group flex min-w-0 items-center gap-2 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal focus-visible:ring-offset-2"
            >
              <ChevronDown
                className={`size-4 shrink-0 text-muted-foreground transition-transform ${isFoldersOpen ? '' : '-rotate-90'}`}
              />
              <span className="font-serif text-xl font-semibold">Folders</span>
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums text-muted-foreground">
                {searchQuery ? `${visibleFolders.length}/${subfolders.length}` : subfolders.length}
              </span>
            </button>
          </CollapsibleTrigger>
        </div>

        <CollapsibleContent className="pt-3">
          {visibleFolders.length > 0 ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {visibleFolders.map((folder) => (
            <div
              key={folder.id}
              className="group relative flex items-center gap-3 rounded-xl border border-border bg-card px-3 py-3 transition-colors hover:bg-muted/40"
            >
              <Link
                href={`/documents?folder=${folder.id}`}
                className="absolute inset-0 z-0"
                aria-label={`Open folder ${folder.title}`}
              />
              <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent/10">
                <FolderIcon className="size-5 text-accent" />
              </div>
              <span className="pointer-events-none z-10 min-w-0 flex-1 truncate text-sm font-medium">
                {folder.title}
              </span>
              <div className="relative z-10 sm:opacity-0 transition-opacity sm:group-hover:opacity-100">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      className="rounded-md p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
                      aria-label="Folder actions"
                    >
                      <MoreVertical className="size-4" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem asChild>
                      <Link href={`/documents?folder=${folder.id}`}>
                        <FolderIcon className="size-4" /> Open
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => {
                        setRenameValue(folder.title)
                        setRenameTarget(folder)
                      }}
                    >
                      <Pencil className="size-4" /> Rename
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setShareTarget(folder)}>
                      <Share2 className="size-4" /> Share
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setSiteTarget(folder)}>
                      <Globe className="size-4" /> Publish as site
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setMoveTarget(folder)}>
                      <FolderInput className="size-4" /> Move
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      className="text-destructive focus:text-destructive"
                      onClick={() => setDeleteTarget(folder)}
                    >
                      <Trash2 className="size-4" /> Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>
              ))}
            </div>
          ) : searchQuery && subfolders.length > 0 ? (
            <p className="rounded-lg bg-muted/40 px-4 py-5 text-sm text-muted-foreground">
              No folders match “{library?.searchQuery.trim()}”.
            </p>
          ) : null}
        </CollapsibleContent>
      </Collapsible>

      {/* Dialogs */}
      <CreateFolderDialog
        open={creating}
        onOpenChange={setCreating}
        parentFolderId={currentFolderId}
        onCreated={refresh}
      />

      {shareTarget && (
        <FolderShareDialog
          open={!!shareTarget}
          onOpenChange={(o) => !o && setShareTarget(null)}
          folderId={shareTarget.id}
          folderTitle={shareTarget.title}
          initialVisibility={shareTarget.visibility ?? 'private'}
        />
      )}

      {siteTarget && (
        <PublishSiteDialog
          open={!!siteTarget}
          onOpenChange={(o) => !o && setSiteTarget(null)}
          folderId={siteTarget.id}
          folderTitle={siteTarget.title}
        />
      )}

      {moveTarget && (
        <MoveToFolderDialog
          open={!!moveTarget}
          onOpenChange={(o) => !o && setMoveTarget(null)}
          title={`Move "${moveTarget.title}"`}
          currentFolderId={moveTarget.parent_folder_id ?? null}
          disabledIds={[moveTarget.id]}
          onMove={async (dest) => {
            const ok = await moveFolder(moveTarget.id, dest)
            if (!ok) toast.error('Could not move folder (cycles are not allowed)')
            setMoveTarget(null)
            refresh()
          }}
        />
      )}

      {/* Rename dialog */}
      <AlertDialog open={!!renameTarget} onOpenChange={(o) => !o && setRenameTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Rename folder</AlertDialogTitle>
          </AlertDialogHeader>
          <Input
            autoFocus
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void submitRename()
            }}
          />
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={submitRename}>Save</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete confirm */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this folder?</AlertDialogTitle>
            <AlertDialogDescription>
              <span className="font-medium text-foreground">{deleteTarget?.title}</span> and its
              subfolders will be removed. The documents inside are <b>not</b> deleted — they move
              back to My Documents.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
