'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  Search,
  Loader2,
  Plus,
  FileText,
} from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { DocumentsList } from '@/components/documents-list'
import {
  searchMyWorkspace,
  setDocumentWorkspace,
  listUserDocsNotInWorkspace,
} from '@/lib/actions/workspaces'
import type { Workspace, WorkspaceRole } from '@/lib/workspace-types'
import type { Document } from '@/lib/types'

interface SearchHit {
  documentId: string
  title: string
  url: string
  snippet: string
  score: number
}

/**
 * Workspace home: header (name / badge / count), "Ask this workspace" search,
 * an "Add doc" button, and the standard DocumentsList for workspace docs.
 */
export function WorkspaceHome({
  workspace,
  role,
  documents,
}: {
  workspace: Workspace
  role: WorkspaceRole
  documents: Document[]
}) {
  const router = useRouter()
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<SearchHit[] | null>(null)
  const [searching, setSearching] = useState(false)
  const [addOpen, setAddOpen] = useState(false)

  const runSearch = async () => {
    const q = query.trim()
    if (q.length < 2) return
    setSearching(true)
    try {
      setHits(await searchMyWorkspace(workspace.id, q))
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Search failed')
    } finally {
      setSearching(false)
    }
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-semibold">{workspace.name}</h1>
          <span
            className="text-xs rounded-full border px-2 py-0.5 text-muted-foreground"
            style={{ borderColor: 'var(--border)' }}
          >
            {role}
          </span>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {documents.length} shared {documents.length === 1 ? 'doc' : 'docs'} ·
          ask anything across the whole workspace.
        </p>
      </div>

      {/* Ask this workspace + Add doc */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder={`Ask ${workspace.name}'s docs…`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && runSearch()}
          />
        </div>
        <div className="flex gap-2">
          <Button onClick={runSearch} disabled={searching}>
            {searching ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Search className="size-4" />
            )}
            Search
          </Button>
          <Button variant="outline" onClick={() => setAddOpen(true)}>
            <Plus className="size-4" />
            Add doc
          </Button>
        </div>
      </div>

      {/* Search results */}
      {hits !== null && (
        <div className="space-y-2">
          <h2 className="text-sm font-semibold text-muted-foreground">
            {hits.length} result{hits.length === 1 ? '' : 's'}
          </h2>
          {hits.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No matches. (Docs must be indexed first — see the workspace
              indexer.)
            </p>
          ) : (
            hits.map((h) => (
              <a
                key={h.documentId}
                href={h.url || `/d/${h.documentId}`}
                className="block rounded-lg border p-3 hover:bg-muted/40"
                style={{ borderColor: 'var(--border)' }}
              >
                <div className="font-medium">{h.title}</div>
                {h.snippet && (
                  <div className="mt-1 text-sm text-muted-foreground line-clamp-2">
                    {h.snippet}
                  </div>
                )}
              </a>
            ))
          )}
        </div>
      )}

      {/* Docs list — reuses the standard DocumentsList */}
      <DocumentsList
        initialDocuments={documents}
        enableMove
        workspaceId={workspace.id}
        eyebrow="Workspace docs"
      />

      {/* Add doc dialog */}
      <AddDocDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        workspaceId={workspace.id}
        onAdded={() => router.refresh()}
      />
    </div>
  )
}

/* ================================================================== */
/*  Add doc picker dialog                                              */
/* ================================================================== */

function AddDocDialog({
  open,
  onOpenChange,
  workspaceId,
  onAdded,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  workspaceId: string
  onAdded: () => void
}) {
  const [docs, setDocs] = useState<
    { id: string; title: string; updated_at: string }[]
  >([])
  const [loading, setLoading] = useState(false)
  const [adding, setAdding] = useState<Set<string>>(new Set())
  const [filterQuery, setFilterQuery] = useState('')

  useEffect(() => {
    if (!open) return
    setLoading(true)
    setFilterQuery('')
    listUserDocsNotInWorkspace()
      .then(setDocs)
      .catch(() => toast.error('Could not load docs'))
      .finally(() => setLoading(false))
  }, [open])

  const addDoc = async (docId: string) => {
    setAdding((prev) => new Set(prev).add(docId))
    try {
      await setDocumentWorkspace(docId, workspaceId)
      setDocs((prev) => prev.filter((d) => d.id !== docId))
      onAdded()
      toast.success('Doc added to workspace')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to add doc')
    } finally {
      setAdding((prev) => {
        const next = new Set(prev)
        next.delete(docId)
        return next
      })
    }
  }

  const filtered = filterQuery.trim()
    ? docs.filter((d) =>
        d.title.toLowerCase().includes(filterQuery.trim().toLowerCase()),
      )
    : docs

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[80vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Add a doc to this workspace</DialogTitle>
        </DialogHeader>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder="Filter docs…"
            value={filterQuery}
            onChange={(e) => setFilterQuery(e.target.value)}
          />
        </div>
        <div className="flex-1 overflow-y-auto -mx-1 px-1 min-h-0 max-h-[50vh]">
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="size-5 animate-spin text-muted-foreground" />
            </div>
          ) : filtered.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-12">
              {docs.length === 0
                ? 'All your docs are already in a workspace.'
                : 'No matches.'}
            </p>
          ) : (
            <div className="divide-y divide-border">
              {filtered.map((d) => (
                <button
                  key={d.id}
                  className="flex items-center gap-3 w-full text-left px-2 py-2.5 hover:bg-muted/40 rounded-md transition-colors disabled:opacity-50 cursor-pointer"
                  disabled={adding.has(d.id)}
                  onClick={() => addDoc(d.id)}
                >
                  <FileText className="size-4 text-blue-600 shrink-0" />
                  <span className="truncate flex-1 text-sm font-medium">
                    {d.title}
                  </span>
                  {adding.has(d.id) ? (
                    <Loader2 className="size-4 animate-spin text-muted-foreground shrink-0" />
                  ) : (
                    <Plus className="size-4 text-muted-foreground shrink-0" />
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
