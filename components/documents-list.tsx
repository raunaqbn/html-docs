'use client'

import { useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  Trash2,
  FileText,
  Search,
  Pencil,
  FolderInput,
  FolderMinus,
  List,
  LayoutGrid,
  X as XIcon,
} from 'lucide-react'
import { Input } from '@/components/ui/input'
import { EditableTitle } from '@/components/editable-title'
import { LivePill } from '@/components/dashboard/live-pill'
import { MoveToFolderDialog } from '@/components/folders/move-to-folder-dialog'
import {
  deleteDocument,
  updateDocumentTitle,
  removeSharedDocument,
} from '@/lib/actions/documents'
import { moveDocumentToFolder } from '@/lib/actions/folders'
import { setDocumentWorkspace } from '@/lib/actions/workspaces'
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
  /** "Shared with me" mode: rows link to share URLs, actions are
   *  limited to "remove from shared" instead of rename/delete/move. */
  sharedMode?: boolean
  /** Eyebrow text above the list. Defaults to "Pick up where you left off". */
  eyebrow?: string
  /** When set, each row gets a "Remove from workspace" action. */
  workspaceId?: string
}

export function DocumentsList({ initialDocuments, enableMove = false, sharedMode = false, eyebrow, workspaceId }: DocumentsListProps) {
  const router = useRouter()
  const [documents, setDocuments] = useState(initialDocuments)
  const [searchQuery, setSearchQuery] = useState('')
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; title: string } | null>(null)
  const [moveTarget, setMoveTarget] = useState<Document | null>(null)
  const [removingId, setRemovingId] = useState<string | null>(null)
  const [removingWsId, setRemovingWsId] = useState<string | null>(null)
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('grid')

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

  const handleRename = async (doc: Document, next: string) => {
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
  }

  /** Remove a doc from "Shared with me" (does not revoke access). */
  const handleRemoveShared = async (doc: Document) => {
    setRemovingId(doc.id)
    const previous = documents
    setDocuments((prev) => prev.filter((d) => d.id !== doc.id))
    try {
      await removeSharedDocument(doc.id)
    } catch {
      setDocuments(previous)
      toast.error("Couldn't remove from Shared with me")
    } finally {
      setRemovingId(null)
    }
  }

  /** Remove a doc from its workspace (set workspace_id = null). */
  const handleRemoveFromWorkspace = async (doc: Document) => {
    setRemovingWsId(doc.id)
    const previous = documents
    setDocuments((prev) => prev.filter((d) => d.id !== doc.id))
    try {
      await setDocumentWorkspace(doc.id, null)
      router.refresh()
    } catch {
      setDocuments(previous)
      toast.error("Couldn't remove from workspace")
    } finally {
      setRemovingWsId(null)
    }
  }

  return (
    <div className="space-y-4">
      {/* Header bar: eyebrow, view toggle, search */}
      <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
        <p className="eyebrow">{eyebrow ?? 'Pick up where you left off'}</p>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          {/* View mode toggle */}
          <div className="flex items-center rounded-lg border border-border bg-muted/30 p-0.5">
            <button
              onClick={() => setViewMode('list')}
              className={
                'p-1.5 rounded-md transition-colors cursor-pointer ' +
                (viewMode === 'list'
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground')
              }
              title="List view"
              aria-label="List view"
            >
              <List className="size-4" />
            </button>
            <button
              onClick={() => setViewMode('grid')}
              className={
                'p-1.5 rounded-md transition-colors cursor-pointer ' +
                (viewMode === 'grid'
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground')
              }
              title="Grid view"
              aria-label="Grid view"
            >
              <LayoutGrid className="size-4" />
            </button>
          </div>

          <div className="relative flex-1 sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
            <Input
              placeholder="Search pages..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10 bg-muted/50 border-0 focus-visible:ring-1 focus-visible:ring-citron-signal"
            />
          </div>
        </div>
      </div>

      {filteredDocuments.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-12 text-center">
          <div className="size-16 rounded-full bg-muted flex items-center justify-center mx-auto mb-4">
            <FileText className="size-8 text-muted-foreground" />
          </div>
          <h3 className="text-lg font-medium mb-2">
            {documents.length === 0
              ? (sharedMode ? 'Nothing shared with you yet' : 'No pages yet')
              : 'No results found'}
          </h3>
          <p className="text-sm text-muted-foreground">
            {documents.length === 0
              ? (sharedMode
                  ? 'Files that teammates share with you will show up here.'
                  : 'Use the buttons above to create or import a page.')
              : 'Try a different search query.'}
          </p>
        </div>
      ) : viewMode === 'list' ? (
        /* ── List view: compact rows ── */
        <div className="divide-y divide-border rounded-2xl border border-border overflow-y-auto max-h-[60vh] bg-card">
          {filteredDocuments.map((doc) => (
            <DocumentRow
              key={doc.id}
              doc={doc}
              isDeleting={deletingId === doc.id}
              onRename={sharedMode ? undefined : (next) => handleRename(doc, next)}
              onDelete={sharedMode ? undefined : () => setDeleteTarget({ id: doc.id, title: doc.title })}
              onMove={enableMove && !sharedMode ? () => setMoveTarget(doc) : undefined}
              onRemoveShared={sharedMode ? () => handleRemoveShared(doc) : undefined}
              onRemoveFromWorkspace={workspaceId ? () => handleRemoveFromWorkspace(doc) : undefined}
              isRemoving={removingId === doc.id || removingWsId === doc.id}
              href={sharedMode ? shareHref(doc) : undefined}
            />
          ))}
        </div>
      ) : (
        /* ── Grid / tile view ── */
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 max-h-[60vh] overflow-y-auto">
          {filteredDocuments.map((doc) => (
            <DocumentTile
              key={doc.id}
              doc={doc}
              isDeleting={deletingId === doc.id}
              onRename={sharedMode ? undefined : (next) => handleRename(doc, next)}
              onDelete={sharedMode ? undefined : () => setDeleteTarget({ id: doc.id, title: doc.title })}
              onMove={enableMove && !sharedMode ? () => setMoveTarget(doc) : undefined}
              onRemoveShared={sharedMode ? () => handleRemoveShared(doc) : undefined}
              onRemoveFromWorkspace={workspaceId ? () => handleRemoveFromWorkspace(doc) : undefined}
              isRemoving={removingId === doc.id || removingWsId === doc.id}
              href={sharedMode ? shareHref(doc) : undefined}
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

/* ================================================================== */
/*  Shared helpers                                                     */
/* ================================================================== */

/**
 * Build a working share link for a "Shared with me" row from the doc's
 * current sharing fields. Prefer the clean /s/<code> link; fall back to
 * the long /d/<id>?token=... form for docs that never got a code.
 */
function shareHref(doc: Document): string {
  if (doc.share_code) return `/s/${doc.share_code}`
  if (doc.visibility === 'unlisted' && doc.share_token) {
    return `/d/${doc.id}?token=${encodeURIComponent(doc.share_token)}`
  }
  return `/d/${doc.id}`
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

/** Returns Tailwind classes for the icon container + icon color. */
function iconColors(doc: Document) {
  if (doc.published_at) {
    return { container: 'bg-teal-50 text-teal-600', icon: 'text-teal-600' }
  }
  return { container: 'bg-blue-50 text-blue-600', icon: 'text-blue-600' }
}

/* ================================================================== */
/*  List-view row (compact, Google-Drive-style)                        */
/* ================================================================== */

interface DocumentRowProps {
  doc: Document
  isDeleting: boolean
  onRename?: (next: string) => Promise<void>
  onDelete?: () => void
  onMove?: () => void
  /** "Remove from Shared with me" action — shared mode only. */
  onRemoveShared?: () => void
  /** Remove doc from its workspace. */
  onRemoveFromWorkspace?: () => void
  isRemoving?: boolean
  /** Override the default /documents/<id> href. */
  href?: string
}

function DocumentRow({
  doc,
  isDeleting,
  onRename,
  onDelete,
  onMove,
  onRemoveShared,
  onRemoveFromWorkspace,
  isRemoving,
  href,
}: DocumentRowProps) {
  const titleRef = useRef<{ startEditing: () => void } | null>(null)
  const [editing, setEditing] = useState(false)
  const colors = iconColors(doc)

  return (
    <div className="relative flex items-center justify-between px-3 py-2 sm:px-4 sm:py-2.5 hover:bg-muted/30 transition-colors group">
      {/* Full-row anchor behind inline controls. Hidden during rename. */}
      {!editing && (
        <a
          href={href ?? `/documents/${doc.id}`}
          target="_blank"
          rel="noopener"
          className="absolute inset-0 z-0"
          aria-label={`Open ${doc.title || 'Untitled'} in a new tab`}
        />
      )}

      <div className="relative z-10 flex items-center gap-3 flex-1 min-w-0 pointer-events-none">
        <div
          className={
            'size-8 rounded-md flex items-center justify-center flex-shrink-0 ' +
            colors.container
          }
        >
          <FileText className={'size-4 ' + colors.icon} />
        </div>

        <div className="min-w-0 flex-1 flex items-center gap-2">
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
              readOnly={!onRename}
              placeholder="Untitled"
              className="font-medium text-foreground truncate text-sm"
            />
          </div>

          {doc.published_at && doc.published_slug && (
            <span className="pointer-events-auto flex-shrink-0">
              <LivePill slug={doc.published_slug} />
            </span>
          )}

          <span className="text-xs text-muted-foreground flex-shrink-0 pointer-events-none hidden sm:inline">
            ·
          </span>
          <span className="text-xs text-muted-foreground flex-shrink-0 pointer-events-none hidden sm:inline">
            {formatDate(doc.updated_at)}
          </span>
        </div>
      </div>

      <div className="relative z-10 ml-4 flex items-center gap-0.5 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
        {onMove && (
          <button
            onClick={(e) => {
              e.stopPropagation()
              e.preventDefault()
              onMove()
            }}
            className="p-1.5 rounded-md hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors flex-shrink-0 cursor-pointer"
            title="Move to folder"
          >
            <FolderInput className="size-3.5" />
          </button>
        )}
        {onRename && (
          <button
            onClick={(e) => {
              e.stopPropagation()
              e.preventDefault()
              titleRef.current?.startEditing()
            }}
            className="p-1.5 rounded-md hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors flex-shrink-0 cursor-pointer"
            title="Rename page"
          >
            <Pencil className="size-3.5" />
          </button>
        )}
        {onDelete && (
          <button
            onClick={(e) => {
              e.stopPropagation()
              e.preventDefault()
              onDelete()
            }}
            disabled={isDeleting}
            className="p-1.5 rounded-md hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex-shrink-0 cursor-pointer"
            title="Delete page"
          >
            <Trash2 className="size-3.5" />
          </button>
        )}
        {onRemoveShared && (
          <button
            onClick={(e) => {
              e.stopPropagation()
              e.preventDefault()
              onRemoveShared()
            }}
            disabled={isRemoving}
            className="p-1.5 rounded-md hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex-shrink-0 cursor-pointer"
            title="Remove from Shared with me"
          >
            <XIcon className="size-3.5" />
          </button>
        )}
        {onRemoveFromWorkspace && (
          <button
            onClick={(e) => {
              e.stopPropagation()
              e.preventDefault()
              onRemoveFromWorkspace()
            }}
            disabled={isRemoving}
            className="p-1.5 rounded-md hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex-shrink-0 cursor-pointer"
            title="Remove from workspace"
          >
            <FolderMinus className="size-3.5" />
          </button>
        )}
      </div>
    </div>
  )
}

/* ================================================================== */
/*  Grid / tile view (Google Docs-style cards)                         */
/* ================================================================== */

interface DocumentTileProps {
  doc: Document
  isDeleting: boolean
  onRename?: (next: string) => Promise<void>
  onDelete?: () => void
  onMove?: () => void
  onRemoveShared?: () => void
  onRemoveFromWorkspace?: () => void
  isRemoving?: boolean
  href?: string
}

function DocumentTile({
  doc,
  isDeleting,
  onRename,
  onDelete,
  onMove,
  onRemoveShared,
  onRemoveFromWorkspace,
  isRemoving,
  href,
}: DocumentTileProps) {
  const titleRef = useRef<{ startEditing: () => void } | null>(null)
  const [editing, setEditing] = useState(false)
  const colors = iconColors(doc)

  return (
    <div className="relative rounded-xl border border-border bg-card overflow-hidden group hover:shadow-md hover:border-border/80 transition-all">
      {/* Full-card anchor behind everything. Hidden during rename. */}
      {!editing && (
        <a
          href={href ?? `/documents/${doc.id}`}
          target="_blank"
          rel="noopener"
          className="absolute inset-0 z-0"
          aria-label={`Open ${doc.title || 'Untitled'} in a new tab`}
        />
      )}

      {/* Hover toolbar — overlaid top-right of preview area */}
      <div className="absolute top-2 right-2 z-20 flex items-center gap-0.5 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
        {onMove && (
          <button
            onClick={(e) => {
              e.stopPropagation()
              e.preventDefault()
              onMove()
            }}
            className="p-1.5 rounded-md bg-background/80 backdrop-blur-sm hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors cursor-pointer shadow-sm"
            title="Move to folder"
          >
            <FolderInput className="size-3.5" />
          </button>
        )}
        {onRename && (
          <button
            onClick={(e) => {
              e.stopPropagation()
              e.preventDefault()
              titleRef.current?.startEditing()
            }}
            className="p-1.5 rounded-md bg-background/80 backdrop-blur-sm hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors cursor-pointer shadow-sm"
            title="Rename page"
          >
            <Pencil className="size-3.5" />
          </button>
        )}
        {onDelete && (
          <button
            onClick={(e) => {
              e.stopPropagation()
              e.preventDefault()
              onDelete()
            }}
            disabled={isDeleting}
            className="p-1.5 rounded-md bg-background/80 backdrop-blur-sm hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors disabled:opacity-50 cursor-pointer shadow-sm"
            title="Delete page"
          >
            <Trash2 className="size-3.5" />
          </button>
        )}
        {onRemoveShared && (
          <button
            onClick={(e) => {
              e.stopPropagation()
              e.preventDefault()
              onRemoveShared()
            }}
            disabled={isRemoving}
            className="p-1.5 rounded-md bg-background/80 backdrop-blur-sm hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50 cursor-pointer shadow-sm"
            title="Remove from Shared with me"
          >
            <XIcon className="size-3.5" />
          </button>
        )}
        {onRemoveFromWorkspace && (
          <button
            onClick={(e) => {
              e.stopPropagation()
              e.preventDefault()
              onRemoveFromWorkspace()
            }}
            disabled={isRemoving}
            className="p-1.5 rounded-md bg-background/80 backdrop-blur-sm hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors disabled:opacity-50 cursor-pointer shadow-sm"
            title="Remove from workspace"
          >
            <FolderMinus className="size-3.5" />
          </button>
        )}
      </div>

      {/* Document preview — scaled-down iframe of the actual page content.
          The iframe renders the real document HTML at 800px wide, then CSS
          transform scales it down to fit the tile. */}
      <div className="h-[180px] bg-white border-b border-border overflow-hidden relative pointer-events-none">
        <iframe
          src={`/api/thumbnail/${doc.id}`}
          title={`Preview of ${doc.title || 'Untitled'}`}
          loading="lazy"
          sandbox="allow-same-origin"
          className="absolute top-0 left-0 border-0"
          style={{
            width: 800,
            height: 720,
            transform: 'scale(0.28)',
            transformOrigin: 'top left',
            pointerEvents: 'none',
          }}
        />
      </div>

      {/* Card footer: icon + title + date */}
      <div className="relative z-10 px-3 py-2.5 pointer-events-none">
        <div className="flex items-start gap-2.5">
          <div
            className={
              'size-8 rounded-md flex items-center justify-center flex-shrink-0 mt-0.5 ' +
              colors.container
            }
          >
            <FileText className={'size-4 ' + colors.icon} />
          </div>
          <div className="min-w-0 flex-1">
            <div
              className={
                'flex items-center gap-1.5 min-w-0 ' +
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
                readOnly={!onRename}
                placeholder="Untitled"
                className="font-medium text-foreground truncate text-sm"
              />
              {doc.published_at && doc.published_slug && (
                <span className="pointer-events-auto flex-shrink-0">
                  <LivePill slug={doc.published_slug} />
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5 pointer-events-none">
              {formatDate(doc.updated_at)}
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
