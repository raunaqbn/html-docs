'use client'

import { useEffect, useState, useCallback } from 'react'
import { FileX2 } from 'lucide-react'
import { DocumentCard } from '@/components/document-card'
import { ImportDialog } from '@/components/import-dialog'
import { getDocuments } from '@/lib/actions/documents'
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

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">Documents</h2>
          <p className="text-sm text-muted-foreground">
            Your HTML documents ready for collaborative editing
          </p>
        </div>
        <ImportDialog onImport={loadDocuments} />
      </div>

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div 
              key={i} 
              className="h-36 animate-pulse rounded-xl border bg-muted/50" 
            />
          ))}
        </div>
      ) : documents.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed py-16">
          <FileX2 className="mb-4 size-12 text-muted-foreground" />
          <h3 className="mb-1 text-lg font-medium">No documents yet</h3>
          <p className="mb-4 text-sm text-muted-foreground">
            Import your first HTML document to get started
          </p>
          <ImportDialog onImport={loadDocuments} />
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {documents.map((doc) => (
            <DocumentCard 
              key={doc.id} 
              document={doc} 
              onDelete={loadDocuments}
            />
          ))}
        </div>
      )}
    </div>
  )
}
