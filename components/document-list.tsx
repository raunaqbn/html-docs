'use client'

import { useEffect, useState, useCallback } from 'react'
import { FileX2, FileText, Trash2, ChevronRight } from 'lucide-react'
import { formatDistanceToNow } from 'date-fns'
import Link from 'next/link'
import { ImportDialog } from '@/components/import-dialog'
import { getDocuments, deleteDocument } from '@/lib/actions/documents'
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
import type { Document } from '@/lib/types'

export function DocumentList() {
  const [documents, setDocuments] = useState<Document[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; title: string } | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)

  const loadDocuments = useCallback(async () => {
    setIsLoading(true)
    try {
      const docs = await getDocuments()
      setDocuments(docs)
    } catch (error) {
      console.error('Failed to load documents:', error)
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    loadDocuments()
  }, [loadDocuments])

  const handleDeleteClick = (e: React.MouseEvent, doc: Document) => {
    e.preventDefault()
    e.stopPropagation()
    setDeleteTarget({ id: doc.id, title: doc.title })
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    setIsDeleting(true)
    try {
      await deleteDocument(deleteTarget.id)
      loadDocuments()
    } finally {
      setIsDeleting(false)
      setDeleteTarget(null)
    }
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex items-end justify-between">
        <div>
          <p className="eyebrow mb-2">Document Library</p>
          <h2 className="font-serif text-3xl font-semibold tracking-tight">Your Documents</h2>
          <p className="text-muted-foreground mt-2 max-w-lg">
            Import and collaboratively edit HTML documents with real-time presence, comments, and version history.
          </p>
        </div>
        <ImportDialog onImport={loadDocuments} />
      </div>

      {/* Content */}
      {isLoading ? (
        <div className="space-y-2">
          {[1, 2, 3].map((i) => (
            <div 
              key={i} 
              className="h-16 animate-pulse rounded-lg bg-muted" 
            />
          ))}
        </div>
      ) : documents.length === 0 ? (
        <div className="card-editorial flex flex-col items-center justify-center py-20">
          <div className="size-16 rounded-full bg-muted flex items-center justify-center mb-5">
            <FileX2 className="size-8 text-muted-foreground" />
          </div>
          <h3 className="font-serif text-xl font-semibold mb-2">No documents yet</h3>
          <p className="text-muted-foreground text-center max-w-sm mb-6">
            Import your first HTML document to start collaborating with your team.
          </p>
          <ImportDialog onImport={loadDocuments} />
        </div>
      ) : (
        <div className="rounded-xl border overflow-hidden" style={{ borderColor: 'var(--border)' }}>
          {documents.map((doc, index) => (
            <Link 
              key={doc.id}
              href={`/documents/${doc.id}`}
              className={`group flex items-center gap-4 px-5 py-4 bg-card hover:bg-muted/50 transition-colors ${
                index !== documents.length - 1 ? 'border-b' : ''
              }`}
              style={{ borderColor: 'var(--border)' }}
            >
              {/* Icon */}
              <div className="size-10 shrink-0 rounded-lg bg-accent/10 flex items-center justify-center">
                <FileText className="size-5 text-accent" />
              </div>
              
              {/* Content */}
              <div className="flex-1 min-w-0">
                <h3 className="font-medium text-foreground group-hover:text-accent transition-colors truncate">
                  {doc.title}
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Updated {formatDistanceToNow(new Date(doc.updated_at), { addSuffix: true })}
                </p>
              </div>
              
              {/* Actions */}
              <div className="flex items-center gap-2">
                <button
                  onClick={(e) => handleDeleteClick(e, doc)}
                  className="size-8 rounded-lg flex items-center justify-center opacity-0 group-hover:opacity-100 hover:bg-destructive/10 transition-all"
                  title="Delete document"
                >
                  <Trash2 className="size-4 text-destructive" />
                </button>
                <ChevronRight className="size-4 text-muted-foreground group-hover:text-accent transition-colors" />
              </div>
            </Link>
          ))}
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete document?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete <span className="font-medium text-foreground">{deleteTarget?.title}</span> and all its comments, suggestions, and version history. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDelete}
              disabled={isDeleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isDeleting ? 'Deleting...' : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
