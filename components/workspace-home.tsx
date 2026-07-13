'use client'

import { useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { Search, FileText, Loader2 } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { searchMyWorkspace } from '@/lib/actions/workspaces'
import type { Workspace, WorkspaceRole } from '@/lib/workspace-types'

interface DocItem {
  id: string
  title: string
  updated_at: string
}

interface SearchHit {
  documentId: string
  title: string
  url: string
  snippet: string
  score: number
}

/**
 * Workspace home: an "Ask this workspace" agentic search box over the shared
 * docs, plus the doc grid. Search runs the same hybrid retrieval the API/MCP/
 * Docsmith tools use, scoped to this workspace.
 */
export function WorkspaceHome({
  workspace,
  role,
  documents,
}: {
  workspace: Workspace
  role: WorkspaceRole
  documents: DocItem[]
}) {
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<SearchHit[] | null>(null)
  const [searching, setSearching] = useState(false)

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
      <div>
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-semibold">{workspace.name}</h1>
          <span className="text-xs rounded-full border px-2 py-0.5 text-muted-foreground" style={{ borderColor: 'var(--border)' }}>
            {role}
          </span>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {documents.length} shared {documents.length === 1 ? 'doc' : 'docs'} · ask
          anything across the whole workspace.
        </p>
      </div>

      {/* Ask this workspace */}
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
        <Button onClick={runSearch} disabled={searching}>
          {searching ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}
          Search
        </Button>
      </div>

      {/* Results */}
      {hits !== null && (
        <div className="space-y-2">
          <h2 className="text-sm font-semibold text-muted-foreground">
            {hits.length} result{hits.length === 1 ? '' : 's'}
          </h2>
          {hits.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No matches. (Docs must be indexed first — see the workspace indexer.)
            </p>
          ) : (
            hits.map((h) => (
              <Link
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
              </Link>
            ))
          )}
        </div>
      )}

      {/* Shared docs */}
      <div>
        <h2 className="text-sm font-semibold text-muted-foreground mb-3">Shared docs</h2>
        {documents.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No docs yet. Add docs to this workspace from a doc’s ⋯ menu.
          </p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {documents.map((d) => (
              <Link
                key={d.id}
                href={`/documents/${d.id}`}
                className="flex items-center gap-2 rounded-lg border p-3 hover:bg-muted/40"
                style={{ borderColor: 'var(--border)' }}
              >
                <FileText className="size-4 text-accent shrink-0" />
                <span className="truncate">{d.title}</span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
