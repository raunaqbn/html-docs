'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  Trash2,
  FileText,
  Search,
  Pencil,
  FolderInput,
  LogOut,
  List,
  LayoutGrid,
  ArrowUpDown,
  ChevronDown,
  X as XIcon,
  FileAudio2,
  FileVideo2,
  FileType2,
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
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useDocumentsLibrary } from '@/components/dashboard/documents-library-context'

type DocumentSort =
  | 'updated-desc'
  | 'updated-asc'
  | 'created-desc'
  | 'name-asc'
  | 'name-desc'

// Keep the actual versioned preview document alive across client-route and
// workspace-view remounts. Remembering only that a preview was requested still
// recreated its iframe against the API, forcing the HTML and its assets through
// a fresh document load every time.
const requestedPreviewKeys = new Set<string>()
const loadedPreviewKeys = new Set<string>()
const previewBlobUrls = new Map<string, string>()
const previewRequests = new Map<string, Promise<string>>()
const MAX_CACHED_PREVIEWS = 80

function cachedPreviewUrl(key: string): string | null {
  const url = previewBlobUrls.get(key)
  if (!url) return null
  // Refresh insertion order so the bounded cache behaves as an LRU.
  previewBlobUrls.delete(key)
  previewBlobUrls.set(key, url)
  return url
}

function rememberPreviewUrl(key: string, url: string): string {
  const previous = previewBlobUrls.get(key)
  if (previous && previous !== url) URL.revokeObjectURL(previous)
  previewBlobUrls.delete(key)
  previewBlobUrls.set(key, url)

  while (previewBlobUrls.size > MAX_CACHED_PREVIEWS) {
    const oldest = previewBlobUrls.entries().next().value as
      | [string, string]
      | undefined
    if (!oldest) break
    previewBlobUrls.delete(oldest[0])
    loadedPreviewKeys.delete(oldest[0])
    requestedPreviewKeys.delete(oldest[0])
    URL.revokeObjectURL(oldest[1])
  }

  return url
}

function loadPreviewDocument(key: string, endpoint: string): Promise<string> {
  const cached = cachedPreviewUrl(key)
  if (cached) return Promise.resolve(cached)

  const pending = previewRequests.get(key)
  if (pending) return pending

  const request = fetch(endpoint, {
    cache: 'force-cache',
    credentials: 'same-origin',
  })
    .then(async (response) => {
      if (!response.ok) throw new Error(`Preview request failed (${response.status})`)
      const blob = await response.blob()
      return rememberPreviewUrl(key, URL.createObjectURL(blob))
    })
    .finally(() => previewRequests.delete(key))

  previewRequests.set(key, request)
  return request
}

interface WorkspaceDocumentContext {
  scope: 'shared' | 'mine'
  currentUserId: string
  memberLabels: Record<string, string>
}

interface DocumentsListProps {
  initialDocuments: Document[]
  /** Show a "Move to folder" action per row (dashboard/folder views). */
  enableMove?: boolean
  /** "Shared with me" mode: rows link to share URLs, actions are
   *  limited to "remove from shared" instead of rename/delete/move. */
  sharedMode?: boolean
  /** Heading text above the list. Defaults to "Documents". */
  eyebrow?: string
  /** When set, each row gets a "Remove from workspace" action. */
  workspaceId?: string
  /** Workspace-only ownership filter and access provenance. */
  workspaceContext?: WorkspaceDocumentContext
}

