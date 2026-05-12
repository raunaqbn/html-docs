'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Trash2, FileText, Search, FilePlus2, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ImportDialog } from '@/components/import-dialog'
import { createBlankDocument, deleteDocument } from '@/lib/actions/documents'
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

        {/* Create + import buttons. Blank-page is the primary action
            (Notion-style); Import remains for the original use case. */}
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
            New blank page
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
                New blank page
              </Button>
              <ImportDialog onImport={handleImport} />
            </div>
          )}
        </div>
      ) : (
        <div className="divide-y divide-border rounded-2xl border border-border overflow-hidden bg-card">
          {filteredDocuments.map((doc) => (
            <div
              key={doc.id}
              className="flex items-center justify-between p-4 sm:p-6 hover:bg-muted/30 transition-colors group cursor-pointer"
              onClick={() => router.push(`/documents/${doc.id}`)}
            >
              {/* Document info */}
              <button
                onClick={() => router.push(`/documents/${doc.id}`)}
                className="flex items-center gap-4 flex-1 min-w-0 text-left hover:opacity-70 transition-opacity cursor-pointer"
              >
                <div className="size-12 rounded-lg bg-accent/10 flex items-center justify-center flex-shrink-0">
                  <FileText className="size-6 text-accent" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="font-medium text-foreground truncate">{doc.title}</h3>
                  <p className="text-sm text-muted-foreground">
                    {new Date(doc.updated_at).toLocaleDateString('en-US', {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                    })}
                  </p>
                </div>
              </button>

              {/* Delete button — stop propagation so it doesn't also fire the
                  row's navigate handler. */}
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  setDeleteTarget({ id: doc.id, title: doc.title })
                }}
                disabled={deletingId === doc.id}
                className="ml-4 p-2 rounded-lg hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors opacity-0 group-hover:opacity-100 disabled:opacity-50 disabled:cursor-not-allowed flex-shrink-0 cursor-pointer"
                title="Delete document"
              >
                <Trash2 className="size-5" />
              </button>
            </div>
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
