'use client'

import { useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Trash2, FileText, Search, Pencil, FolderInput } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { EditableTitle } from '@/components/editable-title'
import { LivePill } from '@/components/dashboard/live-pill'
import { MoveToFolderDialog } from '@/components/folders/move-to-folder-dialog'
import {
  deleteDocument,
  updateDocumentTitle,
} from '@/lib/actions/documents'
import { moveDocumentToFolder } from '@/lib/actions/folders'
import type { Document } from '@/lib/types'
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

interface DocumentsListProps {
  initialDocuments: Document[]
  /** Show a "Move to folder" action per row (dashboard/folder views). */
  enableMove?: boolean
}

export function DocumentsList({ initialDocuments, enableMove = false }: DocumentsListProps) {
  const router = useRouter()
  const [documents, setDocuments] = useState(initialDocuments)
  const [searchQuery, setSearchQuery] = useState('')
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; title: string } | null>(null)
  const [moveTarget, setMoveTarget] = useState<Document | null>(null)

  const filteredDocuments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return documents.filter((doc) => {
      if (q && !doc.title.toLowerCase().includes(q)) return false
      return true
    })
  }, [documents, searchQuery])

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    const { id } = deleteTarget
    setDeletingId(id)
    setDeleteTarget(null)
    try {
      await deleteDocument(id)
      setDocuments((prev) => prev.filter((doc) => doc.id !== id))
    } catch (error) {
      console.error('[v0] Delete document error:', error)
      toast.error('Failed to delete page')
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
        <p className="eyebrow">Pick up where you left off</p>

        <div className="relative w-full sm:w-64">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
          <Input
            placeholder="Search pages..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10 bg-muted/50 border-0 focus-visible:ring-1 focus-visible:ring-citron-signal"
          />
        </div>
      </div>

      {filteredDocuments.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-12 text-center">
          <div className="size-16 rounded-full bg-muted flex items-center justify-center mx-auto mb-4">
            <FileText className="size-8 text-muted-foreground" />
          </div>
          <h3 className="text-lg font-medium mb-2">
            {documents.length === 0 ? 'No pages yet' : 'No results found'}
          </h3>
          <p className="text-sm text-muted-foreground">
            {documents.length === 0
              ? 'Use the buttons above to create or import a page.'
              : 'Try a different search query.'}
          </p>
        </div>
      ) : (
        // Cap the list height so a large library doesn't push the
        // "Shared with me" section far down the page — it scrolls
        // internally once it's taller than ~60vh. Short lists keep
        // their natural height (the cap simply never engages).
        <div className="divide-y divide-border rounded-2xl border border-border overflow-y-auto max-h-[60vh] bg-card">
          {filteredDocuments.map((doc) => (
            <DocumentRow
              key={doc.id}
              doc={doc}
              isDeleting={deletingId === doc.id}
              onRename={async (next) => {
                const previous = doc.title
                setDocuments((prev) =>
                  prev.map((d) => (d.id === doc.id ? { ...d, title: next } : d)),
                )
                try {
                  await updateDocumentTitle(doc.id, next)
                } catch (e) {
                  setDocuments((prev) =>
                    prev.map((d) => (d.id === doc.id ? { ...d, title: previous } : d)),
                  )
                  toast.error("Couldn't rename page")
                  throw e
                }
              }}
              onDelete={() => setDeleteTarget({ id: doc.id, title: doc.title })}
              onMove={enableMove ? () => setMoveTarget(doc) : undefined}
            />
          ))}
        </div>
      )}

      {moveTarget && (
        <MoveToFolderDialog
          open={!!moveTarget}
          onOpenChange={(o) => !o && setMoveTarget(null)}
          title={`Move "${moveTarget.title || 'Untitled'}"`}
          currentFolderId={moveTarget.folder_id ?? null}
          onMove={async (dest) => {
            const ok = await moveDocumentToFolder(moveTarget.id, dest)
            if (!ok) {
              toast.error('Could not move document')
            } else {
              // Remove from the current view (it moved elsewhere) + refresh.
              setDocuments((prev) => prev.filter((d) => d.id !== moveTarget.id))
              router.refresh()
            }
            setMoveTarget(null)
          }}
        />
      )}

      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this page?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete{' '}
              <span className="font-medium text-foreground">
                {deleteTarget?.title || 'this page'}
              </span>{' '}
              and all of its comments, suggestions, and version history. This
              action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDelete}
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

