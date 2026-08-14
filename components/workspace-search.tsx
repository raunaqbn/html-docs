'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  Search,
  Loader2,
  Plus,
  FileText,
  Sparkles,
  ThumbsUp,
  ThumbsDown,
  ExternalLink,
  Clock3,
  Database,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  searchMyWorkspace,
  setDocumentWorkspace,
  listUserDocsNotInWorkspace,
  setWorkspaceAskFeedback,
  searchMyDocuments,
  setPersonalAskFeedback,
} from '@/lib/actions/workspaces'
import type {
  Workspace,
  WorkspaceAskEntry,
  WorkspaceAskSource,
  WorkspaceSearchStatus,
} from '@/lib/workspace-types'

interface SearchHit {
  documentId: string
  title: string
  url: string
  snippet: string
  score: number
}

function relativeTime(value: string | null): string {
  if (!value) return 'Not indexed yet'
  const elapsed = Date.now() - new Date(value).getTime()
  if (!Number.isFinite(elapsed) || elapsed < 0) return 'Recently indexed'
  const minutes = Math.floor(elapsed / 60_000)
  if (minutes < 1) return 'Indexed just now'
  if (minutes < 60) return `Indexed ${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `Indexed ${hours}h ago`
  return `Indexed ${Math.floor(hours / 24)}d ago`
}

function citedAnswer(answer: string, sources: WorkspaceAskSource[]) {
  const sourceByCitation = new Map(
    sources.map((source) => [source.citation, source]),
  )
  return answer.split(/(\[\d+\])/g).map((part, index) => {
    const match = part.match(/^\[(\d+)\]$/)
    if (!match) return <span key={index}>{part}</span>
    const source = sourceByCitation.get(Number(match[1]))
    if (!source) return null
    return (
      <a
        key={index}
        href={source.url || `/d/${source.documentId}`}
        className="mx-0.5 inline-flex min-w-5 items-center justify-center rounded bg-citron-wash px-1.5 py-0.5 align-text-top text-xs font-bold text-foreground hover:bg-citron-mark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal"
        title={source.title}
      >
        {source.citation}
      </a>
    )
  })
}

/** Workspace-wide grounded answers plus direct source search. */
export function WorkspaceSearch({
  workspace,
  initialStatus,
  initialHistory,
}: {
  workspace: Workspace
  initialStatus: WorkspaceSearchStatus
  initialHistory: WorkspaceAskEntry[]
}) {
  return (
    <KnowledgeSearchSurface
      scope={{ kind: 'workspace', workspace }}
      initialStatus={initialStatus}
      initialHistory={initialHistory}
    />
  )
}

/** Personal second-brain entry point shown on the primary documents dashboard. */
export function PersonalKnowledgeSearch({
  initialStatus,
  initialHistory,
}: {
  initialStatus: WorkspaceSearchStatus
  initialHistory: WorkspaceAskEntry[]
}) {
  return (
    <KnowledgeSearchSurface
      scope={{ kind: 'personal' }}
      initialStatus={initialStatus}
      initialHistory={initialHistory}
    />
  )
}

type KnowledgeScope =
  | { kind: 'workspace'; workspace: Workspace }
  | { kind: 'personal' }

function KnowledgeSearchSurface({
  scope,
  initialStatus,
  initialHistory,
}: {
  scope: KnowledgeScope
  initialStatus: WorkspaceSearchStatus
  initialHistory: WorkspaceAskEntry[]
}) {
  const router = useRouter()
  const workspace = scope.kind === 'workspace' ? scope.workspace : null
  const scopeLabel = workspace?.name ?? 'My HTML Docs'
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<SearchHit[] | null>(null)
  const [searching, setSearching] = useState(false)
  const [asking, setAsking] = useState(false)
  const [answer, setAnswer] = useState<WorkspaceAskEntry | null>(
    initialHistory[0] ?? null,
  )
  const [history, setHistory] = useState(initialHistory)
  const [error, setError] = useState<string | null>(null)
  const [addOpen, setAddOpen] = useState(false)

  const runSearch = async () => {
    const q = query.trim()
    if (q.length < 2) return
    setSearching(true)
    try {
      setHits(
        workspace
          ? await searchMyWorkspace(workspace.id, q)
          : await searchMyDocuments(q),
      )
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Search failed')
    } finally {
      setSearching(false)
    }
  }

  const askKnowledge = async () => {
    const question = query.trim()
    if (question.length < 2) return
    setAsking(true)
    setError(null)
    setHits(null)
    try {
      const endpoint = workspace
        ? `/api/workspaces/${workspace.id}/ask`
        : '/api/knowledge/ask'
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question }),
      })
      const payload = (await response.json()) as WorkspaceAskEntry & {
        error?: string
      }
      if (!response.ok) throw new Error(payload.error || 'Could not answer that question')
      const entry: WorkspaceAskEntry = {
        id: payload.id,
        question: payload.question,
        answer: payload.answer,
        sources: payload.sources ?? [],
        mode: payload.mode,
        feedback: null,
        createdAt: payload.createdAt,
      }
      setAnswer(entry)
      setHistory((current) => [
        entry,
        ...current.filter((item) => item.id !== entry.id),
      ].slice(0, 8))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not answer that question')
    } finally {
      setAsking(false)
    }
  }

  const submitFeedback = async (feedback: 'helpful' | 'not_helpful') => {
    if (!answer?.id || answer.feedback === feedback) return
    const previous = answer
    const next = { ...answer, feedback }
    setAnswer(next)
    setHistory((items) => items.map((item) => item.id === next.id ? next : item))
    try {
      if (workspace) {
        await setWorkspaceAskFeedback(workspace.id, answer.id, feedback)
      } else {
        await setPersonalAskFeedback(answer.id, feedback)
      }
    } catch {
      setAnswer(previous)
      setHistory((items) => items.map((item) => item.id === previous.id ? previous : item))
      toast.error('Could not save feedback')
    }
  }

  const statusLabel = initialStatus.isReady
    ? `${initialStatus.indexedDocumentCount} documents searchable`
    : `${initialStatus.indexedDocumentCount} of ${initialStatus.documentCount} documents searchable`

  return (
    <div className="space-y-6">
      <section aria-labelledby="knowledge-ask-heading" className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="grid gap-8 p-6 lg:grid-cols-[minmax(0,1fr)_220px] lg:p-8">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
              <Sparkles className="size-3.5 text-foreground" />
              Ask HTML Docs
            </div>
            <h2 id="knowledge-ask-heading" className="mt-3 max-w-2xl font-serif text-3xl font-semibold tracking-[-0.025em] text-balance">
              {workspace ? 'Ask your workspace\'s memory.' : 'Ask your HTML Docs.'}
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
              {workspace
                ? 'Get a direct answer grounded in documents every member is allowed to access.'
                : 'Get a direct answer grounded in your indexed documents, with links back to every source.'}
            </p>

            <div className="mt-6 flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  className="h-11 bg-background pl-10 pr-3 shadow-sm"
                  placeholder="What did we decide about enterprise onboarding?"
                  value={query}
                  maxLength={500}
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.shiftKey) {
                      event.preventDefault()
                      void askKnowledge()
                    }
                  }}
                  aria-label={`Ask ${scopeLabel}`}
                />
              </div>
              <Button
                className="h-11 min-w-24"
                onClick={() => void askKnowledge()}
                disabled={asking || query.trim().length < 2}
              >
                {asking ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
                {asking ? 'Asking' : 'Ask'}
              </Button>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-citron-wash px-2.5 py-1 font-semibold text-foreground">
                <Database className="size-3" /> {scopeLabel}
              </span>
              <span className="inline-flex items-center gap-1.5">
                {initialStatus.isStale ? <AlertTriangle className="size-3.5 text-callout-amber" /> : <CheckCircle2 className="size-3.5 text-callout-green" />}
                {statusLabel}
              </span>
              <span>{relativeTime(initialStatus.lastIndexedAt)}</span>
            </div>

            {error && (
              <div role="alert" className="mt-4 rounded-lg bg-callout-red-bg px-3 py-2 text-sm text-callout-red">
                {error} Try a more specific question or search the matching passages directly.
              </div>
            )}
          </div>

          <aside className="border-t border-border pt-5 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <Clock3 className="size-3.5" /> Recent questions
            </div>
            {history.length ? (
              <div className="mt-3 divide-y divide-border">
                {history.slice(0, 5).map((item) => (
                  <button
                    key={item.id ?? `${item.createdAt}-${item.question}`}
                    type="button"
                    onClick={() => {
                      setAnswer(item)
                      setQuery(item.question)
                      setError(null)
                    }}
                    className="block w-full py-2.5 text-left text-xs leading-5 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal"
                  >
                    {item.question}
                  </button>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-xs leading-5 text-muted-foreground">
                Your grounded answers will stay here for quick reference.
              </p>
            )}
          </aside>
        </div>

        {asking && (
          <div className="border-t border-border px-6 py-7 lg:px-8" aria-live="polite">
            <div className="h-3 w-28 animate-pulse rounded bg-muted" />
            <div className="mt-5 space-y-3">
              <div className="h-3 w-full animate-pulse rounded bg-muted" />
              <div className="h-3 w-[92%] animate-pulse rounded bg-muted" />
              <div className="h-3 w-[74%] animate-pulse rounded bg-muted" />
            </div>
          </div>
        )}

        {!asking && answer && (
          <div className="border-t border-border">
            <div className="px-6 py-6 lg:px-8">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-muted-foreground">Answer from HTML Docs</div>
                  <h3 className="mt-1 font-serif text-xl font-semibold">{answer.question}</h3>
                </div>
                <div className="flex items-center gap-1" aria-label="Rate this answer">
                  <Button
                    type="button"
                    size="icon"
                    variant={answer.feedback === 'helpful' ? 'secondary' : 'ghost'}
                    className="size-8"
                    onClick={() => void submitFeedback('helpful')}
                    disabled={!answer.id}
                    title="Helpful answer"
                  >
                    <ThumbsUp className="size-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant={answer.feedback === 'not_helpful' ? 'secondary' : 'ghost'}
                    className="size-8"
                    onClick={() => void submitFeedback('not_helpful')}
                    disabled={!answer.id}
                    title="Answer needs work"
                  >
                    <ThumbsDown className="size-3.5" />
                  </Button>
                </div>
              </div>
              <div className="mt-5 max-w-3xl whitespace-pre-wrap font-serif text-sm leading-7 text-foreground">
                {citedAnswer(answer.answer, answer.sources)}
              </div>
              {answer.mode === 'extractive' && (
                <p className="mt-4 text-xs text-muted-foreground">
                  Showing matched passages because answer generation is temporarily unavailable.
                </p>
              )}
            </div>

            {answer.sources.length > 0 && (
              <div className="border-t border-border bg-muted/30 px-6 py-5 lg:px-8">
                <div className="text-xs font-semibold text-muted-foreground">
                  {answer.sources.length} cited source{answer.sources.length === 1 ? '' : 's'}
                </div>
                <div className="mt-3 divide-y divide-border border-y border-border">
                  {answer.sources.map((source) => (
                    <a
                      key={`${source.documentId}-${source.citation}`}
                      href={source.url || `/d/${source.documentId}`}
                      className="group grid gap-2 py-3 sm:grid-cols-[28px_minmax(0,220px)_1fr_auto] sm:items-center"
                    >
                      <span className="flex size-6 items-center justify-center rounded bg-citron-wash text-xs font-bold">{source.citation}</span>
                      <strong className="truncate text-xs">{source.title}</strong>
                      <span className="line-clamp-2 text-xs leading-5 text-muted-foreground">{source.snippet}</span>
                      <ExternalLink className="hidden size-3.5 text-muted-foreground transition-colors group-hover:text-foreground sm:block" />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      <div className="flex flex-col gap-3 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold">Search passages</h2>
          <p className="mt-1 text-xs text-muted-foreground">See the ranked source documents without generating an answer.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => void runSearch()} disabled={searching || query.trim().length < 2}>
            {searching ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}
            Search sources
          </Button>
          {workspace && (
            <Button variant="outline" onClick={() => setAddOpen(true)}>
              <Plus className="size-4" /> Add doc
            </Button>
          )}
        </div>
      </div>

      {hits !== null && (
        <div>
          <h3 className="text-sm font-semibold text-muted-foreground">
            {hits.length} result{hits.length === 1 ? '' : 's'}
          </h3>
          {hits.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">
              No matching passages. Try a more specific phrase or wait for indexing to finish.
            </p>
          ) : (
            <div className="mt-3 divide-y divide-border border-y border-border">
              {hits.map((hit) => (
                <a key={hit.documentId} href={hit.url || `/d/${hit.documentId}`} className="group grid gap-2 py-3 sm:grid-cols-[220px_1fr_auto] sm:items-center">
                  <strong className="truncate text-sm">{hit.title}</strong>
                  <span className="line-clamp-2 text-xs leading-5 text-muted-foreground">{hit.snippet}</span>
                  <ExternalLink className="hidden size-3.5 text-muted-foreground group-hover:text-foreground sm:block" />
                </a>
              ))}
            </div>
          )}
        </div>
      )}

      {workspace && (
        <AddDocDialog
          open={addOpen}
          onOpenChange={setAddOpen}
          workspaceId={workspace.id}
          onAdded={() => router.refresh()}
        />
      )}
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
    let cancelled = false
    const timer = window.setTimeout(() => {
      setLoading(true)
      setFilterQuery('')
      listUserDocsNotInWorkspace()
        .then((nextDocs) => {
          if (!cancelled) setDocs(nextDocs)
        })
        .catch(() => {
          if (!cancelled) toast.error('Could not load docs')
        })
        .finally(() => {
          if (!cancelled) setLoading(false)
        })
    }, 0)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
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
          <DialogDescription>
            Choose one of your personal documents to make it searchable by this workspace.
          </DialogDescription>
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
