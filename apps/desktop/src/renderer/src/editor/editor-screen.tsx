import { useEffect, useState } from 'react'
import { ShadowDomViewer } from '@html-docs/editor/viewer/shadow-dom-viewer'
import type { LoadedDoc } from '../../../shared/ipc-contract'

/**
 * M2: read-only document view. The editing controller (debounced saves,
 * structural ops, undo stack, watcher-driven live patching) lands in M3 —
 * this screen already consumes LoadedDoc and the docChanged event so M3
 * only swaps readOnly off and adds handlers.
 */
export function EditorScreen({ docId }: { docId: string }) {
  const [doc, setDoc] = useState<LoadedDoc | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    window.htmldocs.vault
      .readDoc(docId)
      .then((d) => {
        if (!cancelled) setDoc(d)
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e))
      })
    return () => {
      cancelled = true
    }
  }, [docId])

  // External change (M3 wires the watcher; the event channel exists now).
  useEffect(() => {
    return window.htmldocs.vault.onDocChanged((e) => {
      if (e.docId === docId) setDoc(e.doc)
    })
  }, [docId])

  if (error) {
    return <div className="p-8 text-sm text-red-600">Failed to open document: {error}</div>
  }
  if (!doc) {
    return <div className="p-8 text-sm text-muted-foreground">Opening…</div>
  }

  return (
    <div className="flex h-full flex-col">
      <header className="titlebar-drag flex h-12 shrink-0 items-center gap-2 border-b border-border px-4 pt-2">
        <h1 className="truncate text-sm font-semibold">{doc.title}</h1>
        <span className="truncate text-xs text-muted-foreground">{doc.relPath}</span>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto bg-card">
        <ShadowDomViewer
          documentId={doc.docId}
          html={doc.shellHtml}
          regions={doc.regions}
          saveRegion={async () => {}}
          readOnly
          isBlank={doc.isBlank}
        />
      </div>
    </div>
  )
}
