'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { FileText, Plus, Pencil, Trash2, Check, X } from 'lucide-react'
import { toast } from 'sonner'
import {
  getDocumentTabs,
  createTab,
  renameTab,
  deleteTab,
  type DocumentTab,
} from '@/lib/actions/tabs'

const TAB_CACHE_TTL_MS = 5 * 60_000
const tabCache = new Map<
  string,
  { tabs: DocumentTab[]; expiresAt: number }
>()
const tabRequests = new Map<string, Promise<DocumentTab[]>>()

function cacheTabGroup(tabs: DocumentTab[]) {
  const entry = { tabs, expiresAt: Date.now() + TAB_CACHE_TTL_MS }
  for (const tab of tabs) tabCache.set(tab.id, entry)
}

function cachedTabs(documentId: string): DocumentTab[] | null {
  const entry = tabCache.get(documentId)
  if (!entry) return null
  if (entry.expiresAt <= Date.now()) {
    for (const tab of entry.tabs) tabCache.delete(tab.id)
    return null
  }
  return entry.tabs
}

function loadTabs(documentId: string, force = false): Promise<DocumentTab[]> {
  if (!force) {
    const cached = cachedTabs(documentId)
    if (cached) return Promise.resolve(cached)
  }

  const pending = tabRequests.get(documentId)
  if (pending) return pending

  const request = getDocumentTabs(documentId)
    .then((tabs) => {
      cacheTabGroup(tabs)
      return tabs
    })
    .finally(() => tabRequests.delete(documentId))
  tabRequests.set(documentId, request)
  return request
}

function invalidateTabGroup(tabs: DocumentTab[]) {
  for (const tab of tabs) tabCache.delete(tab.id)
}

/**
 * Left-rail tab list for multi-tab documents (ported from meta_docs).
 *
 * Each tab is a child document; switching navigates to that document's
 * editor route. Renders nothing when the document has no tabs (a lone
 * root), so single-page documents are unaffected.
 */
