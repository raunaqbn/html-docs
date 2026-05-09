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
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div 
              key={i} 
              className="h-40 animate-pulse rounded-xl bg-muted" 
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
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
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
