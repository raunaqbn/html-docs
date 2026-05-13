'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Trash2, FileText, Search, FilePlus2, Loader2, Pencil, Globe } from 'lucide-react'
import { getPublishedUrl } from '@/lib/share-url'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ImportDialog } from '@/components/import-dialog'
import { EditableTitle } from '@/components/editable-title'
import {
  createBlankDocument,
  deleteDocument,
  updateDocumentTitle,
} from '@/lib/actions/documents'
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
}

export function DocumentsList({ initialDocuments }: DocumentsListProps) {
  const router = useRouter()
  const [documents, setDocuments] = useState(initialDocuments)
  const [searchQuery, setSearchQuery] = useState('')
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [creatingBlank, setCreatingBlank] = useState(false)
  // Doc the user clicked the trash icon on; null when no dialog is open.
  // Stashing both id and title so the dialog can show the doc name.
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; title: string } | null>(null)

  // "+ New blank page" — creates a Notion-style empty doc and jumps to it
  // so the user can immediately start typing. Different from the import
  // path; doesn't open a dialog.
  const handleCreateBlank = async () => {
    if (creatingBlank) return
    setCreatingBlank(true)
    try {
      const doc = await createBlankDocument()
      router.push(`/documents/${doc.id}`)
    } catch (error) {
      console.error('[v0] Create blank doc error:', error)
      toast.error('Could not create document. Please try again.')
      setCreatingBlank(false)
    }
    // Note: we don't reset creatingBlank on success because we're
    // navigating away — leaving the spinner up bridges the route change.
  }

  // Filter documents by search query
  const filteredDocuments = documents.filter((doc) =>
    doc.title.toLowerCase().includes(searchQuery.toLowerCase())
  )

  const handleImport = () => {
    router.refresh()
  }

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
      toast.error('Failed to delete document')
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className="space-y-6">
      {/* Header with search and import */}
      <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
        {/* Search */}
        <div className="relative w-full sm:w-80">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
          <Input
            placeholder="Search documents..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10 bg-muted/50 border-0 focus-visible:ring-1 focus-visible:ring-accent"
          />
        </div>

        {/* Create / Import buttons. "Create" is the primary action
            (blank Notion-style page); "Import" still funnels through
            the existing dialog. */}
        <div className="flex items-center gap-2">
          <Button
            onClick={handleCreateBlank}
            disabled={creatingBlank}
            className="gap-2"
          >
            {creatingBlank ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <FilePlus2 className="size-4" />
            )}
            Create
          </Button>
          <ImportDialog onImport={handleImport} />
        </div>
      </div>

      {/* Documents list */}
      {filteredDocuments.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-12 text-center">
          <div className="size-16 rounded-full bg-muted flex items-center justify-center mx-auto mb-4">
            <FileText className="size-8 text-muted-foreground" />
          </div>
          <h3 className="text-lg font-medium mb-2">
            {documents.length === 0 ? 'No documents yet' : 'No results found'}
          </h3>
          <p className="text-sm text-muted-foreground mb-6">
            {documents.length === 0
              ? 'Start a blank page or import an existing HTML document.'
              : 'Try a different search query'}
          </p>
          {documents.length === 0 && (
            <div className="flex items-center justify-center gap-2">
              <Button
                onClick={handleCreateBlank}
                disabled={creatingBlank}
                className="gap-2"
              >
                {creatingBlank ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <FilePlus2 className="size-4" />
                )}
                Create
              </Button>
              <ImportDialog onImport={handleImport} />
            </div>
          )}
        </div>
      ) : (
        <div className="divide-y divide-border rounded-2xl border border-border overflow-hidden bg-card">
          {filteredDocuments.map((doc) => (
            <DocumentRow
              key={doc.id}
              doc={doc}
              isDeleting={deletingId === doc.id}
              onNavigate={() => router.push(`/documents/${doc.id}`)}
              onRename={async (next) => {
                // Optimistic update: bump local list immediately so the
                // row reflects the new title without a refetch round-trip.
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
                  toast.error("Couldn't rename document")
                  throw e
                }
              }}
              onDelete={() => setDeleteTarget({ id: doc.id, title: doc.title })}
            />
          ))}
        </div>
      )}

      {/* Delete confirmation — replaces the native browser confirm() that
          looked completely off-brand and showed the bare hostname. */}
      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this document?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete{' '}
              <span className="font-medium text-foreground">
                {deleteTarget?.title || 'this document'}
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
  onNavigate: () => void
  onRename: (next: string) => Promise<void>
  onDelete: () => void
}

/**
 * One row in the dashboard list. Extracted so we can keep per-row
 * state (the rename ref + editing flag) without leaking it into the
 * list-level component.
 *
 * Click anywhere except the rename input / pencil / trash → navigate.
 * Pencil → enter rename mode, replacing the title text with an inline
 * input that saves on blur or Enter and reverts on Escape.
 */
function DocumentRow({
  doc,
  isDeleting,
  onNavigate,
  onRename,
  onDelete,
}: DocumentRowProps) {
  const titleRef = useRef<{ startEditing: () => void } | null>(null)
  const [editing, setEditing] = useState(false)

  return (
    <div
      className="flex items-center justify-between p-4 sm:p-6 hover:bg-muted/30 transition-colors group cursor-pointer"
      onClick={() => {
        if (editing) return
        onNavigate()
      }}
    >
      <div className="flex items-center gap-4 flex-1 min-w-0">
        <div className="size-12 rounded-lg bg-accent/10 flex items-center justify-center flex-shrink-0">
          <FileText className="size-6 text-accent" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 min-w-0">
            <EditableTitle
              ref={titleRef}
              as="h3"
              value={doc.title}
              onSave={onRename}
              onEditingChange={setEditing}
              placeholder="Untitled"
              className="font-medium text-foreground truncate text-base"
            />
            {doc.published_at && doc.published_slug && (
              <a
                href={getPublishedUrl(doc.published_slug)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 hover:bg-emerald-200 text-[11px] font-medium leading-none flex-shrink-0 transition-colors"
                title={`Live at /site/${doc.published_slug} — open in new tab`}
              >
                <Globe className="size-3" />
                Live
              </a>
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

      {/* Hover-only rename + delete actions. Both stop propagation so
          they don't trigger the row's navigate handler. */}
      <div className="ml-4 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
        <button
          onClick={(e) => {
            e.stopPropagation()
            titleRef.current?.startEditing()
          }}
          className="p-2 rounded-lg hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors flex-shrink-0 cursor-pointer"
          title="Rename document"
        >
          <Pencil className="size-4" />
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation()
            onDelete()
          }}
          disabled={isDeleting}
          className="p-2 rounded-lg hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex-shrink-0 cursor-pointer"
          title="Delete document"
        >
          <Trash2 className="size-5" />
        </button>
      </div>
    </div>
  )
}