export function DocumentsList({
  initialDocuments,
  enableMove = false,
  sharedMode = false,
  eyebrow,
  workspaceId,
  workspaceContext,
}: DocumentsListProps) {
  const router = useRouter()
  const [documents, setDocuments] = useState(initialDocuments)
  const [searchQuery, setSearchQuery] = useState('')
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; title: string } | null>(null)
  const [moveTarget, setMoveTarget] = useState<Document | null>(null)
  const [removingId, setRemovingId] = useState<string | null>(null)
  const [removingWsId, setRemovingWsId] = useState<string | null>(null)
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('grid')
  const [sort, setSort] = useState<DocumentSort>('updated-desc')
  const [documentsOpen, setDocumentsOpen] = useState(true)
  const library = useDocumentsLibrary()
  const activeSearchQuery = library?.searchQuery ?? searchQuery
  const isDocumentsOpen = activeSearchQuery.trim() ? true : documentsOpen

  const searchedDocuments = useMemo(() => {
    const q = activeSearchQuery.trim().toLowerCase()
    const matches = documents.filter((doc) => {
      if (q && !doc.title.toLowerCase().includes(q)) return false
      return true
    })

    return matches.sort((a, b) => {
      if (sort === 'name-asc' || sort === 'name-desc') {
        const comparison = (a.title || 'Untitled').localeCompare(
          b.title || 'Untitled',
          undefined,
          { numeric: true, sensitivity: 'base' },
        )
        return sort === 'name-asc' ? comparison : -comparison
      }

      const field = sort === 'created-desc' ? 'created_at' : 'updated_at'
      const comparison = new Date(b[field]).getTime() - new Date(a[field]).getTime()
      return sort === 'updated-asc' ? -comparison : comparison
    })
  }, [activeSearchQuery, documents, sort])

  const filteredDocuments = useMemo(
    () =>
      workspaceContext?.scope === 'mine'
        ? searchedDocuments.filter(
            (document) => document.owner_id === workspaceContext.currentUserId,
          )
        : searchedDocuments,
    [searchedDocuments, workspaceContext],
  )

  // Keep every workspace card mounted while switching between Shared drive and
  // My documents. Loaded iframe previews therefore remain warm in memory.
  const renderedDocuments = workspaceContext ? searchedDocuments : filteredDocuments
  const hasNoScopedDocuments =
    workspaceContext?.scope === 'mine' &&
    !activeSearchQuery.trim() &&
    filteredDocuments.length === 0
  const isSourceEmpty = documents.length === 0 || hasNoScopedDocuments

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
      <Collapsible
        open={isDocumentsOpen}
        onOpenChange={(open) => {
          if (!activeSearchQuery.trim()) setDocumentsOpen(open)
        }}
      >
        <div className="flex flex-col gap-3 border-b border-border pb-3 sm:flex-row sm:items-center sm:justify-between">
          <CollapsibleTrigger asChild>
            <button
              type="button"
              className="group flex min-w-0 items-center gap-2 self-start rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal focus-visible:ring-offset-2"
            >
              <ChevronDown
                className={`size-4 shrink-0 text-muted-foreground transition-transform ${isDocumentsOpen ? '' : '-rotate-90'}`}
              />
              <span className="truncate font-serif text-xl font-semibold">
                {eyebrow ?? 'Documents'}
              </span>
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums text-muted-foreground">
                {activeSearchQuery.trim()
                  ? `${filteredDocuments.length}/${documents.length}`
                  : workspaceContext?.scope === 'mine'
                    ? filteredDocuments.length
                    : documents.length}
              </span>
            </button>
          </CollapsibleTrigger>

          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end">
            {!library && (
              <div className="relative min-w-44 flex-1 sm:w-56 sm:flex-none">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Search documents"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  className="h-8 border-border bg-muted/40 pl-9 focus-visible:ring-citron-signal"
                />
              </div>
            )}

            <Select value={sort} onValueChange={(value) => setSort(value as DocumentSort)}>
              <SelectTrigger
                size="sm"
                className="min-w-40 bg-background"
                aria-label="Sort documents"
              >
                <ArrowUpDown className="size-3.5" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="end">
                <SelectItem value="updated-desc">Last modified</SelectItem>
                <SelectItem value="updated-asc">Oldest modified</SelectItem>
                <SelectItem value="created-desc">Date created</SelectItem>
                <SelectItem value="name-asc">Name: A–Z</SelectItem>
                <SelectItem value="name-desc">Name: Z–A</SelectItem>
              </SelectContent>
            </Select>

            <div
              className="flex items-center rounded-lg border border-border bg-muted/30 p-0.5"
              role="group"
              aria-label="Document layout"
            >
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={
                  'cursor-pointer rounded-md p-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal ' +
                  (viewMode === 'list'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground')
                }
                title="List view"
                aria-label="List view"
                aria-pressed={viewMode === 'list'}
              >
                <List className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={
                  'cursor-pointer rounded-md p-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal ' +
                  (viewMode === 'grid'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground')
                }
                title="Grid view"
                aria-label="Grid view"
                aria-pressed={viewMode === 'grid'}
              >
                <LayoutGrid className="size-4" />
              </button>
            </div>
          </div>
        </div>

        <CollapsibleContent className="pt-4">
          {filteredDocuments.length === 0 ? (
            <div className="rounded-xl border border-border bg-card p-10 text-center">
              <div className="mx-auto mb-4 flex size-14 items-center justify-center rounded-full bg-muted">
                <FileText className="size-7 text-muted-foreground" />
              </div>
              <h3 className="mb-2 text-lg font-medium">
                {isSourceEmpty
                  ? workspaceContext?.scope === 'mine'
                    ? 'No documents created by you'
                    : workspaceContext
                      ? 'The shared drive is empty'
                      : (sharedMode ? 'Nothing shared with you yet' : 'No documents yet')
                  : 'No documents found'}
              </h3>
              <p className="text-sm text-muted-foreground">
                {isSourceEmpty
                  ? workspaceContext?.scope === 'mine'
                    ? 'Create or import a document here and it will appear in both views.'
                    : workspaceContext
                      ? 'Create or import the first document for this workspace.'
                      : (sharedMode
                      ? 'Documents that teammates share with you will show up here.'
                      : 'Use the buttons above to create or import a document.')
                  : `No document titles match “${activeSearchQuery.trim()}”.`}
              </p>
            </div>
          ) : null}

          {filteredDocuments.length > 0 ||
          (workspaceContext && renderedDocuments.length > 0) ? (
            viewMode === 'list' ? (
            <div className="max-h-[60vh] overflow-y-auto rounded-xl border border-border bg-card divide-y divide-border">
              {renderedDocuments.map((doc) => (
                <DocumentRow
                  key={doc.id}
                  doc={doc}
                  isDeleting={deletingId === doc.id}
                  onRename={
                    sharedMode ||
                    (workspaceContext &&
                      doc.owner_id !== workspaceContext.currentUserId)
                      ? undefined
                      : (next) => handleRename(doc, next)
                  }
                  onDelete={
                    sharedMode ||
                    (workspaceContext &&
                      doc.owner_id !== workspaceContext.currentUserId)
                      ? undefined
                      : () =>
                          setDeleteTarget({ id: doc.id, title: doc.title })
                  }
                  onMove={enableMove && !sharedMode ? () => setMoveTarget(doc) : undefined}
                  onRemoveShared={sharedMode ? () => handleRemoveShared(doc) : undefined}
                  onRemoveFromWorkspace={
                    workspaceId &&
                    doc.owner_id === workspaceContext?.currentUserId
                      ? () => handleRemoveFromWorkspace(doc)
                      : undefined
                  }
                  isRemoving={removingId === doc.id || removingWsId === doc.id}
                  href={sharedMode ? shareHref(doc) : undefined}
                  workspaceContext={workspaceContext}
                  isHidden={
                    workspaceContext?.scope === 'mine' &&
                    doc.owner_id !== workspaceContext.currentUserId
                  }
                />
              ))}
            </div>
            ) : (
            <div className="grid max-h-[60vh] grid-cols-1 gap-3 overflow-y-auto min-[480px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4">
              {renderedDocuments.map((doc) => (
                <DocumentTile
                  key={`${doc.id}:${doc.updated_at}`}
                  doc={doc}
                  isDeleting={deletingId === doc.id}
                  onRename={
                    sharedMode ||
                    (workspaceContext &&
                      doc.owner_id !== workspaceContext.currentUserId)
                      ? undefined
                      : (next) => handleRename(doc, next)
                  }
                  onDelete={
                    sharedMode ||
                    (workspaceContext &&
                      doc.owner_id !== workspaceContext.currentUserId)
                      ? undefined
                      : () =>
                          setDeleteTarget({ id: doc.id, title: doc.title })
                  }
                  onMove={enableMove && !sharedMode ? () => setMoveTarget(doc) : undefined}
                  onRemoveShared={sharedMode ? () => handleRemoveShared(doc) : undefined}
                  onRemoveFromWorkspace={
                    workspaceId &&
                    doc.owner_id === workspaceContext?.currentUserId
                      ? () => handleRemoveFromWorkspace(doc)
                      : undefined
                  }
                  isRemoving={removingId === doc.id || removingWsId === doc.id}
                  href={sharedMode ? shareHref(doc) : undefined}
                  workspaceContext={workspaceContext}
                  isHidden={
                    workspaceContext?.scope === 'mine' &&
                    doc.owner_id !== workspaceContext.currentUserId
                  }
                />
              ))}
            </div>
            )
          ) : null}
        </CollapsibleContent>
      </Collapsible>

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

function DocumentTypeIcon({ doc, className }: { doc: Document; className?: string }) {
  if (doc.type === 'audio') return <FileAudio2 className={className} />
  if (doc.type === 'video') return <FileVideo2 className={className} />
  if (doc.type === 'pdf') return <FileType2 className={className} />
  return <FileText className={className} />
}

function documentTypeLabel(doc: Document): string {
  if (doc.type === 'audio') return 'Audio'
  if (doc.type === 'video') return 'Video'
  if (doc.type === 'pdf') return 'PDF'
  if (doc.source_format === 'markdown') return 'Markdown'
  return 'HTML'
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
  workspaceContext?: WorkspaceDocumentContext
  isHidden?: boolean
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
  workspaceContext,
  isHidden,
}: DocumentRowProps) {
  const titleRef = useRef<{ startEditing: () => void } | null>(null)
  const [editing, setEditing] = useState(false)
  const colors = iconColors(doc)
  const workspaceMeta = workspaceDocumentMeta(doc, workspaceContext)

  return (
    <div
      className="relative flex items-center justify-between px-3 py-2 sm:px-4 sm:py-2.5 hover:bg-muted/30 transition-colors group"
      aria-hidden={isHidden || undefined}
      style={{
        display: isHidden ? 'none' : undefined,
        contentVisibility: 'auto',
        containIntrinsicSize: '52px',
      }}
    >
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
          <DocumentTypeIcon doc={doc} className={'size-4 ' + colors.icon} />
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
              onSave={onRename ?? (async () => {})}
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
          {workspaceMeta ? (
            <>
              <span className="hidden shrink-0 text-xs text-muted-foreground lg:inline">
                ·
              </span>
              <span className="hidden min-w-0 truncate text-xs text-muted-foreground lg:inline">
                Created by {workspaceMeta.owner} · {workspaceMeta.access}
              </span>
            </>
          ) : null}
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
            title="Move to personal documents"
            aria-label="Move to personal documents"
          >
            <LogOut className="size-3.5" />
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
  workspaceContext?: WorkspaceDocumentContext
  isHidden?: boolean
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
  workspaceContext,
  isHidden,
}: DocumentTileProps) {
  const titleRef = useRef<{ startEditing: () => void } | null>(null)
  const previewRef = useRef<HTMLDivElement>(null)
  const [editing, setEditing] = useState(false)
  const previewKey = `${doc.id}:${doc.updated_at}`
  const previewEndpoint = `/api/thumbnail/${doc.id}?v=${encodeURIComponent(doc.updated_at)}`
  const hasNativePreview = doc.type === 'pdf' || doc.type === 'audio' || doc.type === 'video'
  const initialPreviewUrl = cachedPreviewUrl(previewKey)
  const [previewRequested, setPreviewRequested] = useState(
    () => requestedPreviewKeys.has(previewKey) || Boolean(initialPreviewUrl),
  )
  const [previewUrl, setPreviewUrl] = useState<string | null>(initialPreviewUrl)
  const [previewLoaded, setPreviewLoaded] = useState(
    () => Boolean(initialPreviewUrl && loadedPreviewKeys.has(previewKey)),
  )
  const [previewUnavailable, setPreviewUnavailable] = useState(false)
  const colors = iconColors(doc)
  const workspaceMeta = workspaceDocumentMeta(doc, workspaceContext)

  useEffect(() => {
    if (hasNativePreview || previewRequested) return

    const preview = previewRef.current
    if (!preview) return

    const requestPreview = () => {
      requestedPreviewKeys.add(previewKey)
      setPreviewRequested(true)
    }

    if (!('IntersectionObserver' in window)) {
      const frame = requestAnimationFrame(requestPreview)
      return () => cancelAnimationFrame(frame)
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        requestPreview()
        observer.disconnect()
      },
      { rootMargin: '320px 0px', threshold: 0.01 },
    )
    observer.observe(preview)
    return () => observer.disconnect()
  }, [hasNativePreview, previewKey, previewRequested])

  useEffect(() => {
    if (hasNativePreview || !previewRequested || previewUrl) return

    let cancelled = false
    void loadPreviewDocument(previewKey, previewEndpoint)
      .then((url) => {
        if (!cancelled) setPreviewUrl(url)
      })
      .catch(() => {
        if (!cancelled) setPreviewUnavailable(true)
      })

    return () => {
      cancelled = true
    }
  }, [hasNativePreview, previewEndpoint, previewKey, previewRequested, previewUrl])

  return (
    <div
      className="relative rounded-xl border border-border bg-card overflow-hidden group hover:shadow-md hover:border-border/80 transition-all"
      aria-hidden={isHidden || undefined}
      style={{
        display: isHidden ? 'none' : undefined,
        contentVisibility: 'auto',
        containIntrinsicSize: '260px',
      }}
    >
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
            title="Move to personal documents"
            aria-label="Move to personal documents"
          >
            <LogOut className="size-3.5" />
          </button>
        )}
      </div>

      {/* Document preview — scaled-down iframe of the actual page content.
          The iframe renders the real document HTML at 800px wide, then CSS
          transform scales it down to fit the tile. */}
      <div
        ref={previewRef}
        className="h-[180px] bg-white border-b border-border overflow-hidden relative pointer-events-none"
      >
        {hasNativePreview ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 bg-muted/30 text-muted-foreground">
            <span className="flex size-16 items-center justify-center rounded-2xl bg-accent/10 text-accent">
              <DocumentTypeIcon doc={doc} className="size-8" />
            </span>
            <span className="text-xs font-semibold uppercase tracking-[0.18em]">
              {documentTypeLabel(doc)}
            </span>
          </div>
        ) : (
          <>
            {previewUrl && (
              <iframe
                src={previewUrl}
                title={`Preview of ${doc.title || 'Untitled'}`}
                loading="eager"
                sandbox="allow-same-origin"
                onLoad={() => {
                  loadedPreviewKeys.add(previewKey)
                  setPreviewLoaded(true)
                }}
                className={`absolute left-0 top-0 border-0 transition-opacity duration-200 ${previewLoaded ? 'opacity-100' : 'opacity-0'}`}
                style={{
                  width: 800,
                  height: 720,
                  transform: 'scale(0.28)',
                  transformOrigin: 'top left',
                  pointerEvents: 'none',
                }}
              />
            )}
            {!previewLoaded && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-muted/20 text-muted-foreground">
                <span className="flex size-16 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
                  <FileText className="size-8" />
                </span>
                <span className="text-xs font-medium">
                  {previewUnavailable ? 'Preview unavailable' : 'Loading preview…'}
                </span>
              </div>
            )}
          </>
        )}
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
            <DocumentTypeIcon doc={doc} className={'size-4 ' + colors.icon} />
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
                onSave={onRename ?? (async () => {})}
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
            {workspaceMeta ? (
              <div className="mt-1 space-y-0.5 text-xs text-muted-foreground">
                <p className="truncate">Created by {workspaceMeta.owner}</p>
                <p className="truncate">
                  {workspaceMeta.access} · {formatDate(doc.updated_at)}
                </p>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground mt-0.5 pointer-events-none">
                {formatDate(doc.updated_at)}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function workspaceDocumentMeta(
  doc: Document,
  context?: WorkspaceDocumentContext,
): { owner: string; access: string } | null {
  if (!context) return null

  const owner =
    doc.owner_id === context.currentUserId
      ? 'You'
      : (doc.owner_id && context.memberLabels[doc.owner_id]) ||
        (doc.owner_id ? 'Workspace member' : 'Workspace')
  const access =
    doc.visibility === 'public'
      ? `Workspace + public link`
      : doc.visibility === 'unlisted'
        ? `Workspace + link access`
        : `Workspace members`

  return { owner, access }
}
