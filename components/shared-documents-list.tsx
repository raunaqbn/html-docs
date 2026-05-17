'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { FileText, X, Users } from 'lucide-react'
import { removeSharedDocument } from '@/lib/actions/documents'
import type { SharedDocument } from '@/lib/types'

/**
 * Build a working share link for a "Shared with me" row from the doc's
 * current sharing fields. Prefer the clean /s/<code> link; fall back to
 * the long /d/<id>?token=... form for docs that never got a code.
 */
function shareHref(doc: SharedDocument): string {
  if (doc.share_code) return `/s/${doc.share_code}`
  if (doc.visibility === 'unlisted' && doc.share_token) {
    return `/d/${doc.id}?token=${encodeURIComponent(doc.share_token)}`
  }
  return `/d/${doc.id}`
}

interface SharedDocumentsListProps {
  initialDocuments: SharedDocument[]
}

/**
 * "Shared with me" dashboard section — documents the user opened via
 * someone else's share link. Rows open the share link in a new tab
 * (Drive-style, matching the main DocumentsList). The X button only
 * forgets the row; it does not revoke access.
 */
export function SharedDocumentsList({ initialDocuments }: SharedDocumentsListProps) {
  const [documents, setDocuments] = useState(initialDocuments)
  const [removingId, setRemovingId] = useState<string | null>(null)

  if (documents.length === 0) return null

  const handleRemove = async (doc: SharedDocument) => {
    setRemovingId(doc.id)
    const previous = documents
    setDocuments((prev) => prev.filter((d) => d.id !== doc.id))
    try {
      await removeSharedDocument(doc.id)
    } catch {
      setDocuments(previous)
      toast.error('Couldn’t remove from Shared with me')
    } finally {
      setRemovingId(null)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Users className="size-4 text-accent" />
        <h2 className="text-lg font-semibold">Shared with me</h2>
        <span className="text-sm text-muted-foreground">({documents.length})</span>
      </div>

      <div className="divide-y divide-border rounded-2xl border border-border overflow-hidden bg-card">
        {documents.map((doc) => (
          <div
            key={doc.id}
            className="relative flex items-center justify-between p-4 sm:p-6 hover:bg-muted/30 transition-colors group"
          >
            {/* Full-row anchor sits behind the inline controls — opens
                the share link itself, not /documents/<id> (the viewer
                isn't the owner). */}
            <a
              href={shareHref(doc)}
              target="_blank"
              rel="noopener"
              className="absolute inset-0 z-0"
              aria-label={`Open ${doc.title || 'Untitled'} in a new tab`}
            />

            <div className="relative z-10 flex items-center gap-4 flex-1 min-w-0 pointer-events-none">
              <div className="size-12 rounded-lg bg-accent/10 flex items-center justify-center flex-shrink-0">
                <FileText className="size-6 text-accent" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="font-medium text-foreground truncate text-base">
                  {doc.title || 'Untitled'}
                </h3>
                <p className="text-sm text-muted-foreground">
                  Opened{' '}
                  {new Date(doc.last_opened_at).toLocaleDateString('en-US', {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  })}
                </p>
              </div>
            </div>

            <div className="relative z-10 ml-4 flex items-center opacity-0 group-hover:opacity-100 transition-opacity">
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  e.preventDefault()
                  handleRemove(doc)
                }}
                disabled={removingId === doc.id}
                className="p-2 rounded-lg hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex-shrink-0 cursor-pointer"
                title="Remove from Shared with me"
              >
                <X className="size-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