interface DocumentRowProps {
  doc: Document
  isDeleting: boolean
  onRename: (next: string) => Promise<void>
  onDelete: () => void
  onMove?: () => void
}

/**
 * Row click opens the editor in a NEW TAB. Drive-style — the dashboard
 * stays as the persistent base, so the user can return to scan their
 * pages without losing their place. The whole row is a real <a target=
 * "_blank"> so middle-click / cmd-click / right-click "Open in new
 * tab" all behave like real anchor links.
 *
 * Inline rename + delete buttons sit on top of the anchor and stop
 * propagation so they don't trigger the navigation.
 */
function DocumentRow({
  doc,
  isDeleting,
  onRename,
  onDelete,
  onMove,
}: DocumentRowProps) {
  const titleRef = useRef<{ startEditing: () => void } | null>(null)
  const [editing, setEditing] = useState(false)

  return (
    <div className="relative flex items-center justify-between p-4 sm:p-6 hover:bg-muted/30 transition-colors group">
      {/* Full-row anchor sits behind the inline controls. Hidden when
          the title is being renamed so click events flow to the input. */}
      {!editing && (
        <a
          href={`/documents/${doc.id}`}
          target="_blank"
          rel="noopener"
          className="absolute inset-0 z-0"
          aria-label={`Open ${doc.title || 'Untitled'} in a new tab`}
        />
      )}

      <div className="relative z-10 flex items-center gap-4 flex-1 min-w-0 pointer-events-none">
        <div className="size-12 rounded-lg bg-accent/10 flex items-center justify-center flex-shrink-0">
          <FileText className="size-6 text-accent" />
        </div>
        <div className="min-w-0 flex-1">
          {/* Title is NOT click-to-edit — renaming is only via the pencil
              icon (editOnClick=false). When not editing, the title row lets
              clicks fall through to the full-row anchor so clicking the name
              opens the doc instead of accidentally renaming it. When editing,
              re-enable pointer events so the input itself is interactive. */}
          <div
            className={
              'flex items-center gap-2 min-w-0 ' +
              (editing ? 'pointer-events-auto' : 'pointer-events-none')
            }
          >
            <EditableTitle
              ref={titleRef}
              as="h3"
              value={doc.title}
              onSave={onRename}
              onEditingChange={setEditing}
              editOnClick={false}
              placeholder="Untitled"
              className="font-medium text-foreground truncate text-base"
            />
            {doc.published_at && doc.published_slug && (
              <span className="pointer-events-auto">
                <LivePill slug={doc.published_slug} />
              </span>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            {new Date(doc.updated_at).toLocaleDateString('en-US', {
              month: 'short',
              day: 'numeric',
              year: 'numeric',
            })}
          </p>
        </div>
      </div>

      <div className="relative z-10 ml-4 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
        {onMove && (
          <button
            onClick={(e) => {
              e.stopPropagation()
              e.preventDefault()
              onMove()
            }}
            className="p-2 rounded-lg hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors flex-shrink-0 cursor-pointer"
            title="Move to folder"
          >
            <FolderInput className="size-4" />
          </button>
        )}
        <button
          onClick={(e) => {
            e.stopPropagation()
            e.preventDefault()
            titleRef.current?.startEditing()
          }}
          className="p-2 rounded-lg hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors flex-shrink-0 cursor-pointer"
          title="Rename page"
        >
          <Pencil className="size-4" />
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation()
            e.preventDefault()
            onDelete()
          }}
          disabled={isDeleting}
          className="p-2 rounded-lg hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex-shrink-0 cursor-pointer"
          title="Delete page"
        >
          <Trash2 className="size-5" />
        </button>
      </div>
    </div>
  )
}