export function DocumentTabsRail({
  documentId,
  canEdit,
}: {
  documentId: string
  canEdit: boolean
}) {
  const router = useRouter()
  const [tabs, setTabs] = useState<DocumentTab[]>(
    () => cachedTabs(documentId) ?? [],
  )
  const [busy, setBusy] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draftTitle, setDraftTitle] = useState('')

  const refresh = useCallback(async () => {
    const next = await loadTabs(documentId, true)
    setTabs(next)
  }, [documentId])

  useEffect(() => {
    let active = true
    void loadTabs(documentId).then((next) => {
      if (active) setTabs(next)
    })
    return () => {
      active = false
    }
  }, [documentId])

  const handleAdd = useCallback(async () => {
    if (busy) return
    setBusy(true)
    try {
      const created = await createTab(documentId)
      if (created) {
        invalidateTabGroup(tabs)
        router.push(`/documents/${created.id}`)
      } else {
        toast.error('Could not create the tab.')
      }
    } finally {
      setBusy(false)
    }
  }, [busy, documentId, router, tabs])

  const handleRename = useCallback(
    async (tabId: string) => {
      const title = draftTitle.trim()
      setEditingId(null)
      if (!title) return
      const previousTitle =
        tabs.find((tab) => tab.id === tabId)?.title ?? 'Untitled'
      // Update the rail immediately. The old path waited for the rename
      // mutation and then paid for a second getDocumentTabs round-trip,
      // making a tiny label edit feel conspicuously slow.
      setTabs((current) =>
        current.map((tab) => (tab.id === tabId ? { ...tab, title } : tab)),
      )
      cacheTabGroup(
        tabs.map((tab) => (tab.id === tabId ? { ...tab, title } : tab)),
      )
      const renamed = await renameTab(tabId, title)
      if (!renamed) {
        const reverted = tabs.map((tab) =>
            tab.id === tabId ? { ...tab, title: previousTitle } : tab,
        )
        setTabs(reverted)
        cacheTabGroup(reverted)
        toast.error('Could not rename the tab.')
      }
    },
    [draftTitle, tabs],
  )

  const handleDelete = useCallback(
    async (tab: DocumentTab) => {
      if (tab.isRoot) return
      if (typeof window !== 'undefined' && !window.confirm(`Delete tab "${tab.title}"?`)) {
        return
      }
      const result = await deleteTab(tab.id)
      if (result) {
        invalidateTabGroup(tabs)
        // If we deleted the tab we're viewing, go to the root.
        if (tab.id === documentId) router.push(`/documents/${result.rootId}`)
        else await refresh()
      } else {
        toast.error('Could not delete the tab.')
      }
    },
    [documentId, router, refresh, tabs],
  )

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between px-3 pb-1 pt-2">
        <span className="text-[11px] font-medium text-muted-foreground">
          {tabs.length === 0
            ? 'Pages'
            : tabs.length === 1
              ? '1 page'
              : `${tabs.length} pages`}
        </span>
      </div>

      <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 py-1">
        {tabs.map((tab) => {
          const isActive = tab.id === documentId
          const isEditing = editingId === tab.id
          return (
            <li
              key={tab.id}
              className={`group relative flex min-h-9 items-center rounded-lg transition-colors ${
                isActive
                  ? 'bg-accent-soft text-foreground'
                  : 'text-sidebar-foreground hover:bg-sidebar-accent'
              }`}
            >
              {isActive && (
                <span
                  className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-foreground"
                  aria-hidden="true"
                />
              )}
              {isEditing ? (
                <div className="flex w-full items-center gap-1 px-2 py-1">
                  <input
                    autoFocus
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleRename(tab.id)
                      if (e.key === 'Escape') setEditingId(null)
                    }}
                    className="min-w-0 flex-1 rounded-md border border-border bg-background px-2 py-1 text-sm outline-none focus:border-foreground/30 focus:ring-2 focus:ring-ring/20"
                  />
                  <button
                    onClick={() => void handleRename(tab.id)}
                    className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-card hover:text-foreground"
                    aria-label="Save tab name"
                  >
                    <Check className="size-3.5" />
                  </button>
                  <button
                    onClick={() => setEditingId(null)}
                    className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-card hover:text-foreground"
                    aria-label="Cancel rename"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              ) : (
                <>
                  <Link
                    href={`/documents/${tab.id}`}
                    onClick={(event) => {
                      if (isActive) event.preventDefault()
                    }}
                    title={tab.title}
                    aria-current={isActive ? 'page' : undefined}
                    className="flex min-w-0 flex-1 items-center gap-2.5 py-2 pl-3 pr-2 text-left text-sm"
                  >
                    <FileText
                      className={`size-4 shrink-0 ${
                        isActive ? 'text-foreground' : 'text-muted-foreground'
                      }`}
                    />
                    <span className={`truncate ${isActive ? 'font-medium' : ''}`}>
                      {tab.title || 'Untitled'}
                    </span>
                  </Link>
                  {canEdit && (
                    <div className="mr-1 flex shrink-0 items-center rounded-md bg-inherit opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                      <button
                        onClick={() => {
                          setDraftTitle(tab.title)
                          setEditingId(tab.id)
                        }}
                        className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-card hover:text-foreground"
                        aria-label="Rename tab"
                      >
                        <Pencil className="size-3.5" />
                      </button>
                      {!tab.isRoot && (
                        <button
                          onClick={() => void handleDelete(tab)}
                          className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          aria-label="Delete tab"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}
            </li>
          )
        })}
      </ul>

      {canEdit && (
        <div className="shrink-0 p-2">
          <button
            onClick={handleAdd}
            disabled={busy}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground disabled:cursor-wait disabled:opacity-50"
            title="Add a page"
            aria-label="Add a page"
          >
            <span className="grid size-5 place-items-center rounded-md border border-sidebar-border bg-card">
              <Plus className="size-3.5" />
            </span>
            {busy ? 'Creating page…' : 'New page'}
          </button>
        </div>
      )}
    </div>
  )
}
