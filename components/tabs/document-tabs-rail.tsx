'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Files, Plus, Pencil, Trash2, Check, X } from 'lucide-react'
import { toast } from 'sonner'
import {
  getDocumentTabs,
  createTab,
  renameTab,
  deleteTab,
  type DocumentTab,
} from '@/lib/actions/tabs'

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
  const [tabs, setTabs] = useState<DocumentTab[]>([])
  const [busy, setBusy] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draftTitle, setDraftTitle] = useState('')

  const refresh = useCallback(async () => {
    const next = await getDocumentTabs(documentId)
    setTabs(next)
  }, [documentId])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const handleAdd = useCallback(async () => {
    if (busy) return
    setBusy(true)
    try {
      const created = await createTab(documentId)
      if (created) {
        router.push(`/documents/${created.id}`)
      } else {
        toast.error('Could not create the tab.')
      }
    } finally {
      setBusy(false)
    }
  }, [busy, documentId, router])

  const handleRename = useCallback(
    async (tabId: string) => {
      const title = draftTitle.trim()
      setEditingId(null)
      if (!title) return
      const renamed = await renameTab(tabId, title)
      if (!renamed) toast.error('Could not rename the tab.')
      await refresh()
    },
    [draftTitle, refresh],
  )

  const handleDelete = useCallback(
    async (tab: DocumentTab) => {
      if (tab.isRoot) return
      if (typeof window !== 'undefined' && !window.confirm(`Delete tab "${tab.title}"?`)) {
        return
      }
      const result = await deleteTab(tab.id)
      if (result) {
        // If we deleted the tab we're viewing, go to the root.
        if (tab.id === documentId) router.push(`/documents/${result.rootId}`)
        else await refresh()
      } else {
        toast.error('Could not delete the tab.')
      }
    },
    [documentId, router, refresh],
  )

  // Single-page document — no rail.
  if (tabs.length <= 1 && !canEdit) return null
  if (tabs.length <= 1) {
    // Still offer an "add tab" affordance so a single doc can become tabbed.
    return (
      <div className="shrink-0 border-b border-border">
        <div className="flex items-center justify-between px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          <span className="flex items-center gap-2">
            <Files className="size-3.5" />
            Tabs
          </span>
          <button
            onClick={handleAdd}
            disabled={busy}
            className="rounded p-0.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:opacity-50"
            title="Add a tab"
            aria-label="Add a tab"
          >
            <Plus className="size-3.5" />
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="shrink-0 border-b border-border">
      <div className="flex items-center justify-between px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        <span className="flex items-center gap-2">
          <Files className="size-3.5" />
          Tabs
        </span>
        {canEdit && (
          <button
            onClick={handleAdd}
            disabled={busy}
            className="rounded p-0.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:opacity-50"
            title="Add a tab"
            aria-label="Add a tab"
          >
            <Plus className="size-3.5" />
          </button>
        )}
      </div>
      <ul className="max-h-48 overflow-y-auto pb-1.5">
        {tabs.map((tab) => {
          const isActive = tab.id === documentId
          const isEditing = editingId === tab.id
          return (
            <li key={tab.id} className="group flex items-center">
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
                    className="min-w-0 flex-1 rounded border border-border bg-background px-1.5 py-0.5 text-sm outline-none focus:border-accent"
                  />
                  <button
                    onClick={() => void handleRename(tab.id)}
                    className="rounded p-0.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
                    aria-label="Save tab name"
                  >
                    <Check className="size-3.5" />
                  </button>
                  <button
                    onClick={() => setEditingId(null)}
                    className="rounded p-0.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
                    aria-label="Cancel rename"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              ) : (
                <>
                  <button
                    onClick={() => {
                      if (!isActive) router.push(`/documents/${tab.id}`)
                    }}
                    title={tab.title}
                    className={`min-w-0 flex-1 truncate py-1.5 pl-3 pr-2 text-left text-sm transition-colors hover:bg-secondary ${
                      isActive ? 'bg-accent-soft font-medium text-accent' : 'text-foreground'
                    }`}
                  >
                    {tab.title}
                  </button>
                  {canEdit && (
                    <div className="flex shrink-0 items-center pr-2 opacity-0 transition-opacity group-hover:opacity-100">
                      <button
                        onClick={() => {
                          setDraftTitle(tab.title)
                          setEditingId(tab.id)
                        }}
                        className="rounded p-0.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
                        aria-label="Rename tab"
                      >
                        <Pencil className="size-3" />
                      </button>
                      {!tab.isRoot && (
                        <button
                          onClick={() => void handleDelete(tab)}
                          className="rounded p-0.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          aria-label="Delete tab"
                        >
                          <Trash2 className="size-3" />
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
    </div>
  )
}
