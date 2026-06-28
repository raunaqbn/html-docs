'use client'

import { PanelLeftClose } from 'lucide-react'
import { DocumentTabsRail } from '@/components/tabs/document-tabs-rail'
import { OutlinePanel } from '@/components/outline-panel'

/**
 * Left navigation pane: document tabs (top) + outline / table of contents
 * (bottom), stacked vertically in one column.
 *
 * The two are laid out as flex children of a single column — the tabs rail
 * is `shrink-0` (its own bordered section, capped height with internal
 * scroll) and the outline takes the remaining space (`flex-1`, scrolls
 * independently). They never overlap: each owns a distinct, bounded region
 * of the pane.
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
  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Pane header with a collapse control */}
      <div className="flex shrink-0 items-center justify-between border-b border-border px-3 py-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Navigation
        </span>
        <button
          onClick={onClose}
          aria-label="Hide navigation pane"
          title="Hide navigation"
          className="rounded p-1 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
        >
          <PanelLeftClose className="size-4" />
        </button>
      </div>

      {/* Tabs — own bordered, height-capped section (shrink-0). */}
      <DocumentTabsRail documentId={documentId} canEdit={canEdit} />

      {/* Outline — takes the rest of the column and scrolls on its own. */}
      <div className="min-h-0 flex-1">
        <OutlinePanel shadowRoot={shadowRoot} contentSignature={contentSignature} />
      </div>
    </div>
  )
}
