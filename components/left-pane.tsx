'use client'

import { useState } from 'react'
import { Files, ListTree, PanelLeftClose } from 'lucide-react'
import { DocumentTabsRail } from '@/components/tabs/document-tabs-rail'
import { OutlinePanel } from '@/components/outline-panel'

/**
 * Compact document navigator. Pages and outline share the same space instead
 * of competing in permanently stacked sections, which keeps the pane useful
 * even when a document has only one page or no headings yet.
 */
export function LeftPane({
  documentId,
  canEdit,
  shadowRoot,
  contentSignature,
  onClose,
}: {
  documentId: string
  canEdit: boolean
  shadowRoot: ShadowRoot | null
  contentSignature: string
  onClose: () => void
}) {
  const [view, setView] = useState<'pages' | 'outline'>('pages')

  return (
    <div className="flex h-full min-h-0 flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex shrink-0 items-center justify-between px-3 pb-2 pt-3">
        <div>
          <p className="text-sm font-semibold tracking-tight">Document</p>
          <p className="text-[11px] text-muted-foreground">Navigate your workspace</p>
        </div>
        <button
          onClick={onClose}
          aria-label="Hide navigation pane"
          title="Hide navigation"
          className="grid size-8 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground"
        >
          <PanelLeftClose className="size-4.5" />
        </button>
      </div>

      <div
        className="mx-3 mb-2 grid shrink-0 grid-cols-2 rounded-lg bg-sidebar-accent p-1"
        role="tablist"
        aria-label="Document navigation"
      >
        <button
          type="button"
          role="tab"
          aria-selected={view === 'pages'}
          onClick={() => setView('pages')}
          className={`flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-all ${
            view === 'pages'
              ? 'bg-card text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <Files className="size-3.5" />
          Pages
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === 'outline'}
          onClick={() => setView('outline')}
          className={`flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-all ${
            view === 'outline'
              ? 'bg-card text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <ListTree className="size-3.5" />
          Outline
        </button>
      </div>

      <div
        role="tabpanel"
        className="min-h-0 flex-1 overflow-hidden"
        aria-label={view === 'pages' ? 'Document pages' : 'Document outline'}
      >
        {view === 'pages' ? (
          <DocumentTabsRail documentId={documentId} canEdit={canEdit} />
        ) : (
          <OutlinePanel shadowRoot={shadowRoot} contentSignature={contentSignature} />
        )}
      </div>
    </div>
  )
}
