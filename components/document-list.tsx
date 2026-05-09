'use client'

import { useEffect, useState, useCallback } from 'react'
import { formatDistanceToNow } from 'date-fns'
import { FileText, FileX2, MoreHorizontal, Trash2, ExternalLink } from 'lucide-react'
import Link from 'next/link'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ImportDialog } from '@/components/import-dialog'
import { getDocuments, deleteDocument } from '@/lib/actions/documents'
import type { Document } from '@/lib/types'

export function DocumentList() {
  const [documents, setDocuments] = useState<Document[]>([])
  const [isLoading, setIsLoading] = useState(true)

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

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (confirm('Are you sure you want to delete this document?')) {
      await deleteDocument(id)
      loadDocuments()
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-end justify-between">
        <div>
          <p className="eyebrow mb-1">Document Library</p>
          <h2 className="font-serif text-2xl font-semibold tracking-tight">Your Documents</h2>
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
        <div className="card-editorial flex flex-col items-center justify-center py-16">
          <div className="size-14 rounded-full bg-muted flex items-center justify-center mb-4">
            <FileX2 className="size-7 text-muted-foreground" />
          </div>
          <h3 className="font-serif text-lg font-semibold mb-1">No documents yet</h3>
          <p className="text-muted-foreground text-center text-sm max-w-sm mb-5">
            Import your first HTML document to start collaborating.
          </p>
          <ImportDialog onImport={loadDocuments} />
        </div>
      ) : (
        <div className="rounded-xl border divide-y overflow-hidden" style={{ borderColor: 'var(--border)' }}>
          {documents.map((doc) => (
            <Link 
              key={doc.id}
              href={`/documents/${doc.id}`}
              className="group flex items-center gap-4 px-4 py-3.5 bg-card hover:bg-muted/50 transition-colors"
            >
              <div className="size-10 rounded-lg bg-accent/10 flex items-center justify-center shrink-0">
                <FileText className="size-5 text-accent" />
              </div>
              
              <div className="flex-1 min-w-0">
                <h3 className="font-medium text-sm truncate group-hover:text-accent transition-colors">
                  {doc.title}
                </h3>
                <p className="text-xs text-muted-foreground">
                  Updated {formatDistanceToNow(new Date(doc.updated_at), { addSuffix: true })}
                </p>
              </div>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button 
                    onClick={(e) => e.preventDefault()}
                    className="size-8 rounded-lg flex items-center justify-center opacity-0 group-hover:opacity-100 hover:bg-muted transition-all shrink-0"
                  >
                    <MoreHorizontal className="size-4 text-muted-foreground" />
                    <span className="sr-only">More options</span>
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem asChild>
                    <Link href={`/documents/${doc.id}`}>
                      <ExternalLink className="mr-2 size-4" />
                      Open
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem 
                    className="text-destructive focus:text-destructive"
                    onClick={(e) => handleDelete(doc.id, e)}
                  >
                    <Trash2 className="mr-2 size-4" />
                    Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
