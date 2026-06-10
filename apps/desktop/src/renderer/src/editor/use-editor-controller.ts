/**
 * Desktop editor controller — the slim local-first counterpart of the web
 * app's document-viewer orchestration. Structural ops go straight to the
 * vault over IPC (sub-millisecond, so no optimistic-apply machinery) and
 * the returned MutationResult patches local state synchronously.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import type { StructuralOp } from '@html-docs/editor/mutations'
import type { LoadedDoc } from '../../../shared/ipc-contract'

interface Snapshot {
  shellHtml: string
  regions: Record<string, string>
}

const MAX_UNDO = 50

export interface EditorController {
  doc: LoadedDoc | null
  error: string | null
  shadowRootRef: React.RefObject<ShadowRoot | null>
  onShadowRootReady: (root: ShadowRoot) => void
  saveRegion: (regionKey: string, content: string) => Promise<void>
  /** Run a structural op; returns the focus target region (if any). */
  applyOp: (op: StructuralOp, focus?: 'start' | 'end') => Promise<string | null>
  undo: () => boolean
  redo: () => boolean
  focusRegion: (regionKey: string, where: 'start' | 'end') => void
  /** Latest region contents as known by the controller (regions prop). */
  setDocFromExternal: (doc: LoadedDoc) => void
}

export function useEditorController(docId: string): EditorController {
  const [doc, setDoc] = useState<LoadedDoc | null>(null)
  const [error, setError] = useState<string | null>(null)
  const shadowRootRef = useRef<ShadowRoot | null>(null)
  const undoStack = useRef<Snapshot[]>([])
  const redoStack = useRef<Snapshot[]>([])
  // Live mirror of region contents (ShadowDomViewer saves flow through
  // saveRegion below, so `doc.regions` in state can lag what's on screen).
  const liveRegions = useRef<Record<string, string>>({})

  useEffect(() => {
    let cancelled = false
    window.htmldocs.vault
      .readDoc(docId)
      .then((d) => {
        if (cancelled) return
        liveRegions.current = { ...d.regions }
        setDoc(d)
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e))
      })
    return () => {
      cancelled = true
    }
  }, [docId])

  const onShadowRootReady = useCallback((root: ShadowRoot) => {
    shadowRootRef.current = root
  }, [])

  const focusRegion = useCallback((regionKey: string, where: 'start' | 'end') => {
    // Wait two frames: React commit + ShadowDomViewer's own DOM sync.
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const root = shadowRootRef.current
        if (!root) return
        const el = root.querySelector<HTMLElement>(`[data-editable-region="${regionKey}"]`)
        if (!el) return
        el.focus()
        const sel = (root as unknown as { getSelection?: () => Selection | null }).getSelection?.() ??
          window.getSelection()
        if (!sel) return
        const range = document.createRange()
        range.selectNodeContents(el)
        range.collapse(where === 'start')
        sel.removeAllRanges()
        sel.addRange(range)
      })
    })
  }, [])

  const saveRegion = useCallback(
    async (regionKey: string, content: string) => {
      liveRegions.current[regionKey] = content
      await window.htmldocs.vault.saveRegion(docId, regionKey, content)
    },
    [docId],
  )

  const pushUndo = useCallback(() => {
    if (!doc) return
    undoStack.current.push({
      shellHtml: doc.shellHtml,
      regions: { ...liveRegions.current },
    })
    if (undoStack.current.length > MAX_UNDO) undoStack.current.shift()
    redoStack.current = []
  }, [doc])

  const applySnapshot = useCallback(
    (snap: Snapshot) => {
      liveRegions.current = { ...snap.regions }
      setDoc((d) => (d ? { ...d, shellHtml: snap.shellHtml, regions: snap.regions } : d))
      void window.htmldocs.vault.restoreSnapshot(docId, snap)
    },
    [docId],
  )

  const applyOp = useCallback(
    async (op: StructuralOp, focus: 'start' | 'end' = 'start'): Promise<string | null> => {
      if (!doc) return null
      pushUndo()
      const result = await window.htmldocs.vault.applyStructural(docId, op)
      if (!result.ok) {
        undoStack.current.pop()
        console.warn('[editor] structural op failed:', result.error)
        return null
      }
      for (const [k, v] of Object.entries(result.updateRegions)) liveRegions.current[k] = v
      for (const [k, v] of Object.entries(result.insertRegions)) liveRegions.current[k] = v
      for (const k of result.deleteRegionKeys) delete liveRegions.current[k]
      setDoc((d) =>
        d
          ? {
              ...d,
              shellHtml: result.shellChanged ? result.newHtml : d.shellHtml,
              regions: { ...liveRegions.current },
            }
          : d,
      )
      if (result.newRegionKey) focusRegion(result.newRegionKey, focus)
      else if (result.mergedIntoKey) focusRegion(result.mergedIntoKey, 'end')
      return result.newRegionKey ?? result.mergedIntoKey ?? null
    },
    [doc, docId, pushUndo, focusRegion],
  )

  const undo = useCallback((): boolean => {
    const snap = undoStack.current.pop()
    if (!snap || !doc) return false
    redoStack.current.push({ shellHtml: doc.shellHtml, regions: { ...liveRegions.current } })
    applySnapshot(snap)
    return true
  }, [doc, applySnapshot])

  const redo = useCallback((): boolean => {
    const snap = redoStack.current.pop()
    if (!snap || !doc) return false
    undoStack.current.push({ shellHtml: doc.shellHtml, regions: { ...liveRegions.current } })
    applySnapshot(snap)
    return true
  }, [doc, applySnapshot])

  const setDocFromExternal = useCallback((next: LoadedDoc) => {
    liveRegions.current = { ...next.regions }
    setDoc(next)
  }, [])

  return {
    doc,
    error,
    shadowRootRef,
    onShadowRootReady,
    saveRegion,
    applyOp,
    undo,
    redo,
    focusRegion,
    setDocFromExternal,
  }
}
