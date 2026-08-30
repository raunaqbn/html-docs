'use client'

import { useEffect, useRef, useCallback, useState } from 'react'
import { initializeInteractivePatterns, type PatternCleanup } from '../runtime/interactive-patterns'
import { BLANK_DOC_STYLESHEET } from '../blocks/blank-doc-styles'
import { linkifyElement, isUrl, anchorHtml } from '../runtime/linkify'
import { IMAGE_RESIZE_CSS, setupImageResize } from '../runtime/image-resize'
import { reconstructRegionHtml } from '../runtime/region-html'
import {
  applyTrackedTableCommand,
  getTableContext,
  type TableCommand,
  type TableCommandChange,
  type TableContext,
} from '../runtime/table-operations'
import {
  setupTableInteractions,
  type TableInteractionController,
} from '../runtime/table-interactions'
import {
  flattenClipboardHtmlForRegion,
  isSafeClipboardUrl,
  sanitizeClipboardHtml,
} from '../runtime/clipboard-sanitize'
import {
  RegionSaveQueue,
  loadRegionDrafts,
  removeRegionDraft,
  storeRegionDraft,
  type RegionSaveStatus,
} from '../runtime/region-save-queue'
import { stripEditorHighlights } from '../runtime/highlight-sanitize'
import { serializeCheckboxChange } from '../runtime/checkbox-state'

export interface RegionInputActivity {
  regionKey: string
  content: string
  inputType: string
}

interface CommentHighlight {
  regionKey: string
  selectedText: string
  commentId: string
}

interface StandaloneHighlight {
  id: string
  regionKey: string
  selectedText: string
  /** Who highlighted it — shown as a "Highlighted by <name>" tooltip. */
  userName?: string | null
}

interface ShadowDomViewerProps {
  documentId: string
  html: string
  regions: Record<string, string>
  /** Forces a deliberate content rebuild without remounting the parent.
   *  Use after a server-authoritative agent edit that must replace the
   *  currently focused region immediately. */
  refreshKey?: number
  /** Persists a region's content. Called (debounced) as the user types.
   *  Web passes the updateRegion server action bound to the doc id;
   *  desktop passes an IPC call into the vault. The viewer itself is
   *  persistence-agnostic. */
  saveRegion: (regionKey: string, content: string) => Promise<void>
  onRegionChange?: (regionKey: string, content: string) => void
  activeRegion?: string | null
  /** Optional copy shown beside the persistent insertion marker when focus
   *  leaves the editor. The marker itself remains visible without a label so
   *  the active block never becomes ambiguous while using adjacent tools. */
  persistentInsertionLabel?: string
  onRegionFocus?: (regionKey: string | null) => void
  regionsWithComments?: Set<string>
  commentHighlights?: CommentHighlight[]
  /** Standalone highlights (author-attributed passages, no comment thread). */
  standaloneHighlights?: StandaloneHighlight[]
  /** Fired when a standalone highlight mark is clicked (e.g. to remove it). */
  onStandaloneHighlightClick?: (highlightId: string) => void
  readOnly?: boolean
  onContextMenu?: (event: {
    x: number
    y: number
    regionKey: string
    selectedText: string
    isHtmlBlock?: boolean
    tableContext?: TableContext
    onTableCommand?: (command: TableCommand, value?: string) => boolean
  }) => void
  onCommentHighlightClick?: (commentId: string) => void
  /** Fired (debounced) whenever the user's text selection changes
   *  inside the shadow DOM. text === '' / null means the selection
   *  collapsed. Used by the chat panel to surface a "selected:" chip. */
  onSelectionChange?: (selection: {
    regionKey: string
    regionKeys: string[]
    text: string
    rect?: DOMRect
    /** Visible-text offsets inside regionKey when the range stays in one block. */
    from?: number
    to?: number
  } | null) => void
  /** When set, scroll the matching comment highlight mark into view. */
  activeHighlightCommentId?: string | null
  /** Callback when Shadow DOM root is created and ready for use. */
  onShadowRootReady?: (shadowRoot: ShadowRoot) => void
  /** True for Notion-style blank docs. Injects default prose styling so
   *  the doc isn't browser-default Times New Roman. Imported docs leave
   *  this false and bring their own CSS. */
  isBlank?: boolean
  /** Fired when getFullHtml encounters a {{region-xxx}} placeholder
   *  that isn't in the local regions map — usually indicates the
   *  optimistic apply missed a key and we should refetch the doc to
   *  reconcile. Wired by document-viewer to a one-shot refetch. */
  onOrphanPlaceholder?: (regionKey: string) => void
  /** Fired when the user pastes image bytes into a region (e.g.
   *  Cmd+V after a screenshot). The handler receives the regionKey
   *  the caret was in plus the image File. Caller should insert the
   *  image inline. Returns true if the paste was handled (caller
   *  should call e.preventDefault); false to fall through to default
   *  contenteditable paste behavior. */
  onPasteImage?: (regionKey: string, file: File) => boolean
  /** Fired when the user drops one or more image files onto a region
   *  in the shadow DOM. The handler receives the anchor regionKey
   *  (the region the cursor was over at drop time) plus the dropped
   *  Files. Caller inserts the images inline. */
  onDropImages?: (anchorRegionKey: string, files: File[]) => void
  /** Fired when the user performs a delete / cut / type-over that spans
   *  multiple editable regions. The handler should: delete the listed
   *  regions, update truncated regions with their new content, and
   *  reload the document focusing on the specified region. */
  onMultiBlockDelete?: (ops: {
    deleteRegionKeys: string[]
    truncateRegions: Array<{ regionKey: string; newContent: string }>
    focusRegionKey?: string
  }) => void
  /** Structural undo (Cmd+Z after a split/delete/convert). Return true
   *  if the undo was handled, false to let the browser do its thing. */
  onStructuralUndo?: () => boolean
  /** Structural redo (Cmd+Shift+Z). Same return convention. */
  onStructuralRedo?: () => boolean
  /** Fires immediately (not debounced) on every character-level input,
   *  including historyUndo/historyRedo. The host uses the live content to
   *  hand Cmd+Z back to structural undo once native history reaches its
   *  structural baseline. */
  onInputActivity?: (activity: RegionInputActivity) => void
  /** Returns true when the PARENT will place the caret after this html
   *  change (e.g. a structural split/insert sets a pending focus target).
   *  When true, the viewer skips its own offset-based caret restore so the
   *  two systems don't fight — which otherwise paints the caret in the
   *  wrong spot (end of the head block) for one frame before the parent
   *  corrects it. Returns false / undefined for ordinary html changes,
   *  where the viewer's restore is the only caret authority. */
  willFocusExternally?: () => boolean
  /** Called once right before an image resize drag starts, and once
   *  right before an image is removed via the click-to-select +
   *  Delete/Backspace path. Both mutate the DOM directly and persist
   *  via saveRegion, bypassing both the browser's native undo (no
   *  input event fires) and the parent's structural-undo stack (which
   *  only records entries around reloadDoc) — this is the parent's one
   *  hook to record an undo entry for those two operations. */
  onBeforeImageStructuralChange?: () => void
  /** Records a direct table-DOM mutation as one reversible structural edit. */
  onTableCommandChange?: (
    regionKey: string,
    change: TableCommandChange,
  ) => void
  /** Opens the source editor for an atomic HTML / SVG block. */
  onHtmlBlockEdit?: (regionKey: string) => void
  /** Document-level save state for reliable status copy in the host UI. */
  onSaveStatusChange?: (status: RegionSaveStatus) => void
  /** Exposes explicit save/retry controls without coupling the viewer to web UI. */
  onSaveControllerReady?: (
    controller: {
      flush: () => Promise<void>
      retry: () => void
      discard: (regionKeys: string[]) => void
      restore: (entries: Record<string, string>) => void
      getPending: () => Record<string, string>
    } | null,
  ) => void
  /** Reports crash-recovered local drafts after the first client render. */
  onDraftRecovery?: (result: {
    recovered: number
    conflicted: number
  }) => void
}

export function ShadowDomViewer({
  documentId,
  html,
  regions,
  refreshKey = 0,
  saveRegion: persistRegion,
  onRegionChange,
  activeRegion,
  persistentInsertionLabel,
  onRegionFocus,
  regionsWithComments = new Set(),
  commentHighlights = [],
  standaloneHighlights = [],
  onStandaloneHighlightClick,
  readOnly = false,
  onContextMenu,
  onCommentHighlightClick,
  onSelectionChange,
  activeHighlightCommentId,
  onShadowRootReady,
  isBlank = false,
  onOrphanPlaceholder,
  onPasteImage,
  onDropImages,
  onMultiBlockDelete,
  onStructuralUndo,
  onStructuralRedo,
  onInputActivity,
  willFocusExternally,
  onBeforeImageStructuralChange,
  onTableCommandChange,
  onHtmlBlockEdit,
  onSaveStatusChange,
  onSaveControllerReady,
  onDraftRecovery,
}: ShadowDomViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const shadowRootRef = useRef<ShadowRoot | null>(null)
  const [isSaving, setIsSaving] = useState<string | null>(null)
  // Latest typed content per region, set synchronously on every input —
  // ahead of the 500ms debounced save. getFullHtml() must prefer this over
  // the `regions` prop: the shadow-DOM init effect below rebuilds the whole
  // tree from getFullHtml() whenever `readOnly` flips (e.g. clicking Done),
  // and without this, a rebuild that lands inside the debounce window would
  // read the stale `regions` prop and revert whatever was just typed.
  const pendingEditsRef = useRef<Record<string, string>>({})
  const lastSavedContentRef = useRef<Record<string, string>>({})
  const saveQueueRef = useRef<RegionSaveQueue | null>(null)
  const recoveredDraftsRef = useRef<ReturnType<typeof loadRegionDrafts> | null>(
    null,
  )
  const draftRecoverySummaryRef = useRef({ recovered: 0, conflicted: 0 })
  if (
    recoveredDraftsRef.current === null &&
    typeof window !== 'undefined'
  ) {
    const drafts = loadRegionDrafts(window.localStorage, documentId)
    recoveredDraftsRef.current = drafts
    for (const [regionKey, draft] of Object.entries(drafts)) {
      if (!(regionKey in regions)) continue
      pendingEditsRef.current[regionKey] = draft.content
      draftRecoverySummaryRef.current.recovered += 1
      if (regions[regionKey] !== draft.baseContent) {
        draftRecoverySummaryRef.current.conflicted += 1
      }
    }
  }
  const interactivePatternsRef = useRef<PatternCleanup[]>([])
  const imageResizeCleanupRef = useRef<(() => void) | null>(null)
  // Snapshot of the last `regions` object we synced into the DOM. We use it
  // to diff against the next `regions` value so we only touch elements whose
  // stored content actually changed — preserving comment <mark> wrappers and
  // any other DOM annotations on regions that didn't change.
  const previousRegionsRef = useRef<Record<string, string>>({})
  // Latest selection text inside the shadow root. `shadowRoot.getSelection()`
  // is Chrome-only — Firefox/Safari leave selection invisible to JS once it's
  // inside a shadow tree. We listen to mouseup/keyup/selectionchange and stash
  // whatever text we can read so the contextmenu handler always has *some*
  // value to hand back, regardless of browser.
  const currentSelectionRef = useRef<string>('')
  // Set by the main shadow-init effect when the rendered HTML still contains
  // a Tailwind Play CDN script (server-side precompile didn't / couldn't
  // strip it). Triggers the hidden-iframe bridge effect to load the CDN
  // against a copy of the shadow content and mirror the generated styles
  // back into the shadow root.
  const needsTailwindBridgeRef = useRef(false)
  // Cleanup handle for the iframe bridge so we tear it down on unmount /
  // when html changes.
  const tailwindBridgeCleanupRef = useRef<(() => void) | null>(null)
  const tableCellWirersRef = useRef(
    new WeakMap<HTMLElement, (cell: HTMLElement) => void>(),
  )
  const wiredTableCellsRef = useRef(new WeakSet<HTMLElement>())
  
  // Use refs for callbacks so they can be updated without rebuilding Shadow DOM
  const onRegionFocusRef = useRef(onRegionFocus)
  const onContextMenuRef = useRef(onContextMenu)
  const onCommentHighlightClickRef = useRef(onCommentHighlightClick)
  const onStandaloneHighlightClickRef = useRef(onStandaloneHighlightClick)
  const onPasteImageRef = useRef(onPasteImage)
  const onDropImagesRef = useRef(onDropImages)
  const onSelectionChangeRef = useRef(onSelectionChange)
  const onMultiBlockDeleteRef = useRef(onMultiBlockDelete)
  const onStructuralUndoRef = useRef(onStructuralUndo)
  const onStructuralRedoRef = useRef(onStructuralRedo)
  const onInputActivityRef = useRef(onInputActivity)
  const willFocusExternallyRef = useRef(willFocusExternally)
  const onBeforeImageStructuralChangeRef = useRef(onBeforeImageStructuralChange)
  const onTableCommandChangeRef = useRef(onTableCommandChange)
  const onHtmlBlockEditRef = useRef(onHtmlBlockEdit)
  const persistRegionRef = useRef(persistRegion)
  const onRegionChangeRef = useRef(onRegionChange)
  const onSaveStatusChangeRef = useRef(onSaveStatusChange)

  // True while an IME / dead-key composition is in flight. We must NOT
  // persist partial composition text, NOR patch any region's innerHTML
  // (remote sync) while composing — either one cancels the composition
  // and corrupts accented / CJK / autocomplete input.
  const isComposingRef = useRef(false)

  // Keep refs updated
  useEffect(() => {
    onRegionFocusRef.current = onRegionFocus
    onContextMenuRef.current = onContextMenu
    onCommentHighlightClickRef.current = onCommentHighlightClick
    onStandaloneHighlightClickRef.current = onStandaloneHighlightClick
    onPasteImageRef.current = onPasteImage
    onDropImagesRef.current = onDropImages
    onSelectionChangeRef.current = onSelectionChange
    onMultiBlockDeleteRef.current = onMultiBlockDelete
    onStructuralUndoRef.current = onStructuralUndo
    onStructuralRedoRef.current = onStructuralRedo
    onInputActivityRef.current = onInputActivity
    willFocusExternallyRef.current = willFocusExternally
    onBeforeImageStructuralChangeRef.current = onBeforeImageStructuralChange
    onTableCommandChangeRef.current = onTableCommandChange
    onHtmlBlockEditRef.current = onHtmlBlockEdit
    persistRegionRef.current = persistRegion
    onRegionChangeRef.current = onRegionChange
    onSaveStatusChangeRef.current = onSaveStatusChange
  }, [onRegionFocus, onContextMenu, onCommentHighlightClick, onStandaloneHighlightClick, onPasteImage, onDropImages, onSelectionChange, onMultiBlockDelete, onStructuralUndo, onStructuralRedo, onInputActivity, willFocusExternally, onBeforeImageStructuralChange, onTableCommandChange, onHtmlBlockEdit, persistRegion, onRegionChange, onSaveStatusChange])

  // Track which regions have had recent local edits (input events).
  // This is a more reliable guard than shadowRoot.activeElement (which
  // is Chrome-only) against clobbering a region the user is actively
  // typing in with stale remote or echoed content.
  const recentlyEditedRef = useRef<Record<string, number>>({})

  useEffect(() => {
    let active = true
    const queue = new RegionSaveQueue({
      save: (regionKey, content) =>
        persistRegionRef.current(regionKey, content),
      initialContent: regions,
      isOnline: () =>
        typeof navigator === 'undefined' ? true : navigator.onLine,
      onSaved: (regionKey, content) => {
        lastSavedContentRef.current[regionKey] = content
        const acknowledgedLatest =
          pendingEditsRef.current[regionKey] === content
        if (acknowledgedLatest) {
          delete pendingEditsRef.current[regionKey]
          if (typeof window !== 'undefined') {
            removeRegionDraft(window.localStorage, documentId, regionKey)
          }
          onRegionChangeRef.current?.(regionKey, content)
        }
      },
      onStatusChange: (status) => {
        if (!active) return
        const activeKey =
          status.savingRegionKeys[0] ??
          status.failedRegionKeys[0] ??
          null
        setIsSaving(activeKey)
        onSaveStatusChangeRef.current?.(status)
      },
    })
    saveQueueRef.current = queue

    // Recovered drafts are rendered immediately from pendingEditsRef, then
    // enter the same serialized/retrying path as newly typed content.
    for (const [regionKey, draft] of Object.entries(
      recoveredDraftsRef.current ?? {},
    )) {
      if (regionKey in regions) queue.enqueue(regionKey, draft.content)
    }

    onSaveControllerReady?.({
      flush: () => queue.flushAll(),
      retry: () => queue.retryAll(),
      discard: (regionKeys) => {
        queue.discard(regionKeys)
        for (const regionKey of regionKeys) {
          delete pendingEditsRef.current[regionKey]
          if (typeof window !== 'undefined') {
            removeRegionDraft(window.localStorage, documentId, regionKey)
          }
        }
      },
      // Undo a `discard`. `discard` drops a region's queued content and its
      // crash-recovery draft on the promise that a higher-level atomic
      // mutation is about to persist that content. When the mutation instead
      // fails, nothing used to repay that promise and the text was gone from
      // every copy at once. Callers on a structural-failure path use this to
      // put it back under the queue's normal retry protection.
      restore: (entries) => {
        for (const [regionKey, content] of Object.entries(entries)) {
          pendingEditsRef.current[regionKey] = content
          if (typeof window !== 'undefined') {
            storeRegionDraft(window.localStorage, documentId, regionKey, {
              content,
              baseContent:
                lastSavedContentRef.current[regionKey] ??
                regions[regionKey] ??
                '',
              updatedAt: Date.now(),
            })
          }
          queue.enqueue(regionKey, content)
        }
      },
      getPending: () => ({ ...pendingEditsRef.current }),
    })
    const onOnline = () => queue.retryAll()
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') void queue.flushAll()
    }
    const onPageHide = () => void queue.flushAll()
    window.addEventListener('online', onOnline)
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('pagehide', onPageHide)

    return () => {
      active = false
      window.removeEventListener('online', onOnline)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('pagehide', onPageHide)
      // Start one final best-effort attempt. Unacknowledged values remain in
      // localStorage and are restored on the next visit.
      void queue.flushAll()
      queue.dispose()
      if (saveQueueRef.current === queue) saveQueueRef.current = null
      onSaveControllerReady?.(null)
    }
    // A document id identifies one queue lifetime. Callback refs keep the
    // queue stable across ordinary React renders and parent state updates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documentId])

  useEffect(() => {
    const summary = draftRecoverySummaryRef.current
    if (summary.recovered > 0) onDraftRecovery?.(summary)
  }, [onDraftRecovery])

  useEffect(() => {
    const queue = saveQueueRef.current
    if (!queue) return
    for (const [regionKey, content] of Object.entries(regions)) {
      queue.reconcilePersisted(regionKey, content)
    }
  }, [regions])

  // Reconstruct HTML with region content.
  // Single regex pass — O(n) over the HTML — instead of O(n*m) where m
  // is the number of regions. With 1000+ regions per document the loop
  // version was both slow and dropped placeholders that didn't have a
  // matching key (leaving raw {{region-xxx}} text in the output).
  const getFullHtml = useCallback(() => {
    return reconstructRegionHtml(
      html,
      regions,
      pendingEditsRef.current,
      (key) => {
        // Defensive: an orphan placeholder (key in shell but no row in
        // local regions) used to render as literal "{{region-xxx}}" text.
        // Render it empty and ask the parent to reconcile from the DB.
        console.warn('[shadow-dom-viewer] orphan placeholder', key)
        onOrphanPlaceholder?.(key)
      },
    )
  }, [html, regions, onOrphanPlaceholder])

  // Immediate save through the same serialized queue used for typing.
  const saveRegion = useCallback(async (regionKey: string, content: string) => {
    content = stripEditorHighlights(content)
    pendingEditsRef.current[regionKey] = content
    if (typeof window !== 'undefined') {
      storeRegionDraft(window.localStorage, documentId, regionKey, {
        content,
        baseContent:
          lastSavedContentRef.current[regionKey] ?? regions[regionKey] ?? '',
        updatedAt: Date.now(),
      })
    }
    const queue = saveQueueRef.current
    if (queue) {
      await queue.saveNow(regionKey, content)
      return
    }
    await persistRegionRef.current(regionKey, content)
    lastSavedContentRef.current[regionKey] = content
    delete pendingEditsRef.current[regionKey]
    onRegionChangeRef.current?.(regionKey, content)
  }, [documentId, regions])

  // Schedule a debounced save
  const scheduleSave = useCallback((regionKey: string, content: string) => {
    content = stripEditorHighlights(content)
    // Record synchronously, ahead of the debounce, so a shadow-DOM rebuild
    // triggered in the meantime (e.g. toggling readOnly) reads this instead
    // of the not-yet-updated `regions` prop.
    pendingEditsRef.current[regionKey] = content
    if (typeof window !== 'undefined') {
      storeRegionDraft(window.localStorage, documentId, regionKey, {
        content,
        baseContent:
          lastSavedContentRef.current[regionKey] ?? regions[regionKey] ?? '',
        updatedAt: Date.now(),
      })
    }
    saveQueueRef.current?.enqueue(regionKey, content)
  }, [documentId, regions])

  // Initialize Shadow DOM
  useEffect(() => {
    if (!containerRef.current) return

    // Create shadow root if it doesn't exist
    if (!shadowRootRef.current) {
      shadowRootRef.current = containerRef.current.attachShadow({ mode: 'open' })
      // Notify parent that shadow root is ready for block hover tracking
      onShadowRootReady?.(shadowRootRef.current)
    }

    const shadowRoot = shadowRootRef.current
    const fullHtml = getFullHtml()

    // Caret-preserving rebuild: capture the current selection BEFORE we
    // tear the shadow DOM down, restore it after the new tree + region
    // wiring is in place. The whole point is that an html change (e.g.
    // user pressed Enter, optimistic apply added a region placeholder)
    // shouldn't visibly disrupt where the user is typing.
    //
    // We snapshot (regionKey, charOffset) — char offset is computed by
    // walking text nodes inside the region until we hit the caret
    // container, then adding range.startOffset. This survives the
    // teardown because the new shell HTML reproduces the same regions
    // (most of them) with the same data-editable-region attributes; we
    // can find the same region after rebuild and walk forward to the
    // same offset.
    //
    // If the caller passes focusRegionKey in reloadDoc, that path runs
    // AFTER the rebuild's effect via requestAnimationFrame and overrides
    // whatever caret we restored — so Enter's "focus the new region"
    // behavior still wins.
    const savedCaret = captureShadowCaret(shadowRoot)

    // Extract styles from the HTML (both in head and body)
    const rawStyleMatch = fullHtml.match(/<style[^>]*>[\s\S]*?<\/style>/gi)
    // Tailwind v4 (and most modern CSS frameworks) puts colors, fonts, and
    // every other design-token CSS variable on `:root`. `:root` doesn't match
    // anything inside a shadow tree, so without this rewrite the variables
    // stay undefined and every `var(--color-*)` resolves to nothing —
    // `bg-blue-600` becomes invisible, fonts fall back to Arial, etc. The
    // download/export view doesn't need this because the CSS lives in a
    // real document where `:root` = <html>.
    //
    // We also map `html` selectors to `:host` because the parser strips the
    // <html> wrapper before injecting body content.
    //
    // `body` selectors get mapped to `.shadow-content` (the wrapper we put
    // body content into below). Without this, dark-themed docs lose their
    // background-color / text color rules and the editor's cream `bg-muted`
    // bleeds through, making light-on-dark text nearly invisible.
    const styleMatch = rawStyleMatch?.map((block) =>
      block
        .replace(/:root\b/g, ':host')
        .replace(/(^|[\s,{}])html\b/g, '$1:host')
        .replace(/(^|[\s,{}])body\b/g, '$1.shadow-content'),
    )
    
    // Extract link tags for external stylesheets
    const linkMatch = fullHtml.match(/<link[^>]*href=[^>]*>/gi)?.filter(link => 
      link.includes('stylesheet') || link.includes('.css')
    )
    
    // Extract head content for additional resources (fonts, etc.)
    const headMatch = fullHtml.match(/<head[^>]*>([\s\S]*?)<\/head>/i)
    const headContent = headMatch ? headMatch[1] : ''
    
    // Extract font-face declarations and @import rules from head
    const fontImports = headContent.match(/@import[^;]+;/gi) || []
    const fontFaceRules = headContent.match(/@font-face\s*\{[^}]+\}/gi) || []
    
    // Extract body content and its styles
    const bodyMatch = fullHtml.match(/<body([^>]*)>([\s\S]*?)<\/body>/i)
    const bodyAttributes = bodyMatch ? bodyMatch[1] : ''
    const bodyContent = bodyMatch ? bodyMatch[2] : fullHtml
    
    // Extract inline style from body tag if present
    const bodyStyleMatch = bodyAttributes.match(/style=["']([^"']*)["']/i)
    const bodyInlineStyle = bodyStyleMatch ? bodyStyleMatch[1] : ''
    
    // Extract class from body tag if present  
    const bodyClassMatch = bodyAttributes.match(/class=["']([^"']*)["']/i)
    const bodyClass = bodyClassMatch ? bodyClassMatch[1] : ''

    // Build shadow DOM content with inline editing styles
    let shadowContent = `
      <style>
        :host {
          display: block;
          width: 100%;
          overflow: hidden;
          /* Establish a containing block for position:fixed descendants.
             Shadow DOM is a style boundary, not a layout boundary, so a
             fixed nav in the imported doc would otherwise anchor to the
             browser viewport and overlay our toolbar. transform on an
             ancestor reroutes fixed positioning to that ancestor's box. */
          transform: translateZ(0);
        }
        
        .shadow-content {
          width: 100%;
          overflow-wrap: break-word;
          word-wrap: break-word;
          word-break: break-word;
          position: relative;
        }

        /* The wrapper is made contenteditable so a selection can span
           multiple region blocks (see the single-editing-host setup in
           the main effect). Don't draw a focus ring around the whole
           document when it takes focus. */
        .shadow-content[contenteditable="true"] {
          outline: none;
        }
        
        /* Reset box-sizing */
        .shadow-content * {
          box-sizing: border-box;
        }
        
        /* Mobile responsive - minimal interference, just prevent overflow */
        @media (max-width: 768px) {
          /* Only constrain direct children of shadow-content */
          .shadow-content > * {
            max-width: 100% !important;
          }
          
          /* Let flex items shrink */
          .shadow-content * {
            min-width: 0;
            flex-shrink: 1;
          }
          
          /* Images and media must fit */
          .shadow-content img,
          .shadow-content video,
          .shadow-content iframe,
          .shadow-content canvas,
          .shadow-content svg {
            max-width: 100% !important;
            height: auto !important;
          }
          
          /* Tables scroll horizontally */
          .shadow-content table {
            display: table;
            width: 100%;
            border-collapse: collapse;
            table-layout: auto;
          }
          /* Horizontal scroll wrapper for tables that overflow */
          @media (max-width: 768px) {
            .shadow-content table {
              display: block;
              overflow-x: auto;
              -webkit-overflow-scrolling: touch;
            }
          }
          .shadow-content th,
          .shadow-content td {
            padding: 8px 12px;
            vertical-align: top;
            min-width: 80px;
          }
          .shadow-content th {
            text-align: left;
            font-weight: 600;
          }
          
          /* Code blocks scroll */
          .shadow-content pre {
            overflow-x: auto;
            -webkit-overflow-scrolling: touch;
            max-width: 100%;
          }
        }
        
        /* All screens - basic responsive rules */
        .shadow-content img,
        .shadow-content video,
        .shadow-content iframe,
        .shadow-content svg {
          max-width: 100%;
          height: auto;
        }
        
        .shadow-content pre,
        .shadow-content code {
          white-space: pre-wrap;
          overflow-wrap: break-word;
        }
        
        /* Import fonts */
        ${fontImports.join('\n')}
        ${fontFaceRules.join('\n')}

        /* Image resize handles */
        ${IMAGE_RESIZE_CSS}
        
        /* Editable region base styles. Notion-flavored — no surrounding
           outline at rest, soft background tint on hover, slightly
           stronger tint when focused. The big saturated blue outline
           was visually overwhelming and made the editor feel like a
           form, not a doc. */
        /* Hover/focus/active tints are painted as a background-IMAGE layer
           (a flat two-stop gradient), never background-color. background-color
           would replace whatever the imported doc painted — a dark code block
           or colored callout would flash to the tint colour on hover, which
           reads as a white wash over dark syntax highlighting. A background
           image composites on top of the doc's own colour instead. */
        [data-editable-region] {
          outline: 2px solid transparent;
          outline-offset: 2px;
          transition: outline-color 0.15s ease;
          border-radius: 4px;
          min-height: 1em;
          cursor: text;
          caret-color: hsl(20 20% 9%);
        }

        /* Atomic HTML/SVG regions keep their internal DOM intact. They are
           selected and moved as blocks; source edits happen in the dedicated
           dialog rather than through contenteditable. */
        [data-editable-region][data-html-block="true"] {
          cursor: default;
          caret-color: transparent;
        }
        [data-editable-region][data-html-block="true"]:hover {
          background-image: linear-gradient(
            hsl(217 91% 60% / 0.035),
            hsl(217 91% 60% / 0.035)
          );
        }

        /* Comment highlight marks */
        mark.comment-highlight {
          background-color: #fef9c3;
          border-bottom: 2px solid #eab308;
          padding: 0 2px;
          margin: 0 -2px;
          cursor: pointer;
          /* Keep marks inline even in flex/grid containers */
          display: inline !important;
          transition: background-color 0.15s ease;
        }
        mark.comment-highlight:hover {
          background-color: #fde047;
          border-bottom-color: #ca8a04;
        }
        /* Active highlight — when the corresponding comment card is
           selected in the panel, paint the text more prominently so
           the association between comment and text is unmistakable. */
        mark.comment-highlight.active-highlight {
          background-color: #fde047;
          border-bottom: 2px solid #ca8a04;
          box-shadow: 0 0 0 1px #fde047;
        }

        /* Standalone (line) highlights — a passage a teammate marked as
           notable, distinct from comment highlights. The title attribute
           carries author attribution ("Highlighted by <name>"). */
        mark.line-highlight {
          background-color: #d9f2e6;
          border-bottom: 2px solid #34b27b;
          padding: 0 2px;
          margin: 0 -2px;
          cursor: pointer;
          display: inline !important;
          transition: background-color 0.15s ease;
        }
        mark.line-highlight:hover {
          background-color: #bfe9d4;
          border-bottom-color: #1f9e69;
        }

        /* When comment highlights are injected into a flex/grid container
           (e.g. a grid <li> with ::before counter), the mark and adjacent
           text become separate grid items — text ends up in the narrow
           number column. The JS wraps all child nodes in a .hdocs-comment-
           flow-fix span so they form a single grid item. */
        .hdocs-comment-flow-fix {
          display: block;
          min-width: 0;
        }

        /* Hover — barely-there warm tint instead of a blue outline. */
        [data-editable-region]:hover {
          background-image: linear-gradient(
            rgba(55, 53, 47, 0.04),
            rgba(55, 53, 47, 0.04)
          );
        }

        /* Focused / actively editing — blue ring matching the active
           state so clicking and typing feel continuous. */
        [data-editable-region]:focus {
          outline: 2px solid hsl(217 91% 60%);
          outline-offset: 2px;
          background-image: linear-gradient(
            hsl(217 91% 60% / 0.06),
            hsl(217 91% 60% / 0.06)
          );
          border-radius: 4px;
        }

        /* Active region — salient highlight so the user clearly sees
           which block is selected and where the action buttons apply. */
        [data-editable-region].active {
          outline: 2px solid hsl(217 91% 60%);
          outline-offset: 2px;
          background-image: linear-gradient(
            hsl(217 91% 60% / 0.06),
            hsl(217 91% 60% / 0.06)
          );
          border-radius: 4px;
        }

        /* A table is already delineated by its cell grid. Treating the whole
           table as an active text block adds a second, ambiguous boundary
           whenever a cell receives focus. Keep table editing visually quiet;
           text selection remains visible for intentional multi-cell actions. */
        table[data-editable-region]:focus,
        table[data-editable-region]:focus-within,
        table[data-editable-region].active {
          outline-color: transparent;
          background-image: none;
        }
        table[data-editable-region] th:focus,
        table[data-editable-region] td:focus {
          outline: none;
        }
        
        /* Saving indicator */
        [data-editable-region].saving {
          outline-color: hsl(45 93% 47%);
          outline-style: dashed;
        }

        /* Comment indicator — only the highlight mark is shown now;
           the corner dot was visually noisy and redundant. */
        [data-editable-region].has-comments {
          position: relative;
        }

        /* Read-only mode — text cursor so users can still select/copy */
        [data-editable-region][contenteditable="false"] {
          cursor: text;
        }
        [data-editable-region][contenteditable="false"]:hover {
          outline-color: transparent;
          background-image: none;
        }
        [data-editable-region][data-html-block="true"][contenteditable="false"] {
          cursor: default;
        }
        [data-editable-region][data-html-block="true"][contenteditable="false"]:hover {
          background-image: linear-gradient(
            hsl(217 91% 60% / 0.035),
            hsl(217 91% 60% / 0.035)
          );
        }
        
        /* No placeholder for empty regions: a "Click to edit..." hint
           leaked into read-only views and empty table cells, which was
           worse than showing nothing. Blank-doc block placeholders
           (blank-doc-styles.ts) cover the edit-time empty states. */

        /* Links inside editable regions — make them visually distinct
           so users know they're clickable (underline + blue tint). In
           read-only mode the browser's default link styling applies; in
           edit mode contenteditable strips the underline, making links
           indistinguishable from surrounding text. */
        [data-editable-region] a[href] {
          color: hsl(217 91% 50%);
          text-decoration: underline;
          text-decoration-color: hsl(217 91% 50% / 0.4);
          text-underline-offset: 2px;
          cursor: pointer;
        }
        [data-editable-region] a[href]:hover {
          text-decoration-color: hsl(217 91% 50%);
        }
        
        /* Code block — monospace on a tinted surface with padding + border,
           so it actually reads as code (GitHub / Notion style) rather than
           plain text. */
        pre[data-editable-region] {
          white-space: pre-wrap;
          word-wrap: break-word;
          display: block;
          min-height: 2.4em;
          font-family: "SF Mono", ui-monospace, SFMono-Regular, Menlo, Monaco,
            "Cascadia Code", Consolas, monospace;
          font-size: 13.5px;
          line-height: 1.55;
          background: hsl(30 12% 95%);
          color: hsl(20 22% 16%);
          padding: 14px 16px;
          border: 1px solid rgba(55, 53, 47, 0.12);
          border-radius: 8px;
          overflow-x: auto;
          tab-size: 2;
          -moz-tab-size: 2;
        }

        /* No hover/focus background override here. It used to re-assert the
           editor's light code surface, which repainted a doc's own dark code
           block near-white on hover. The generic tint is a background-image
           layer now, so the doc's surface — light or dark — survives. */

        /* The <code> inside a code block fills it and inherits the mono font. */
        pre[data-editable-region] code,
        pre code[data-editable-region] {
          display: block;
          min-height: 1.55em;
          font-family: inherit;
          font-size: inherit;
          background: none;
          padding: 0;
          white-space: pre-wrap;
          word-wrap: break-word;
        }

        /* Inline code (not inside a <pre>) — a subtle chip. */
        code[data-editable-region] {
          display: inline;
          white-space: pre-wrap;
          word-wrap: break-word;
        }
        .shadow-content :not(pre) > code:not([data-editable-region]),
        code[data-editable-region]:not(pre code) {
          font-family: "SF Mono", ui-monospace, Menlo, Monaco, monospace;
          font-size: 0.875em;
          background: rgba(55, 53, 47, 0.06);
          padding: 0.12em 0.34em;
          border-radius: 4px;
        }

        /* Ensure code blocks have a text cursor */
        pre[data-editable-region]:hover,
        code[data-editable-region]:hover {
          cursor: text;
        }
        
        /* Text selection styles - ensure text remains visible when selected */
        ::selection {
          background-color: rgba(59, 130, 246, 0.4);
          color: inherit;
        }
        ::-moz-selection {
          background-color: rgba(59, 130, 246, 0.4);
          color: inherit;
        }
        
        /* Ensure all text inside editable regions maintains color on selection */
        [data-editable-region] *::selection {
          background-color: rgba(59, 130, 246, 0.4);
          color: inherit;
        }
        [data-editable-region] *::-moz-selection {
          background-color: rgba(59, 130, 246, 0.4);
          color: inherit;
        }
      </style>
    `
    
    // Add external stylesheets (must come before other styles for proper cascade)
    if (linkMatch) {
      shadowContent = linkMatch.join('\n') + shadowContent
    }
    
    // Add extracted styles from the document
    if (styleMatch) {
      shadowContent += styleMatch.join('\n')
    }

    // Notion-style blank docs ship with no CSS of their own; inject our
    // default prose stylesheet so they don't render as browser-default
    // serif. Goes AFTER any imported styles so it can be overridden by
    // them — though in practice blank docs have no imported styles.
    if (isBlank) {
      shadowContent += `<style data-html-docs-blank-doc-styles>${BLANK_DOC_STYLESHEET}</style>`
    }

    // Neutralize JS-driven scroll-reveal / fade-in animations. In doc
    // mode the user is editing, not scrolling through a presentation, so
    // elements whose visibility depends on IntersectionObserver or scroll
    // events should just be visible. The observer often doesn't fire in
    // shadow DOM (transform on :host changes the containing block), so
    // without this override .reveal / .fade-in / .animate-* elements
    // stay at opacity:0.
    shadowContent += `<style data-html-docs-reveal-override>
      .reveal, .fade-in, .fade-up, .scroll-reveal,
      [data-animate], [data-scroll], [data-aos] {
        opacity: 1 !important;
        transform: none !important;
        transition: none !important;
        animation-duration: 0s !important;
      }
      .draw { stroke-dashoffset: 0 !important; }
    </style>`

    shadowContent += `<div class="shadow-content ${bodyClass}" style="${bodyInlineStyle}">${bodyContent}</div>`

    // Shadow DOM is a style boundary, not a security boundary. Running
    // imported scripts here gives them the HTML Docs origin and access to the
    // parent application. Block-edit mode is therefore deliberately script-
    // inert; interactive scripts run only in the opaque sandboxed iframe view.
    shadowContent = shadowContent.replace(
      /<script\b[^>]*>[\s\S]*?<\/script>/gi,
      '<!-- script disabled in block editor -->',
    )
    // Legacy docs imported while Kroki pre-render was active had their
    // mermaid CDN <script> stripped AND failed renders became
    // <pre class="mermaid-fallback"><code>escaped def</code></pre>.
    // Restore fallback blocks to real .mermaid elements first.
    const hasFallbackBlocks = /class\s*=\s*["'][^"']*\bmermaid-fallback\b/i.test(shadowContent)
    if (hasFallbackBlocks) {
      shadowContent = shadowContent.replace(
        /<pre\s+class="mermaid-fallback"[^>]*>\s*<code>([\s\S]*?)<\/code>\s*<\/pre>/gi,
        (_match: string, escaped: string) => {
          const definition = escaped
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"')
          return `<pre class="mermaid">${definition}</pre>`
        },
      )
    }
    // Mermaid is pre-rendered during import. Do not execute a third-party CDN
    // inside the application origin as a fallback for legacy rows.
    const hasMermaidBlocks = false
    // Mermaid rendering in shadow DOM uses a hidden iframe approach (see
    // the fire() callback below), so we DON'T inject the mermaid CDN into
    // the shadow DOM. Instead, strip any mermaid scripts from shadowContent
    // to prevent broken auto-init attempts.
    if (hasMermaidBlocks) {
      // Strip mermaid CDN script tags (if they ended up in body content)
      shadowContent = shadowContent.replace(
        /<script\b[^>]*\bsrc\s*=\s*["'][^"']*mermaid[^"']*["'][^>]*>[\s\S]*?<\/script>/gi,
        '<!-- mermaid CDN stripped (rendered via iframe) -->'
      )
      // Strip inline mermaid.initialize() scripts
      shadowContent = shadowContent.replace(
        /<script\b(?![^>]*\bsrc\s*=)[^>]*>[\s\S]*?mermaid\.initialize[\s\S]*?<\/script>/gi,
        '<!-- mermaid.initialize stripped (rendered via iframe) -->'
      )
    }
    const needsShim = false
    // Runtime Tailwind compilation previously loaded a third-party script in
    // a same-origin hidden iframe. Server-side precompilation is the only safe
    // path; legacy documents fall back to their existing CSS.
    needsTailwindBridgeRef.current = false
    if (needsShim) {
      ;(document as unknown as Record<string, unknown>).__currentShadowRoot__ = shadowRoot

      shadowContent =
        `<script data-html-docs-shim="true">(function(){
  // The prototype patch is global, but its callback queue belongs to the
  // CURRENT shadow-tree render. React StrictMode and edit/view toggles rebuild
  // this tree without reloading the page. Reusing the previous render's
  // already-fired queue leaves every new DOMContentLoaded initializer inert.
  var state=document.__shadowShimState__||(document.__shadowShimState__={pending:[],fired:false,executing:false});
  state.pending=[];
  state.fired=false;
  state.executing=false;
  // Resolve the shadow root AT CALL TIME, never capture it. The shim runs
  // once per document (prototype patches must not stack), but the viewer
  // mounts several times — StrictMode's throwaway mount, remounts, client
  // navigation. A captured root routes every getElementById/querySelector
  // to the FIRST (long-dead) shadow tree forever, so document scripts
  // mutate a detached DOM while the visible tree stays inert.
  var srf=function(){return document.__currentShadowRoot__;};
  if(!srf())return;
  if(document.__shadowShimApplied__)return;
  document.__shadowShimApplied__=true;
  var dp=Document.prototype,wp=Window.prototype;
  var _gbi=dp.getElementById,_qs=dp.querySelector,_qsa=dp.querySelectorAll,_dael=dp.addEventListener,_wael=wp.addEventListener;
  // Shadow-root-aware DOM queries
  dp.getElementById=function(id){try{var sr=srf();return (sr&&sr.querySelector('#'+CSS.escape(id)))||_gbi.call(this,id);}catch(e){return _gbi.call(this,id);}};
  dp.querySelector=function(s){try{var sr=srf();return (sr&&sr.querySelector(s))||_qs.call(this,s);}catch(e){return _qs.call(this,s);}};
  dp.querySelectorAll=function(s){try{var sr=srf();var r=sr&&sr.querySelectorAll(s);return (r&&r.length)?r:_qsa.call(this,s);}catch(e){return _qsa.call(this,s);}};
  // Collect DOMContentLoaded/load callbacks — fire them only after external
  // scripts have loaded (see __fireShadowDCL__ below).
  dp.addEventListener=function(type,fn,opts){
    var current=document.__shadowShimState__;
    if(type==='DOMContentLoaded'){if(typeof fn==='function')current.pending.push(fn);return;}
    // Events that leave a shadow tree are retargeted to its host. Imported
    // scripts commonly delegate clicks from document, then call
    // event.target.closest(...); attach those listeners to the active root
    // while that script is initializing so the real internal target survives.
    var sr=srf();
    if(current&&current.executing&&sr){sr.addEventListener(type,fn,opts);return;}
    _dael.call(this,type,fn,opts);
  };
  wp.addEventListener=function(type,fn,opts){if(type==='load'||type==='DOMContentLoaded'){if(typeof fn==='function')document.__shadowShimState__.pending.push(fn);return;}_wael.call(this,type,fn,opts);};
  // Called by host once every external CDN script has loaded.
  // Order matters: fire the deferred callbacks BEFORE restoring native
  // Document.prototype methods. Callbacks call getElementById/querySelector
  // on elements that live inside the shadow root — if we restore natives
  // first, those queries return null and the page crashes.
  // Leave the prototype patches in place permanently for this document.
  // They're harmless once init is done (queries fall through to native)
  // and they protect lazy callbacks (setTimeout, requestAnimationFrame).
  window.__fireShadowDCL__=function(){
    var current=document.__shadowShimState__;
    if(!current||current.fired)return;current.fired=true;
    var cbs=current.pending.slice();current.pending=[];
    cbs.forEach(function(fn){
      current.executing=true;
      try{fn();}catch(e){console.error('[html-docs shim]',e);}
      finally{current.executing=false;}
    });
  };
})()</script>` + shadowContent
    }

    shadowRoot.innerHTML = shadowContent

    // Scripts inserted via `innerHTML` are inert per the HTML spec — they
    // appear in the DOM but never execute. Re-create each <script> element
    // so the browser actually runs it. This is what powers things like
    // Tailwind's Play CDN, Alpine.js, Chart.js, and inline SPAs.
    //
    // Order matters: run the compatibility shim (data-html-docs-shim) FIRST
    // so its Document.prototype patches are in place before any user script
    // calls document.getElementById / querySelector / addEventListener.
    //
    // For external scripts we also track load/error events so we know when
    // it's safe to fire the deferred DOMContentLoaded callbacks.
    const extScriptLoads: Promise<void>[] = []

    const reactivate = (oldScript: Element): Promise<void> | null => {
      const newScript = document.createElement('script')
      for (const attr of Array.from(oldScript.attributes)) {
        newScript.setAttribute(attr.name, attr.value)
      }
      if (oldScript.textContent) {
        const type = oldScript.getAttribute('type')?.trim().toLowerCase()
        const isClassicInlineScript =
          !oldScript.hasAttribute('src') &&
          !oldScript.hasAttribute('data-html-docs-shim') &&
          (!type ||
            type === 'text/javascript' ||
            type === 'application/javascript')

        // A shadow-tree rebuild re-executes inline scripts in the same page.
        // Top-level `let` / `const` declarations live in the page's global
        // lexical environment even after the old shadow tree is removed, so
        // the second execution otherwise throws "Identifier has already been
        // declared" before it can wire any controls. Give each render its own
        // function scope. Explicit window globals and external libraries stay
        // available, while module/data scripts retain their native semantics.
        newScript.textContent = isClassicInlineScript
          ? `(function(){\nvar __hdocsState=document.__shadowShimState__;if(__hdocsState)__hdocsState.executing=true;\ntry{\n${oldScript.textContent}\n}finally{if(__hdocsState)__hdocsState.executing=false;}\n}).call(window);`
          : oldScript.textContent
      }

      // Build a settled-on-load promise for every external script: the
      // sequential executor below awaits it so later scripts can rely on
      // the library's globals, and (when the shim is active) the deferred
      // DOMContentLoaded machinery keys off the same promises.
      let loaded: Promise<void> | null = null
      if (newScript.src && !newScript.hasAttribute('data-html-docs-shim')) {
        loaded = new Promise<void>(resolve => {
          newScript.addEventListener('load', () => resolve())
          newScript.addEventListener('error', () => resolve()) // resolve even on error
          setTimeout(resolve, 10_000) // a hung fetch must not stall the chain
        })
        if (needsShim) extScriptLoads.push(loaded)
      }

      oldScript.parentNode?.replaceChild(newScript, oldScript)
      return loaded
    }

    // Strip the Tailwind CDN script before script reactivation. Inside the
    // shadow root the CDN is useless: its DOM scanner uses TreeWalker on
    // document.documentElement which can't cross the shadow boundary, so it
    // would just fetch the bundle, see nothing, and emit nothing. The
    // hidden-iframe bridge effect below picks up the slack.
    if (needsTailwindBridgeRef.current) {
      shadowRoot
        .querySelectorAll('script[src*="tailwindcss"]')
        .forEach((s) => s.remove())
    }

    // Shim IntersectionObserver BEFORE reactivating any scripts.
    // Document scripts use IO for scroll-reveal animations (bars, labels,
    // SVG draws), but the observer doesn't fire reliably inside a shadow
    // root with transform:translateZ(0) on :host. Override it to
    // immediately invoke callbacks with isIntersecting:true so the
    // document's own animation code runs and sets final attribute values.
    // Restore the real IO after scripts finish so other React components
    // are unaffected.
    const _RealIO = window.IntersectionObserver
    window.IntersectionObserver = function (cb: IntersectionObserverCallback, _opts?: IntersectionObserverInit) {
      const io: IntersectionObserver = {
        observe(el: Element) {
          requestAnimationFrame(() => {
            try {
              const rect = el.getBoundingClientRect()
              cb(
                [
                  {
                    target: el,
                    isIntersecting: true,
                    intersectionRatio: 1,
                    boundingClientRect: rect,
                    intersectionRect: rect,
                    rootBounds: null,
                    time: performance.now(),
                  } as IntersectionObserverEntry,
                ],
                io,
              )
            } catch (e) {
              console.error('[html-docs IO shim]', e)
            }
          })
        },
        unobserve() {},
        disconnect() {},
        takeRecords() {
          return []
        },
        root: null,
        rootMargin: '',
        thresholds: [],
      }
      return io
    } as unknown as typeof IntersectionObserver
    window.IntersectionObserver.prototype = _RealIO.prototype

    const shimEl = shadowRoot.querySelector('script[data-html-docs-shim]')
    if (shimEl) reactivate(shimEl)

    // Execute the document's scripts SEQUENTIALLY, mirroring parser
    // semantics: a non-async external <script src> blocks every script
    // after it until it has loaded and run. Scripts injected via
    // innerHTML + replaceChild all fetch asynchronously, so without this
    // ordering an inline `L.map(...)` / `new Chart(...)` runs before its
    // CDN library defines the global and throws "X is not defined" —
    // the classic "works in present mode, dead in doc view" bug.
    // (`defer` scripts are treated as blocking-in-order too, which matches
    // defer's execute-in-document-order contract; explicit `async` scripts
    // stay fire-and-forget.)
    const docScripts = Array.from(
      shadowRoot.querySelectorAll('script:not([data-html-docs-shim])'),
    )
    const scriptsDone = (async () => {
      for (const s of docScripts) {
        // A re-render mid-chain rebuilds the shadow tree; scripts from the
        // old tree are detached — running them against the new DOM would
        // double-execute the document's JS.
        if (!s.isConnected) return
        const isBlockingExternal = s.hasAttribute('src') && !s.hasAttribute('async')
        const loaded = reactivate(s)
        if (isBlockingExternal && loaded) await loaded
      }
    })()

    // Restore the real IntersectionObserver only after the script chain has
    // finished — with sequential execution, inline scripts that call
    // IntersectionObserver may run well after the first frame.
    scriptsDone.then(() => {
      requestAnimationFrame(() => {
        window.IntersectionObserver = _RealIO
      })
    })

    // Once the script chain (and with it every external CDN load) has
    // settled, fire the deferred DOMContentLoaded callbacks collected by
    // the shim. A 10 s safety timeout fires it anyway in case something
    // never settles.
    if (needsShim) {
      const fire = () => {
        ;(window as unknown as { __fireShadowDCL__?: () => void }).__fireShadowDCL__?.()
      }
      scriptsDone.then(() => Promise.all(extScriptLoads)).then(fire)
      setTimeout(fire, 10_000) // safety fallback
    }

    // Fallback: if the document's animation script was stripped at import
    // (allowInlineScripts was false) or failed to run, directly add the
    // common animation-trigger classes so CSS transitions/animations render
    // final states. Also fix SVG elements that start with opacity="0" as
    // a presentation attribute — CSS overrides won't reach those.
    requestAnimationFrame(() => {
      shadowRoot.querySelectorAll('.reveal').forEach((el) => el.classList.add('in'))
      shadowRoot.querySelectorAll('.draw').forEach((el) => el.classList.add('go'))
      shadowRoot.querySelectorAll('.pulse').forEach((el) => el.classList.add('go'))
      shadowRoot.querySelectorAll('.flow').forEach((el) => el.classList.add('go'))
      // SVG opacity="0" is a presentation attribute — override it directly.
      shadowRoot.querySelectorAll('[opacity="0"]').forEach((el) => el.removeAttribute('opacity'))
    })

    // Render mermaid diagrams via a hidden iframe. Mermaid's SVG renderer
    // uses document.body for text measurement which doesn't work inside a
    // shadow DOM. The iframe gives mermaid a clean document context; we
    // extract the rendered SVG and inject it into the shadow DOM elements.
    if (hasMermaidBlocks) {
      const mermaidEls = shadowRoot.querySelectorAll('.mermaid')
      if (mermaidEls.length > 0) {
        // Strip editable region wiring from mermaid blocks — existing
        // documents may have them stored as regions.
        mermaidEls.forEach((el) => {
          const htmlEl = el as HTMLElement
          htmlEl.removeAttribute('contenteditable')
          htmlEl.removeAttribute('data-editable-region')
          htmlEl.style.cursor = 'default'
        })

        const renderMermaidViaIframe = async () => {
          const iframe = document.createElement('iframe')
          iframe.style.cssText = 'position:fixed;left:-9999px;top:-9999px;width:1200px;height:800px;visibility:hidden;'
          document.body.appendChild(iframe)

          try {
            const iframeDoc = iframe.contentDocument!
            iframeDoc.open()
            iframeDoc.write(`<!DOCTYPE html><html><head>
              <script src="https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js"><\/script>
            </head><body>
              <script>
                mermaid.initialize({ startOnLoad: false, theme: 'default', securityLevel: 'loose' });
                window.__renderMermaid = async function(id, definition) {
                  try {
                    const { svg } = await mermaid.render(id, definition);
                    return svg;
                  } catch(e) {
                    console.warn('[mermaid-iframe]', e);
                    return null;
                  }
                };
              <\/script>
            </body></html>`)
            iframeDoc.close()

            // Wait for mermaid CDN to load in the iframe
            await new Promise<void>((resolve) => {
              const check = () => {
                if ((iframe.contentWindow as any)?.mermaid) {
                  resolve()
                } else {
                  setTimeout(check, 50)
                }
              }
              check()
              setTimeout(resolve, 8000) // safety timeout
            })

            const renderFn = (iframe.contentWindow as any)?.__renderMermaid
            if (renderFn) {
              let idx = 0
              for (const el of Array.from(mermaidEls)) {
                const definition = el.textContent?.trim()
                if (!definition) continue
                try {
                  const svg = await renderFn(`mermaid-shadow-${idx++}`, definition)
                  if (svg) {
                    ;(el as HTMLElement).innerHTML = svg
                    el.classList.add('mermaid-rendered')
                    el.classList.remove('mermaid')
                  }
                } catch (e) {
                  console.warn('[html-docs] mermaid iframe render failed for element:', e)
                }
              }
            }
          } finally {
            document.body.removeChild(iframe)
          }
        }

        renderMermaidViaIframe().catch((e) => {
          console.warn('[html-docs] mermaid iframe pipeline failed:', e)
        })
      }
    }

    // Initialize lastSavedContent with current regions. Never replace the
    // baseline for a recovered/in-flight draft.
    Object.entries(regions).forEach(([key, content]) => {
      if (!(key in pendingEditsRef.current)) {
        lastSavedContentRef.current[key] = content
      }
    })

    // Per-region wiring. Factored into a function so the additive
    // fast-path (below) can wire a freshly-inserted block with the
    // exact same listeners the full rebuild applies.
    let tableInteractions: TableInteractionController | null = null

    const wireRegion = (element: HTMLElement) => {
      const regionKey = element.getAttribute('data-editable-region')
      if (!regionKey) return
      const isHtmlBlock = element.getAttribute('data-html-block') === 'true'

      // Make contenteditable
      element.contentEditable = readOnly || isHtmlBlock ? 'false' : 'true'
      if (isHtmlBlock && !readOnly) {
        element.tabIndex = 0
        element.setAttribute(
          'aria-label',
          'Custom HTML block. Double-click to edit its source.',
        )
        element.addEventListener('dblclick', (event) => {
          event.preventDefault()
          event.stopPropagation()
          onHtmlBlockEditRef.current?.(regionKey)
        })
        // In edit mode the custom DOM is a visual preview, not an active
        // mini-application. Capture clicks before nested links/buttons can
        // navigate or mutate state; view mode remains fully interactive.
        element.addEventListener(
          'click',
          (event) => {
            event.preventDefault()
            event.stopPropagation()
            element.focus()
          },
          true,
        )
      }

      // Table regions: the <table> itself should NOT be contenteditable
      // (that would let the user type outside cells and mangle the table
      // structure). Instead, make each <th>/<td> cell individually editable
      // and capture input events on them to persist the full table innerHTML
      // as the region content.
      let wireTableCell: ((cell: HTMLElement) => void) | null = null
      if (element.tagName === 'TABLE') {
        element.contentEditable = 'false'
        element.setAttribute('aria-label', 'Editable table')
        if (!readOnly) {
          const wireCell = (cell: HTMLElement) => {
            if (wiredTableCellsRef.current.has(cell)) return
            wiredTableCellsRef.current.add(cell)
            cell.contentEditable = 'true'
            cell.setAttribute('role', 'cell')
            cell.addEventListener('focus', () => {
              onRegionFocusRef.current?.(regionKey)
            })
            cell.addEventListener('input', () => {
              const content = stripEditorHighlights(element.innerHTML)
              scheduleSave(regionKey, content)
            })
            cell.addEventListener('blur', () => {
              const content = stripEditorHighlights(element.innerHTML)
              if (lastSavedContentRef.current[regionKey] !== content) {
                saveRegion(regionKey, content)
              }
            })
            // Tab navigation between cells
            cell.addEventListener('keydown', (e: Event) => {
              const ke = e as KeyboardEvent
              if (ke.key === 'Tab') {
                ke.preventDefault()
                const cells = Array.from(element.querySelectorAll('th, td'))
                const idx = cells.indexOf(cell)
                const next = ke.shiftKey
                  ? cells[idx - 1]
                  : cells[idx + 1]
                if (next) {
                  ;(next as HTMLElement).focus()
                  return
                }
                // Notion/Sheets behavior: Tab from the final cell grows the
                // table and lands in the first cell of the new row.
                if (!ke.shiftKey && idx === cells.length - 1) {
                  const columnCount = Math.max(
                    1,
                    element.querySelector('tr')?.children.length ?? 1,
                  )
                  const tbody =
                    element.querySelector('tbody') ??
                    element.appendChild(document.createElement('tbody'))
                  const row = document.createElement('tr')
                  for (let column = 0; column < columnCount; column += 1) {
                    const newCell = document.createElement('td')
                    row.appendChild(newCell)
                    wireCell(newCell)
                  }
                  tbody.appendChild(row)
                  scheduleSave(regionKey, element.innerHTML)
                  ;(row.firstElementChild as HTMLElement | null)?.focus()
                }
              }
            })
          }
          wireTableCell = wireCell
          tableCellWirersRef.current.set(element, wireCell)
          element
            .querySelectorAll<HTMLElement>('th, td')
            .forEach((cell) => wireCell(cell))
        }
      }
      
      // Handle focus
      element.addEventListener('focus', () => {
        onRegionFocusRef.current?.(regionKey)
      })

      element.addEventListener('paste', (e: ClipboardEvent) => {
        if (isHtmlBlock) return
        const dt = e.clipboardData
        if (!dt) return
        const imageFile = Array.from(dt.items)
          .map((item) => (item.type.startsWith('image/') ? item.getAsFile() : null))
          .find((f): f is File => f !== null)
        if (imageFile && onPasteImageRef.current) {
          const handled = onPasteImageRef.current(regionKey, imageFile)
          if (handled) {
            e.preventDefault()
            return
          }
        }

        const rawHtml = dt.getData('text/html')
        const plainText = dt.getData('text/plain')
        const selection =
          (shadowRoot as unknown as {
            getSelection?: () => Selection | null
          }).getSelection?.() ?? window.getSelection()
        if (
          plainText &&
          isSafeClipboardUrl(plainText) &&
          selection &&
          !selection.isCollapsed
        ) {
          e.preventDefault()
          document.execCommand('createLink', false, plainText.trim())
          element.dispatchEvent(
            new InputEvent('input', {
              bubbles: true,
              inputType: 'insertFromPaste',
              data: plainText,
            }),
          )
          return
        }

        e.preventDefault()
        const safeHtml = rawHtml
          ? flattenClipboardHtmlForRegion(sanitizeClipboardHtml(rawHtml).html)
          : plainText
              .replace(/&/g, '&amp;')
              .replace(/</g, '&lt;')
              .replace(/>/g, '&gt;')
              .replace(/\r\n?|\n/g, '<br>')
        document.execCommand('insertHTML', false, safeHtml)
        element.dispatchEvent(
          new InputEvent('input', {
            bubbles: true,
            inputType: 'insertFromPaste',
            data: plainText,
          }),
        )
      })

      // Handle blur - save on blur
      element.addEventListener('blur', () => {
        if (isHtmlBlock) return
        // Turn any bare URLs (typed, pasted, or imported as plain text)
        // into real links before snapshotting the content. Blur is a
        // safe moment — the caret is leaving the region anyway.
        if (!readOnly) linkifyElement(element)
        const content = stripEditorHighlights(element.innerHTML)
        if (lastSavedContentRef.current[regionKey] !== content) {
          // saveRegion is async — record synchronously first so a
          // shadow-DOM rebuild that lands before the await resolves
          // (e.g. the blur that precedes a "Done" click) still reads
          // this content instead of the stale `regions` prop.
          pendingEditsRef.current[regionKey] = content
          saveRegion(regionKey, content)
        }
      })
      
      // IME / dead-key composition. While composing we keep the region
      // marked recently-edited (so remote sync won't touch it) but do
      // NOT schedule a save — persisting/patching mid-composition cancels
      // the composition and corrupts accented / CJK / autocomplete text.
      element.addEventListener('compositionstart', () => {
        if (isHtmlBlock) return
        isComposingRef.current = true
        recentlyEditedRef.current[regionKey] = Date.now()
      })
      element.addEventListener('compositionend', () => {
        if (isHtmlBlock) return
        isComposingRef.current = false
        recentlyEditedRef.current[regionKey] = Date.now()
        // Persist the finished composed text now that it's committed.
        const content = stripEditorHighlights(element.innerHTML)
        onInputActivityRef.current?.({
          regionKey,
          content,
          inputType: 'insertCompositionText',
        })
        scheduleSave(regionKey, content)
      })

      // Native checkbox state lives in the `checked` DOM property. It does
      // not update the checked attribute that innerHTML serializes, so an
      // imported checklist used to look correct until the next reload and
      // then revert. Delegate from the region so checkboxes introduced by a
      // paste or a remote patch are covered without individual listeners.
      if (!readOnly) {
        element.addEventListener('change', (evt: Event) => {
          const content = serializeCheckboxChange(element, evt.target)
          if (content === null) return
          recentlyEditedRef.current[regionKey] = Date.now()
          void saveRegion(regionKey, content)
        })
      }

      // Handle input - schedule debounced save
      element.addEventListener('input', (evt: Event) => {
        if (isHtmlBlock) return
        // Checkboxes emit input before change, while their checked attribute
        // still contains the old serialized value. The change listener above
        // mirrors the property and performs the one authoritative save.
        const inputTarget = evt.target as HTMLInputElement | null
        if (
          inputTarget?.tagName === 'INPUT' &&
          inputTarget.type === 'checkbox'
        ) {
          return
        }
        // Defer all save work to compositionend while an IME is active —
        // the intermediate insertCompositionText events carry partial
        // text and saving them mangles the composition.
        if ((evt as InputEvent).isComposing || isComposingRef.current) {
          recentlyEditedRef.current[regionKey] = Date.now()
          return
        }
        const content = stripEditorHighlights(element.innerHTML)
        // Mark this region as recently edited so the remote-sync effect
        // doesn't clobber it with stale/echoed content. The timestamp
        // is checked against a 2s window (longer than the save debounce).
        recentlyEditedRef.current[regionKey] = Date.now()
        // Signal document-viewer immediately (not debounced) so Cmd+Z routes
        // to native history while character edits remain. historyUndo and
        // historyRedo are included so the host can detect when the region
        // has returned to its structural baseline.
        const inputType = (evt as InputEvent).inputType
        onInputActivityRef.current?.({ regionKey, content, inputType })
        scheduleSave(regionKey, content)
      })
      
      // Handle keyboard shortcuts
      element.addEventListener('keydown', (e: KeyboardEvent) => {
        if (isHtmlBlock) {
          const isUndoRedo =
            (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z'
          if (isUndoRedo) return
          e.stopPropagation()
          if (e.key === 'Enter') {
            e.preventDefault()
            onHtmlBlockEditRef.current?.(regionKey)
          } else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === 'Tab') {
            e.preventDefault()
          } else if (e.key === 'Escape') {
            element.blur()
          }
          return
        }
        const mod = e.metaKey || e.ctrlKey

        // ── Inline formatting (Google Docs / Notion standard) ──────
        // Cmd/Ctrl + B for bold
        if (mod && !e.shiftKey && e.key === 'b') {
          e.preventDefault()
          document.execCommand('bold', false)
        }
        // Cmd/Ctrl + I for italic
        if (mod && !e.shiftKey && e.key === 'i') {
          e.preventDefault()
          document.execCommand('italic', false)
        }
        // Cmd/Ctrl + U for underline
        if (mod && !e.shiftKey && e.key === 'u') {
          e.preventDefault()
          document.execCommand('underline', false)
        }
        // Cmd/Ctrl + Shift + X for strikethrough
        if (mod && e.shiftKey && e.key === 'X') {
          e.preventDefault()
          document.execCommand('strikeThrough', false)
        }
        // Cmd/Ctrl + Shift + H for highlight (yellow background)
        if (mod && e.shiftKey && e.key === 'H') {
          e.preventDefault()
          document.execCommand('hiliteColor', false, '#fdeba7')
        }
        // Cmd/Ctrl + E for inline code (Notion) — wrap selection in <code>
        if (mod && !e.shiftKey && e.key === 'e') {
          e.preventDefault()
          const sel =
            (shadowRoot as unknown as { getSelection?: () => Selection | null }).getSelection?.() ||
            window.getSelection()
          const text = sel?.toString()
          if (text) {
            document.execCommand('insertHTML', false, `<code>${text}</code>`)
          }
        }
        // Cmd/Ctrl + \ to clear formatting
        if (mod && e.key === '\\') {
          e.preventDefault()
          document.execCommand('removeFormat', false)
        }
        // Cmd/Ctrl + K to turn the selection into a link
        if (mod && !e.shiftKey && e.key === 'k') {
          e.preventDefault()
          const sel =
            (shadowRoot as unknown as { getSelection?: () => Selection | null }).getSelection?.() ||
            window.getSelection()
          const selectedText = sel?.toString() ?? ''
          const url = window.prompt(
            'Link URL:',
            isUrl(selectedText) ? selectedText.trim() : 'https://',
          )
          if (url && url.trim()) {
            const href = url.trim()
            if (selectedText) {
              // Wrap the selected text in <a href=…>.
              document.execCommand('createLink', false, href)
            } else {
              // Nothing selected — drop in the URL as its own link.
              document.execCommand('insertHTML', false, anchorHtml(href))
            }
          }
        }
        // Cmd/Ctrl + Alt + M for comment
        if (mod && e.altKey && e.key === 'm') {
          e.preventDefault()
          const liveSelection =
            (shadowRoot as unknown as { getSelection?: () => Selection | null }).getSelection?.() ||
            window.getSelection()
          const liveText = liveSelection?.toString() || ''
          const selectedText = liveText || currentSelectionRef.current || ''
          if (selectedText && onContextMenuRef.current) {
            const rect = element.getBoundingClientRect()
            onContextMenuRef.current({
              x: rect.right,
              y: rect.top,
              regionKey,
              selectedText,
            })
          }
        }
        // Escape to blur
        if (e.key === 'Escape') {
          element.blur()
        }
      })

      // Prevent dragging
      element.addEventListener('dragstart', (e) => {
        e.preventDefault()
      })

      // Handle right-click context menu
      element.addEventListener('contextmenu', (e: MouseEvent) => {
        if (!onContextMenuRef.current) return

        e.preventDefault()

        // Prefer the selection captured by the listeners below — by contextmenu
        // time the live read can come back empty in Firefox/Safari.
        const liveSelection =
          (shadowRoot as unknown as { getSelection?: () => Selection | null }).getSelection?.() ||
          window.getSelection()
        const liveText = liveSelection?.toString() || ''
        const selectedText = isHtmlBlock
          ? ''
          : liveText || currentSelectionRef.current || ''
        const targetCell =
          e.target instanceof Element
            ? e.target.closest<HTMLTableCellElement>('th, td')
            : null
        const table =
          targetCell?.closest<HTMLTableElement>(
            'table[data-editable-region]',
          ) ?? null
        let tableContext: TableContext | undefined
        if (table && targetCell) {
          const selectedCells =
            tableInteractions?.getSelectedCells(table, targetCell) ?? []
          if (
            selectedCells.length <= 1 &&
            liveSelection &&
            liveSelection.rangeCount > 0
          ) {
            const range = liveSelection.getRangeAt(0)
            table.querySelectorAll<HTMLTableCellElement>('th, td').forEach(
              (cell) => {
                try {
                  if (
                    range.intersectsNode(cell) &&
                    !selectedCells.includes(cell)
                  ) {
                    selectedCells.push(cell)
                  }
                } catch {
                  // Ignore a stale range from a replaced shadow tree.
                }
              },
            )
          }
          tableContext =
            getTableContext(
              table,
              targetCell,
              selectedCells.length > 1 ? selectedCells : [targetCell],
            ) ?? undefined
        }

        onContextMenuRef.current({
          x: e.clientX,
          y: e.clientY,
          regionKey,
          selectedText,
          isHtmlBlock,
          tableContext,
          onTableCommand:
            table && tableContext
              ? (command, value) => {
                  const changed = applyTrackedTableCommand(
                    table,
                    tableContext,
                    command,
                    value,
                    (change) =>
                      onTableCommandChangeRef.current?.(regionKey, change),
                  )
                  if (!changed) return false
                  table
                    .querySelectorAll<HTMLElement>('th, td')
                    .forEach((cell) => wireTableCell?.(cell))
                  tableInteractions?.clearSelection()
                  void saveRegion(regionKey, table.innerHTML)
                  return true
                }
              : undefined,
        })
      })
    }

    // Set up editable regions
    const editableElements = shadowRoot.querySelectorAll('[data-editable-region]')
    editableElements.forEach((el) => wireRegion(el as HTMLElement))

    if (!readOnly) {
      tableInteractions = setupTableInteractions(shadowRoot, {
        onResizeCommit: (regionKey, change) => {
          onTableCommandChangeRef.current?.(regionKey, change)
          void saveRegion(regionKey, change.afterHtml)
        },
      })
    }

    // ── Single editing host: lets a selection span multiple blocks ─────
    // Each region is its own contenteditable element, and the browser
    // will not let a text selection cross from one contenteditable
    // element into another — so users can't select across blocks to add
    // a comment or send a range to Docsmith. Marking the regions' shared
    // wrapper contenteditable too makes every region resolve to the SAME
    // root editable element, so the selection runs freely across blocks.
    // A `beforeinput` guard keeps the surrounding shell HTML (and edits
    // that span two regions) effectively read-only: only edits that stay
    // inside a single region are allowed through.
    const contentHost = shadowRoot.querySelector(
      'article[data-blank-doc], .shadow-content',
    ) as HTMLElement | null

    // A legacy single-block delete could remove the last <li> while leaving
    // its <ul>/<ol> shell behind. Because the shared wrapper below is the
    // editing host, Chrome lets the caret land inside that empty shell even
    // though it has no region key and therefore cannot be edited or deleted.
    // Drop only truly empty wrappers at render time; the mutation engine also
    // removes them canonically so repaired documents stay clean after reload.
    contentHost?.querySelectorAll('ul, ol').forEach((list) => {
      if (list.children.length === 0 && !(list.textContent ?? '').trim()) {
        list.remove()
      }
    })

    if (contentHost && !readOnly) {
      contentHost.contentEditable = 'true'

      const regionElFor = (node: Node | null): HTMLElement | null => {
        let n: Node | null = node?.nodeType === 1 ? node : node?.parentNode ?? null
        while (n && n !== shadowRoot) {
          const el = n as Element
          if (el.getAttribute?.('data-editable-region')) return el as HTMLElement
          n = n.parentNode
        }
        return null
      }

      // Resolve the region for a range endpoint, tolerant of the empty-block
      // case. When the caret sits in an EMPTY block (e.g. a heading just
      // created by a block conversion), that block has no text node to hold
      // the caret, so the browser reports the container as the editing HOST
      // with an offset pointing AT the empty region element. Walking up from
      // the host finds no region, so a plain regionElFor() returns null and
      // the guard mistakes a normal keystroke for a cross-region edit. Fall
      // back to the child node at (or just before) the caret offset.
      const regionElForPoint = (container: Node | null, offset: number): HTMLElement | null => {
        const direct = regionElFor(container)
        if (direct) return direct
        if (container && container.nodeType === 1) {
          const kids = (container as Element).childNodes
          return regionElFor(kids[offset] ?? null) || regionElFor(kids[offset - 1] ?? null)
        }
        return null
      }

      const liveSelection = (): Selection | null =>
        (shadowRoot as unknown as { getSelection?: () => Selection | null }).getSelection?.() ||
        window.getSelection()

      // Drop any edit that touches shell HTML or spans two regions. The
      // selection itself is never modified, so multi-block selecting
      // still works — you just can't *type* across a block boundary.
      contentHost.addEventListener('beforeinput', (evt: Event) => {
        const e = evt as InputEvent

        // Always allow undo/redo — the browser's native undo stack knows
        // exactly what to restore. Blocking these is what breaks Ctrl+Z
        // for deleted content: the undo range often references the
        // wrapper element (not a specific region), so the region check
        // below would incorrectly prevent the operation.
        if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') return

        // Guard: block deleteContentBackward when the caret is at the
        // START of an editable region. Without this, the browser merges
        // the current block into the previous one and deletes content
        // from both — the "backspace wipes the whole component" bug on
        // imported docs. The keydown handler in use-block-keymap.ts
        // handles empty-block deletion; for non-empty blocks at offset 0
        // we simply block the event to prevent cross-block merging.
        if (e.inputType === 'deleteContentBackward') {
          const sel = liveSelection()
          if (sel && sel.isCollapsed && sel.rangeCount > 0) {
            const r = sel.getRangeAt(0)
            const region = regionElFor(r.startContainer)
            if (region) {
              // Check if caret is at the very start of the region
              const walker = document.createTreeWalker(region, NodeFilter.SHOW_TEXT, null)
              const firstText = walker.nextNode()
              const atStart =
                !firstText || // empty region
                (r.startContainer === firstText && r.startOffset === 0) ||
                (r.startContainer === region && r.startOffset === 0)
              if (atStart) {
                e.preventDefault()
                return
              }
            }
          }
        }

        // Helper: attempt to handle a cross-region edit via the
        // onMultiBlockDelete callback. Returns true if handled.
        const tryMultiBlockDelete = (): boolean => {
          const inputType = e.inputType
          const isDelete = inputType.startsWith('delete')
          const isInsert = inputType === 'insertText' || inputType === 'insertParagraph' || inputType.startsWith('insertFrom')
          if ((!isDelete && !isInsert) || !onMultiBlockDeleteRef.current) {
            return false
          }

          const sel = liveSelection()
          if (!sel || sel.isCollapsed) {
            return false
          }

          const allRegions = Array.from(
            contentHost!.querySelectorAll('[data-editable-region]')
          ) as HTMLElement[]

          // Resolve the selection boundaries. Safari reports the shadow
          // HOST (not the inner text nodes) for a selection that spans the
          // shadow boundary, which makes cross-region selection unreliable
          // (TODO: cross-region selection reliability). When the plain
          // anchor/focus don't resolve to regions, recover the real
          // boundary nodes via getComposedRanges() — the standards-track
          // shadow-aware API (Safari) — before giving up. Chrome/Firefox
          // resolve fine from the plain selection and skip this.
          let anchorNode: Node | null = sel.anchorNode
          let focusNode: Node | null = sel.focusNode
          let selRange: Range = sel.getRangeAt(0)
          if (!regionElFor(anchorNode) || !regionElFor(focusNode)) {
            const composed = (
              sel as unknown as {
                getComposedRanges?: (opts: { shadowRoots: ShadowRoot[] }) => Array<{
                  startContainer: Node
                  startOffset: number
                  endContainer: Node
                  endOffset: number
                }>
              }
            ).getComposedRanges?.({ shadowRoots: [shadowRoot] })
            const cr = composed?.[0]
            if (cr && cr.startContainer && cr.endContainer) {
              anchorNode = cr.startContainer
              focusNode = cr.endContainer
              try {
                const r = document.createRange()
                r.setStart(cr.startContainer, cr.startOffset)
                r.setEnd(cr.endContainer, cr.endOffset)
                selRange = r
              } catch {
                /* keep the original range if the recovered one is invalid */
              }
            }
          }

          const anchorRegion = regionElFor(anchorNode)
          const focusRegion = regionElFor(focusNode)
          if (!anchorRegion || !focusRegion) {
            return false
          }

          const anchorIdx = allRegions.indexOf(anchorRegion)
          const focusIdx = allRegions.indexOf(focusRegion)
          if (anchorIdx === -1 || focusIdx === -1) return false
          const startIdx = Math.min(anchorIdx, focusIdx)
          const endIdx = Math.max(anchorIdx, focusIdx)

          const startRegion = allRegions[startIdx]
          const endRegion = allRegions[endIdx]

          // Collect fully-interior regions for deletion
          const deleteRegionKeys: string[] = []
          for (let i = startIdx + 1; i < endIdx; i++) {
            const key = allRegions[i].getAttribute('data-editable-region')
            if (key) deleteRegionKeys.push(key)
          }

          const truncateRegions: Array<{ regionKey: string; newContent: string }> = []

          if (startRegion === endRegion) {
            // Selection within one region but beforeinput thought it
            // crossed (target ranges resolved to the wrapper). Delete
            // the selected content within this one region.
            const beforeRange = document.createRange()
            beforeRange.setStart(startRegion, 0)
            try { beforeRange.setEnd(selRange.startContainer, selRange.startOffset) } catch { beforeRange.setEnd(startRegion, 0) }
            const afterRange = document.createRange()
            try { afterRange.setStart(selRange.endContainer, selRange.endOffset) } catch { afterRange.setStart(startRegion, 0) }
            try { afterRange.setEnd(startRegion, startRegion.childNodes.length) } catch { /* noop */ }

            const beforeFrag = beforeRange.cloneContents()
            const afterFrag = afterRange.cloneContents()
            const wrap = document.createElement('div')
            wrap.appendChild(beforeFrag)
            wrap.appendChild(afterFrag)

            const key = startRegion.getAttribute('data-editable-region')
            if (key) {
              truncateRegions.push({
                regionKey: key,
                newContent: stripEditorHighlights(wrap.innerHTML),
              })
            }
          } else {
            // Start region: keep everything before selection
            const beforeRange = document.createRange()
            beforeRange.setStart(startRegion, 0)
            try { beforeRange.setEnd(selRange.startContainer, selRange.startOffset) } catch { beforeRange.setEnd(startRegion, 0) }
            const beforeFrag = beforeRange.cloneContents()
            const beforeWrap = document.createElement('div')
            beforeWrap.appendChild(beforeFrag)
            const startKey = startRegion.getAttribute('data-editable-region')

            // End region: keep everything after selection
            const afterRange = document.createRange()
            try { afterRange.setStart(selRange.endContainer, selRange.endOffset) } catch { afterRange.setStart(endRegion, 0) }
            try { afterRange.setEnd(endRegion, endRegion.childNodes.length) } catch { /* noop */ }
            const afterFrag = afterRange.cloneContents()
            const afterWrap = document.createElement('div')
            afterWrap.appendChild(afterFrag)
            const endKey = endRegion.getAttribute('data-editable-region')

            // Merge: keep the start region with before + after content combined
            if (startKey) {
              truncateRegions.push({
                regionKey: startKey,
                newContent: stripEditorHighlights(
                  beforeWrap.innerHTML + afterWrap.innerHTML,
                ),
              })
            }
            // Delete the end region entirely (its surviving content merged into start)
            if (endKey && endKey !== startKey) {
              deleteRegionKeys.push(endKey)
            }
          }

          e.preventDefault()
          onMultiBlockDeleteRef.current!({
            deleteRegionKeys,
            truncateRegions,
            focusRegionKey: startRegion.getAttribute('data-editable-region') || undefined,
          })
          return true
        }

        const ranges =
          typeof e.getTargetRanges === 'function' ? e.getTargetRanges() : []
        if (ranges.length > 0) {
          let region: HTMLElement | null = null
          let targetRangesOk = true
          for (const r of ranges) {
            const a = regionElForPoint(r.startContainer, r.startOffset)
            const b = regionElForPoint(r.endContainer, r.endOffset)
            if (!a || a !== b || (region && region !== a)) {
              targetRangesOk = false
              break
            }
            region = a
          }
          if (targetRangesOk) {
            return // edit stays within one region — allow
          }

          // Target-ranges resolution failed (containers may reference
          // the editing host rather than the region). For delete-type
          // operations this commonly happens when the full block text is
          // selected: the browser reports the range relative to the
          // wrapper, not the individual region element. Fall through to
          // the live-selection check which resolves correctly.
          const sel = liveSelection()
          const r0 = sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null
          const sa = r0 ? regionElForPoint(r0.startContainer, r0.startOffset) : null
          const sb = r0 ? regionElForPoint(r0.endContainer, r0.endOffset) : null
          if (sa && sa === sb) {
            return // live selection is within one region — allow
          }

          // Cross-region edit detected — try multi-block delete
          if (tryMultiBlockDelete()) return
          e.preventDefault()
          return
        }
        // No target ranges (some browsers omit them for a collapsed-caret
        // insertText) — fall back to the live selection endpoints.
        const sel = liveSelection()
        const r0 = sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null
        const a = r0 ? regionElForPoint(r0.startContainer, r0.startOffset) : regionElFor(sel?.anchorNode ?? null)
        const b = r0 ? regionElForPoint(r0.endContainer, r0.endOffset) : regionElFor(sel?.focusNode ?? null)
        if (!a || a !== b) {
          // Cross-region edit detected — try multi-block delete
          if (tryMultiBlockDelete()) return
          e.preventDefault()
        }
      })

      // Save safety net: depending on the browser, the `input` event for
      // an accepted edit may fire on the region element (caught by the
      // per-region listener above) or only on this wrapper. Route the
      // wrapper's events to the right region as well — scheduleSave /
      // saveRegion dedupe, so a duplicate call is harmless.
      contentHost.addEventListener('input', (evt: Event) => {
        const ie = evt as InputEvent

        // After undo/redo, the cursor may not be inside the affected
        // region (the browser may place it at the boundary of the
        // restored content). Scan all regions and save any that changed.
        if (ie.inputType === 'historyUndo' || ie.inputType === 'historyRedo') {
          shadowRoot.querySelectorAll('[data-editable-region]').forEach((el) => {
            const key = el.getAttribute('data-editable-region')
            if (!key) return
            const content = stripEditorHighlights(
              (el as HTMLElement).innerHTML,
            )
            const previous =
              pendingEditsRef.current[key] ??
              lastSavedContentRef.current[key] ??
              regions[key] ??
              ''
            if (content === previous) return
            onInputActivityRef.current?.({
              regionKey: key,
              content,
              inputType: ie.inputType,
            })
            scheduleSave(key, content)
          })
          return
        }

        const sel = liveSelection()
        const r0 = sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null
        const region = r0
          ? regionElForPoint(r0.startContainer, r0.startOffset)
          : regionElFor(sel?.anchorNode ?? null)
        const regionKey = region?.getAttribute('data-editable-region')
        if (region && regionKey) {
          const content = stripEditorHighlights(region.innerHTML)
          onInputActivityRef.current?.({
            regionKey,
            content,
            inputType: ie.inputType,
          })
          scheduleSave(regionKey, content)
        }
      })
    }

    const handleBlankCanvasClick = (e: MouseEvent) => {
      if (!isBlank || readOnly || e.button !== 0 || e.defaultPrevented) return

      const target = e.target as Element | null
      if (!target) return
      if (target.closest('[data-editable-region]')) return

      const canvas = shadowRoot.querySelector('article[data-blank-doc], .shadow-content')
      if (!canvas?.contains(target)) return

      const editables = Array.from(
        shadowRoot.querySelectorAll('[data-editable-region]'),
      ) as HTMLElement[]
      if (editables.length === 0) return

      // Only adopt clicks that land in genuinely EMPTY canvas — the large
      // padding above the first block or below the last (e.g. the doc's
      // 200px bottom padding). For a click anywhere within the content
      // band — including the small gaps/line-padding between existing
      // blocks — the browser's native caret placement is already correct,
      // and overriding it here forced the caret to a block edge. That
      // override was the "click a block, caret flashes there then snaps
      // back" jump on blank docs. Let native handle in-content clicks.
      const clickY = e.clientY
      const first = editables[0]
      const last = editables[editables.length - 1]
      const firstTop = first.getBoundingClientRect().top
      const lastBottom = last.getBoundingClientRect().bottom
      if (clickY >= firstTop && clickY <= lastBottom) return

      // Above the first block → caret at its start; below the last → end.
      const atStart = clickY < firstTop
      const candidate = atStart ? first : last
      e.preventDefault()
      focusEditableAtEnd(shadowRoot, candidate, atStart)
      const regionKey = candidate.getAttribute('data-editable-region')
      if (regionKey) onRegionFocusRef.current?.(regionKey)
    }

    shadowRoot.addEventListener('click', handleBlankCanvasClick as EventListener)

    // Follow links on click. In read-only mode any click opens the
    // link; in edit mode a plain click shows a tooltip with the URL
    // (and Cmd/Ctrl-click opens it directly). Always a new tab so
    // the doc isn't navigated away from.
    let linkTooltip: HTMLElement | null = null
    const removeLinkTooltip = () => {
      if (linkTooltip && linkTooltip.parentNode) {
        linkTooltip.parentNode.removeChild(linkTooltip)
      }
      linkTooltip = null
    }
    const handleLinkClick = (e: Event) => {
      const target = e.target as Element | null
      const anchor = target?.closest?.('a[href]') as HTMLAnchorElement | null

      // Clicking outside a link — dismiss any open tooltip
      if (!anchor) {
        removeLinkTooltip()
        return
      }

      const href = anchor.getAttribute('href') || ''
      if (!/^(https?:|mailto:)/i.test(href)) return
      const mouse = e as MouseEvent
      if (readOnly || mouse.metaKey || mouse.ctrlKey) {
        e.preventDefault()
        removeLinkTooltip()
        window.open(href, '_blank', 'noopener,noreferrer')
        return
      }

      // Edit mode: show a small tooltip below the link with the URL
      // and an "Open" button so users know the link is interactive.
      e.preventDefault()
      removeLinkTooltip()
      const rect = anchor.getBoundingClientRect()
      const hostRect = containerRef.current?.getBoundingClientRect()
      if (!hostRect) return

      const tip = document.createElement('div')
      tip.className = 'hdocs-link-tooltip'
      tip.style.cssText = `
        position:fixed;
        left:${Math.max(4, rect.left)}px;
        top:${rect.bottom + 4}px;
        z-index:9999;
        display:flex;align-items:center;gap:8px;
        background:#1e1e1e;color:#e0e0e0;
        font-size:12px;line-height:1;
        padding:6px 10px;border-radius:6px;
        box-shadow:0 2px 8px rgba(0,0,0,.25);
        max-width:360px;
        font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;
      `
      const urlSpan = document.createElement('span')
      urlSpan.textContent = href.length > 50 ? href.slice(0, 50) + '…' : href
      urlSpan.style.cssText = 'opacity:.8;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;'
      const openBtn = document.createElement('a')
      openBtn.textContent = 'Open ↗'
      openBtn.href = href
      openBtn.target = '_blank'
      openBtn.rel = 'noopener noreferrer'
      openBtn.style.cssText = 'color:#60a5fa;text-decoration:none;white-space:nowrap;font-weight:500;cursor:pointer;'
      openBtn.addEventListener('click', (ev) => {
        ev.stopPropagation()
        removeLinkTooltip()
      })
      tip.appendChild(urlSpan)
      tip.appendChild(openBtn)

      // Attach to the light DOM (outside the shadow root) so it
      // isn't clipped by the shadow host's overflow:hidden.
      document.body.appendChild(tip)
      linkTooltip = tip

      // Auto-dismiss after 5s or on the next click anywhere
      const autoDismiss = setTimeout(removeLinkTooltip, 5000)
      const dismissOnClick = (ev: MouseEvent) => {
        if (tip.contains(ev.target as Node)) return
        clearTimeout(autoDismiss)
        removeLinkTooltip()
        document.removeEventListener('click', dismissOnClick, true)
      }
      // Defer the listener so this same click doesn't immediately dismiss
      requestAnimationFrame(() => {
        document.addEventListener('click', dismissOnClick, true)
      })
    }
    shadowRoot.addEventListener('click', handleLinkClick)

    // Initialize interactive patterns (countdown, tabs, accordions, etc.)
    // Clean up previous patterns first
    interactivePatternsRef.current.forEach(p => p.cleanup())
    interactivePatternsRef.current = initializeInteractivePatterns(shadowRoot)

    // Set up image resize handles (editor mode only)
    if (imageResizeCleanupRef.current) {
      imageResizeCleanupRef.current()
      imageResizeCleanupRef.current = null
    }
    if (!readOnly) {
      imageResizeCleanupRef.current = setupImageResize(
        shadowRoot,
        scheduleSave,
        () => onBeforeImageStructuralChangeRef.current?.(),
      )
    }

    // Restore the caret to wherever it was before the rebuild. If the
    // user's region survived the new shell (most cases — e.g. an
    // optimistic apply that just added a new region elsewhere), the
    // caret lands back at the same character position. If the region
    // was removed or merged away, restore is a no-op and the caller's
    // focusRegionKey path (in reloadDoc) covers it.
    //
    // SKIP when the parent is about to place the caret itself (a
    // structural split / insert sets a pending focus target). Otherwise
    // BOTH systems run: this offset-based restore lands the caret at the
    // (now shorter) head block, the parent then moves it to the new
    // block — and the user sees the caret flash in the wrong place for a
    // frame. Letting the parent be the sole authority removes that jump.
    if (savedCaret && !willFocusExternallyRef.current?.()) {
      try {
        restoreShadowCaret(shadowRoot, savedCaret)
      } catch (e) {
        console.warn('[shadow-dom-viewer] caret restore failed:', e)
      }
    }

    // Intercept Cmd/Ctrl+Z and Cmd/Ctrl+Shift+Z for structural undo/redo.
    // Character-level undo is handled by the browser's native historyUndo
    // (allowed through the beforeinput guard above). Structural operations
    // (split, delete, type convert) go through server actions that replace
    // the DOM wholesale, breaking the browser's undo stack. This handler
    // lets document-viewer provide a custom undo stack for those ops.
    const handleUndoRedo = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key !== 'z') return
      console.debug('[undo/redo] key=%s shift=%s hasUndo=%s hasRedo=%s', e.key, e.shiftKey, !!onStructuralUndoRef.current, !!onStructuralRedoRef.current)
      const reconcileNativeHistory = (
        inputType: 'historyUndo' | 'historyRedo',
      ) => {
        shadowRoot
          .querySelectorAll<HTMLElement>('[data-editable-region]')
          .forEach((element) => {
            const regionKey = element.getAttribute('data-editable-region')
            if (!regionKey) return
            onInputActivityRef.current?.({
              regionKey,
              content: stripEditorHighlights(element.innerHTML),
              inputType,
            })
          })
      }
      // Reconcile BEFORE routing. On the second Cmd+Z, the live DOM already
      // contains the result of the first native undo even if Chromium omitted
      // its input event, so structural undo can take over synchronously.
      reconcileNativeHistory(e.shiftKey ? 'historyRedo' : 'historyUndo')
      if (e.shiftKey) {
        if (onStructuralRedoRef.current?.()) {
          console.debug('[undo/redo] structural redo handled')
          e.preventDefault()
          e.stopPropagation()
        } else {
          setTimeout(() => reconcileNativeHistory('historyRedo'), 0)
        }
      } else {
        if (onStructuralUndoRef.current?.()) {
          console.debug('[undo/redo] structural undo handled')
          e.preventDefault()
          e.stopPropagation()
        } else {
          setTimeout(() => reconcileNativeHistory('historyUndo'), 0)
        }
      }
    }
    shadowRoot.addEventListener('keydown', handleUndoRedo as EventListener)

    return () => {
      tableInteractions?.cleanup()
      removeLinkTooltip()
      shadowRoot.removeEventListener('click', handleBlankCanvasClick as EventListener)
      shadowRoot.removeEventListener('click', handleLinkClick)
      shadowRoot.removeEventListener('keydown', handleUndoRedo as EventListener)
    }

  // Rebuild on shell changes or an explicit authoritative refresh, but not
  // on ordinary region updates (those are patched surgically below).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [html, documentId, readOnly, isBlank, refreshKey])

  // ───────────────────────────────────────────────────────────────────────
  // Tailwind CDN runtime fallback (hidden iframe bridge).
  //
  // When the rendered HTML still contains <script src="cdn.tailwindcss.com">
  // — meaning the server-side precompile didn't replace it — we have to load
  // the CDN somewhere it can actually do its job. It can't work inside our
  // shadow root: the CDN scans the DOM with TreeWalker rooted at
  // document.documentElement, which doesn't traverse shadow boundaries, so
  // it would just see the editor chrome and emit nothing useful.
  //
  // Solution: spin up a hidden, sandboxed iframe; copy the shadow root's
  // current HTML into the iframe body; load Tailwind CDN inside the iframe;
  // watch the iframe head for the generated <style id="tailwindcss">; mirror
  // its contents into a <style> at the top of the shadow root. The iframe
  // is fully isolated, so the host page is never polluted by the CDN's
  // preflight or generated utilities.
  //
  // We re-sync the iframe body whenever the shadow DOM changes so dynamically-
  // added classes (e.g. cards built by the doc's own JS at render time) get
  // picked up too.
  useEffect(() => {
    if (!needsTailwindBridgeRef.current) return
    if (!shadowRootRef.current) return
    const shadowRoot = shadowRootRef.current

    // Tear down any previous bridge for this component instance first.
    tailwindBridgeCleanupRef.current?.()
    tailwindBridgeCleanupRef.current = null

    let cancelled = false

    // Hidden iframe: zero-size, off-screen, no border. We don't sandbox()
    // because the CDN needs network access to fetch its bundle and we
    // need same-origin access to read its <style> output.
    const iframe = document.createElement('iframe')
    iframe.setAttribute('aria-hidden', 'true')
    iframe.setAttribute('tabindex', '-1')
    iframe.style.cssText =
      'position:fixed;left:-99999px;top:0;width:1024px;height:1024px;border:0;visibility:hidden;pointer-events:none;'
    iframe.src = 'about:blank'

    // Strip <script> tags from copied shadow content so doc-level JS
    // doesn't re-run inside the iframe (we only need the CDN to see class
    // names). Cheap regex is enough — we control what goes in.
    const stripScripts = (htmlIn: string) =>
      htmlIn.replace(/<script\b[\s\S]*?<\/script>/gi, '')

    // Pull the iframe-side bootstrap into a function so it can be re-invoked
    // if onload races with our sync attempts.
    const setUpInIframe = () => {
      if (cancelled) return
      const idoc = iframe.contentDocument
      if (!idoc) return

      // Set the body via innerHTML (scripts inserted this way are inert,
      // which is what we want for the copied shadow content), then load
      // the Tailwind CDN script via createElement+appendChild — that path
      // DOES execute the script, regardless of how we got here.
      idoc.body.innerHTML = stripScripts(shadowRoot.innerHTML)
      // Tailwind CDN script — append AFTER syncStyles is defined below
      // (we attach a load listener that calls syncStyles directly to
      // avoid the headObserver-attached-too-late race).
      const tw = idoc.createElement('script')
      tw.src = 'https://cdn.tailwindcss.com'
      tw.async = true

      // Watch the iframe's <head> for the CDN's injected <style>. Match
      // defensively across plugin variants — id="tailwindcss" is the v3
      // Play CDN default, content sniffing covers everything else.
      const looksLikeTailwind = (n: Element): boolean => {
        if (n.tagName !== 'STYLE') return false
        const t = (n as HTMLStyleElement).textContent || ''
        if (!t) return false
        if ((n as HTMLStyleElement).id === 'tailwindcss') return true
        if (n.hasAttribute('data-tailwind')) return true
        if (t.indexOf('--tw-') !== -1) return true
        if (t.indexOf('*,::before,::after') !== -1) return true
        return false
      }

      const MIRROR_ID = '__html_docs_tw_mirror__'
      const syncStyles = () => {
        if (cancelled) return
        const idoc2 = iframe.contentDocument
        if (!idoc2) return
        const candidates = idoc2.head.querySelectorAll('style')
        const parts: string[] = []
        candidates.forEach((s) => {
          if (looksLikeTailwind(s)) parts.push(s.textContent || '')
        })
        if (!parts.length) return
        const css = parts.join('\n')
        let dst = shadowRoot.querySelector(`style#${MIRROR_ID}`) as HTMLStyleElement | null
        if (!dst) {
          dst = document.createElement('style')
          dst.id = MIRROR_ID
          // Prepend so document author CSS still wins on specificity ties.
          shadowRoot.insertBefore(dst, shadowRoot.firstChild)
        }
        if (dst.textContent !== css) dst.textContent = css
      }

      // Append the Tailwind script NOW that syncStyles is defined, and
      // wire its load event to fire syncStyles directly. Tailwind Play
      // CDN runs its init scan synchronously when the script executes
      // — by the time `load` fires, the <style id="tailwindcss"> is
      // already in iframe head. This eliminates the race where the
      // headObserver gets attached after Tailwind's first emit, AND
      // the race where polling misses the moment of emission.
      tw.addEventListener('load', () => {
        if (cancelled) return
        syncStyles()
        setTimeout(syncStyles, 50)
        setTimeout(syncStyles, 200)
      })
      idoc.head.appendChild(tw)

      // The CDN doesn't fire a single "ready" event — it injects on init
      // and again on every DOM mutation. Poll a few times early so we
      // don't miss the initial emit, then rely on the observer.
      // Extended tail (5s, 8s) catches slow CDN cold-fetches; the
      // observer covers everything past that.
      const ticks = [50, 150, 400, 900, 1800, 3500, 5000, 8000]
      const timers = ticks.map((t) => setTimeout(syncStyles, t))

      let headObserver: MutationObserver | null = null
      try {
        headObserver = new MutationObserver(syncStyles)
        headObserver.observe(idoc.head, {
          childList: true,
          subtree: true,
          characterData: true,
        })
      } catch {
        // Observer setup can fail if the iframe doc was wiped. The polled
        // syncs above are the safety net.
      }

      // When the shadow DOM changes (e.g. user types, doc JS rebuilds a
      // section), copy the new content into the iframe so the CDN sees
      // any new class names.
      let resyncScheduled = false
      const scheduleResync = () => {
        if (resyncScheduled) return
        resyncScheduled = true
        requestAnimationFrame(() => {
          resyncScheduled = false
          if (cancelled) return
          const idoc3 = iframe.contentDocument
          if (!idoc3 || !idoc3.body) return
          const next = stripScripts(shadowRoot.innerHTML)
          if (idoc3.body.innerHTML !== next) {
            idoc3.body.innerHTML = next
          }
        })
      }
      const shadowObserver = new MutationObserver(scheduleResync)
      shadowObserver.observe(shadowRoot, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['class'],
      })

      tailwindBridgeCleanupRef.current = () => {
        timers.forEach(clearTimeout)
        headObserver?.disconnect()
        shadowObserver.disconnect()
        iframe.remove()
      }
    }

    // Preload the CDN URL into the host's HTTP cache BEFORE the iframe
    // tries to fetch it. Without this, the user sees an unstyled doc
    // for ~500ms-2s while the iframe (cold network fetch + execute +
    // scan + mirror) catches up. Preload is idempotent — repeated mount
    // just hits the cache. Tag with a known id so we don't double-add.
    const PRELOAD_ID = '__html_docs_tw_cdn_preload__'
    if (!document.head.querySelector(`#${PRELOAD_ID}`)) {
      const preload = document.createElement('link')
      preload.id = PRELOAD_ID
      preload.rel = 'preload'
      preload.as = 'script'
      preload.href = 'https://cdn.tailwindcss.com'
      // crossorigin matters because the actual <script src> in the iframe
      // is fetched as a regular script. Preload + actual fetch must agree
      // on credentials mode or browsers won't reuse the cache.
      preload.crossOrigin = 'anonymous'
      document.head.appendChild(preload)
    }

    // Bootstrap ONLY after the iframe's load event fires. Earlier
    // versions of this also tried sync + setTimeout(0) + setTimeout(50)
    // as belt-and-suspenders, but in practice the synchronous attempts
    // landed on the iframe's *initial empty* about:blank document —
    // we'd populate body and append the Tailwind script there, then
    // the browser would navigate to about:blank and replace the
    // contentDocument, silently losing our setup. The `started=true`
    // gate then prevented the real load handler from re-running setup.
    // Result: page rendered as raw unstyled HTML until the user
    // clicked a region, which finally triggered a resync against the
    // (now-loaded) real contentDocument and made Tailwind generate.
    //
    // Waiting for `load` guarantees we manipulate the navigated
    // about:blank document, which is the one Tailwind will scan and
    // emit styles into. about:blank load is essentially instant so the
    // user-perceived delay is <10ms.
    //
    // Safety timeout: if `load` somehow never fires (rare — degraded
    // network, sandboxed contexts, browsers we haven't tested), fall
    // back to a sync bootstrap after 500ms. Same race risk as before
    // but only as a last-resort floor.
    let started = false
    const tryStart = () => {
      if (started || cancelled) return
      const idoc = iframe.contentDocument
      if (idoc && idoc.body && idoc.head) {
        started = true
        try {
          setUpInIframe()
        } catch (e) {
          console.error('[html-docs tw-bridge] setup failed:', e)
        }
      }
    }
    iframe.addEventListener('load', tryStart, { once: true })
    document.body.appendChild(iframe)
    const safetyTimer = setTimeout(() => {
      if (!started) tryStart()
    }, 500)

    if (typeof window !== 'undefined') {
      console.log('[html-docs tw-bridge] iframe bridge spinning up for doc', documentId)
    }

    return () => {
      cancelled = true
      clearTimeout(safetyTimer)
      tailwindBridgeCleanupRef.current?.()
      tailwindBridgeCleanupRef.current = null
      // Cleanup also covers the case where unmount fires before the iframe
      // load handler ever ran (cleanup ref was never assigned). Removing
      // the iframe is idempotent — calling .remove() twice is a no-op.
      if (iframe.isConnected) iframe.remove()
    }
    // Rebuild whenever the shadow DOM gets re-initialized (html change).
    // We don't depend on `regions` because the in-iframe shadowObserver
    // catches region content changes via mutations.
  }, [html, documentId])

  // Apply remote region updates surgically without rebuilding the Shadow DOM.
  // The main effect above only runs on `html` changes so we don't lose focus /
  // cursor position while typing. That means changes coming in from
  // collaborators (via Liveblocks) never reach the DOM unless we patch them
  // in here. We diff against `previousRegionsRef` so unchanged regions are
  // left completely alone — this is what protects comment <mark> wrappers
  // and any other DOM annotations from being clobbered.
  useEffect(() => {
    if (!shadowRootRef.current) return
    const shadowRoot = shadowRootRef.current

    // Never touch the DOM mid-composition — overwriting innerHTML while an
    // IME is active cancels the composition and corrupts the input. Leave
    // previousRegionsRef untouched so the next sync (after compositionend)
    // re-attempts any pending remote updates.
    if (isComposingRef.current) return

    const activeElement = (shadowRoot as unknown as { activeElement?: Element | null }).activeElement
    // The node the live caret/selection currently sits in. activeElement is
    // Chrome-only inside shadow roots, so this is our cross-browser way to
    // know which region the user is in. Reading it once per sync is enough.
    const liveSel =
      (shadowRoot as unknown as { getSelection?: () => Selection | null }).getSelection?.() ||
      window.getSelection()
    const selAnchor = liveSel?.anchorNode ?? null
    const selFocus = liveSel?.focusNode ?? null

    // Keys we deliberately skipped this pass. Their previousRegionsRef entry
    // must keep its OLD value so the next sync detects the change again and
    // retries — otherwise a region the user was editing would never receive
    // the remote update once they move away.
    const skipped = new Set<string>()

    Object.entries(regions).forEach(([regionKey, content]) => {
      const prev = previousRegionsRef.current[regionKey]

      // Region content didn't change since last sync — DOM is already correct
      // and may contain <mark> highlights we must not strip.
      if (prev === content) return

      // A queued or failed local edit is authoritative until persistence
      // acknowledges it. A remote/stale row must never repaint over text the
      // user can still see, even after focus moves or the 2s typing guard
      // expires. Keep the old snapshot so this remote value is retried later.
      if (Object.prototype.hasOwnProperty.call(pendingEditsRef.current, regionKey)) {
        skipped.add(regionKey)
        return
      }

      // Local echo: this is content the local user just saved themselves;
      // the DOM already reflects it.
      if (lastSavedContentRef.current[regionKey] === content) return

      // Recently edited guard: if the user typed in this region within the
      // last 2 seconds, don't overwrite it — the DOM is ahead of whatever
      // the parent/collab system sent us. This catches the case where
      // shadowRoot.activeElement is null (Firefox/Safari don't expose it
      // inside shadow roots) and the content echo from Liveblocks arrives
      // before the debounced save completes.
      const lastEdit = recentlyEditedRef.current[regionKey] || 0
      if (Date.now() - lastEdit < 2000) {
        skipped.add(regionKey)
        return
      }

      const escapedKey = regionKey.replace(/"/g, '\\"')
      const element = shadowRoot.querySelector(
        `[data-editable-region="${escapedKey}"]`
      ) as HTMLElement | null
      if (!element) return

      // Don't overwrite the element the local user is currently editing.
      if (activeElement === element) {
        skipped.add(regionKey)
        return
      }

      // Cross-browser caret guard: if the live selection (caret) is inside
      // this region, overwriting its innerHTML would collapse / jump the
      // caret and the user would see their text flash to the remote value
      // and back. Skip and retry next pass. This is the fix for the
      // "flashes the older update then the newer update" mid-sentence bug
      // on browsers where shadowRoot.activeElement is always null.
      if (
        (selAnchor && element.contains(selAnchor)) ||
        (selFocus && element.contains(selFocus))
      ) {
        skipped.add(regionKey)
        return
      }

      element.innerHTML = content
      lastSavedContentRef.current[regionKey] = content

      // After replacing a table region's innerHTML, re-wire cell editability.
      // The new cells from the remote content aren't contentEditable yet.
      if (element.tagName === 'TABLE' && !readOnly) {
        element.contentEditable = 'false'
        const wireCell = tableCellWirersRef.current.get(element)
        element.querySelectorAll('th, td').forEach((cell) => {
          if (wireCell) wireCell(cell as HTMLElement)
          else (cell as HTMLElement).contentEditable = 'true'
        })
      }
    })

    // Snapshot AFTER processing so the next sync compares against this state.
    // Skipped keys retain their PRIOR snapshot value so the pending update is
    // re-detected on the next sync (once the user leaves / stops composing).
    const nextSnapshot: Record<string, string> = { ...regions }
    skipped.forEach((key) => {
      if (key in previousRegionsRef.current) {
        nextSnapshot[key] = previousRegionsRef.current[key]
      } else {
        delete nextSnapshot[key]
      }
    })
    previousRegionsRef.current = nextSnapshot
  }, [regions, readOnly])
  // Update comment indicators. Tracks the previously-tagged elements
  // so the diff is O(changed) instead of O(all regions). The old code
  // ran querySelectorAll('[data-editable-region].has-comments') which
  // walks every region in the doc on every commentsWithRegions change
  // — fine on small docs, painful on 1000+ regions.
  const prevHasCommentsRef = useRef<Set<HTMLElement>>(new Set())
  useEffect(() => {
    if (!shadowRootRef.current) return
    const shadowRoot = shadowRootRef.current
    const prev = prevHasCommentsRef.current
    const next = new Set<HTMLElement>()
    regionsWithComments.forEach((regionKey) => {
      const el = shadowRoot.querySelector(
        `[data-editable-region="${regionKey}"]`,
      ) as HTMLElement | null
      if (el) {
        next.add(el)
        if (!prev.has(el)) el.classList.add('has-comments')
      }
    })
    // Remove the class from elements that were tagged last time but
    // aren't this time. Uses the previous element set, NOT a global
    // querySelectorAll.
    prev.forEach((el) => {
      if (!next.has(el)) el.classList.remove('has-comments')
    })
    prevHasCommentsRef.current = next
    // html dep handles the case where the shadow tree was rebuilt and
    // the previous element refs are detached — we need to re-apply
    // against the fresh DOM. The Set diff still saves work because
    // the typical case (commentsWithRegions changes, html doesn't) only
    // touches the deltas.
  }, [regionsWithComments, html])

  // Apply comment highlights — split into a full rebuild (when the
  // highlight list itself changes or the shadow tree was rebuilt) and
  // a targeted refresh (when only specific region contents changed).
  //
  // Old behavior depended on the entire `regions` object — every
  // keystroke caused full mark removal/reapplication across the whole
  // doc. With many comments + many regions this was the dominant
  // typing-latency cost.
  //
  // The shared worker that does the actual mark insertion lives in
  // applyCommentHighlights(); the two effects below decide when to
  // call it on what.
  const applyCommentHighlights = useCallback(
    (regionKeys: Set<string> | null) => {
      const shadowRoot = shadowRootRef.current
      if (!shadowRoot) return

      // Never re-render marks inside the region that currently holds the
      // caret — stripping and re-inserting its text nodes destroys the
      // selection and snaps the cursor to the start of the block (the
      // "cursor jumps to start while typing" bug for commented regions).
      // Its marks refresh on the next pass once the caret leaves.
      const sel =
        (shadowRoot as unknown as { getSelection?: () => Selection | null }).getSelection?.() ||
        window.getSelection()
      let caretRegionKey: string | null = null
      const caretNode = sel?.anchorNode ?? null
      if (caretNode) {
        let n: Node | null = caretNode.nodeType === 1 ? caretNode : caretNode.parentNode
        while (n && n !== shadowRoot) {
          const k = (n as Element).getAttribute?.('data-editable-region')
          if (k) { caretRegionKey = k; break }
          n = n.parentNode
        }
      }

      // If regionKeys is null, rebuild for ALL highlight anchors.
      // Otherwise rebuild only marks anchored to those regions.
      const targets = (regionKeys
        ? commentHighlights.filter((h) => regionKeys.has(h.regionKey))
        : commentHighlights
      ).filter((h) => h.regionKey !== caretRegionKey)
      if (regionKeys) {
        // Targeted: only strip marks inside the changed regions.
        regionKeys.forEach((rk) => {
          if (rk === caretRegionKey) return // don't disturb the focused block
          const el = shadowRoot.querySelector(
            `[data-editable-region="${rk}"]`,
          ) as HTMLElement | null
          if (!el) return
          el.querySelectorAll('mark.comment-highlight').forEach((mark) => {
            const parent = mark.parentNode
            if (parent) {
              parent.replaceChild(document.createTextNode(mark.textContent || ''), mark)
              parent.normalize()
            }
          })
          // Unwrap flow-fix spans so the original grid/flex layout is restored
          el.querySelectorAll('span.hdocs-comment-flow-fix').forEach((w) => {
            const parent = w.parentNode
            if (parent) {
              while (w.firstChild) parent.insertBefore(w.firstChild, w)
              parent.removeChild(w)
            }
          })
        })
      } else {
        // Full rebuild — strip every mark in the tree.
        shadowRoot.querySelectorAll('mark.comment-highlight').forEach((mark) => {
          const parent = mark.parentNode
          if (parent) {
            parent.replaceChild(document.createTextNode(mark.textContent || ''), mark)
            parent.normalize()
          }
        })
        // Unwrap flow-fix spans so the original grid/flex layout is restored
        shadowRoot.querySelectorAll('span.hdocs-comment-flow-fix').forEach((w) => {
          const parent = w.parentNode
          if (parent) {
            while (w.firstChild) parent.insertBefore(w.firstChild, w)
            parent.removeChild(w)
          }
        })
      }
      targets.forEach(({ regionKey, selectedText, commentId }) => {
        if (!selectedText) return
        const el = shadowRoot.querySelector(
          `[data-editable-region="${regionKey}"]`,
        ) as HTMLElement | null
        if (!el) return

        // Build a flat text representation of the region together with
        // each text node's offset into it, so we can match snippets that
        // span inline elements (<code>, <strong>, <a>, …). The previous
        // per-text-node indexOf silently dropped the highlight whenever
        // a user's selection crossed an inline boundary, even though
        // selected_text was captured correctly.
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null)
        const segments: Array<{ node: Text; start: number; end: number }> = []
        let flat = ''
        let n: Text | null
        while ((n = walker.nextNode() as Text | null)) {
          const text = n.textContent || ''
          const start = flat.length
          flat += text
          segments.push({ node: n, start, end: flat.length })
        }
        const matchStart = flat.indexOf(selectedText)
        if (matchStart < 0) return
        const matchEnd = matchStart + selectedText.length

        // Wrap each overlapping text-node slice in its own <mark>.
        // Adjacent marks render as a single continuous highlight, so a
        // selection that crosses <code>, <strong>, <a>, etc. is still
        // visibly highlighted end-to-end. splitText only shortens the
        // current node, so the other entries in `segments` stay valid.
        for (const seg of segments) {
          if (seg.end <= matchStart) continue
          if (seg.start >= matchEnd) break
          const localStart = Math.max(0, matchStart - seg.start)
          const localEnd = Math.min(seg.end - seg.start, matchEnd - seg.start)
          let target = seg.node
          if (localStart > 0) target = target.splitText(localStart)
          const matchLen = localEnd - localStart
          if (target.length > matchLen) target.splitText(matchLen)
          const mark = document.createElement('mark')
          mark.className = 'comment-highlight'
          mark.setAttribute('data-comment-id', commentId)
          mark.addEventListener('click', (e) => {
            e.stopPropagation()
            onCommentHighlightClickRef.current?.(commentId)
          })
          const parent = target.parentNode
          if (parent) {
            parent.insertBefore(mark, target)
            mark.appendChild(target)
          }
        }
      })

      // Post-injection fix: when a mark's direct parent is a flex or grid
      // container (e.g. `.takeaways li` with `grid-template-columns: 34px 1fr`
      // and a `::before` counter), the mark and adjacent text nodes become
      // separate flex/grid items. The text ends up auto-placed into the
      // narrow number column (~34px) and renders one syllable per line.
      //
      // Fix: wrap all child DOM nodes in a single <span> so they form one
      // grid/flex item in the content column. The `::before` pseudo-element
      // is NOT a DOM node and stays in its own grid slot unaffected.
      const fixedParents = new Set<HTMLElement>()
      shadowRoot.querySelectorAll('mark.comment-highlight').forEach((m) => {
        const p = m.parentElement
        if (!p || fixedParents.has(p)) return
        const d = getComputedStyle(p).display
        if (d.includes('flex') || d.includes('grid')) {
          fixedParents.add(p)
          const wrapper = document.createElement('span')
          wrapper.className = 'hdocs-comment-flow-fix'
          while (p.firstChild) {
            wrapper.appendChild(p.firstChild)
          }
          p.appendChild(wrapper)
        }
      })
    },
    [commentHighlights],
  )

  // Full rebuild: when the comment highlight list itself changes (a
  // comment was added/resolved/etc.) or the shadow tree was wiped.
  useEffect(() => {
    applyCommentHighlights(null)
  }, [commentHighlights, html, applyCommentHighlights])

  // Targeted refresh: when specific region contents change (typing,
  // remote sync, etc.). Diff the current regions against the previous
  // snapshot and only re-apply marks for the regions whose content
  // actually changed. Skips the bulk of the work on the common case
  // (one region's keystrokes don't affect marks anchored elsewhere).
  const prevRegionsForHighlightsRef = useRef<Record<string, string>>({})
  useEffect(() => {
    const prev = prevRegionsForHighlightsRef.current
    const changed = new Set<string>()
    Object.keys(regions).forEach((key) => {
      if (prev[key] !== regions[key]) changed.add(key)
    })
    Object.keys(prev).forEach((key) => {
      if (!(key in regions)) changed.add(key)
    })
    prevRegionsForHighlightsRef.current = { ...regions }
    if (changed.size === 0) return
    // Only touch marks anchored to changed regions. If none of the
    // changed regions has any highlight anchor, the work is a no-op.
    const anchored = new Set(commentHighlights.map((h) => h.regionKey))
    const intersect = new Set<string>()
    changed.forEach((k) => {
      if (anchored.has(k)) intersect.add(k)
    })
    if (intersect.size === 0) return
    applyCommentHighlights(intersect)
  }, [regions, commentHighlights, applyCommentHighlights])

  // ── Standalone (line) highlights ─────────────────────────────────────
  // Mirrors the comment-highlight machinery but wraps in mark.line-highlight
  // with an author-attribution tooltip and no comment-thread association.
  // Kept as a separate pass (class-scoped strip) so it never disturbs the
  // comment marks and vice-versa.
  const applyStandaloneHighlights = useCallback(
    (regionKeys: Set<string> | null) => {
      const shadowRoot = shadowRootRef.current
      if (!shadowRoot) return

      // Don't re-wrap inside the region holding the caret (avoids the
      // cursor-jumps-to-start bug), same as the comment pass.
      const sel =
        (shadowRoot as unknown as { getSelection?: () => Selection | null }).getSelection?.() ||
        window.getSelection()
      let caretRegionKey: string | null = null
      const caretNode = sel?.anchorNode ?? null
      if (caretNode) {
        let n: Node | null = caretNode.nodeType === 1 ? caretNode : caretNode.parentNode
        while (n && n !== shadowRoot) {
          const k = (n as Element).getAttribute?.('data-editable-region')
          if (k) { caretRegionKey = k; break }
          n = n.parentNode
        }
      }

      const stripIn = (scope: ParentNode) => {
        scope.querySelectorAll('mark.line-highlight').forEach((mark) => {
          const parent = mark.parentNode
          if (parent) {
            parent.replaceChild(document.createTextNode(mark.textContent || ''), mark)
            parent.normalize()
          }
        })
      }

      const targets = (regionKeys
        ? standaloneHighlights.filter((h) => regionKeys.has(h.regionKey))
        : standaloneHighlights
      ).filter((h) => h.regionKey !== caretRegionKey)

      if (regionKeys) {
        regionKeys.forEach((rk) => {
          if (rk === caretRegionKey) return
          const el = shadowRoot.querySelector(
            `[data-editable-region="${rk}"]`,
          ) as HTMLElement | null
          if (el) stripIn(el)
        })
      } else {
        stripIn(shadowRoot)
      }

      targets.forEach(({ id, regionKey, selectedText, userName }) => {
        if (!selectedText) return
        const el = shadowRoot.querySelector(
          `[data-editable-region="${regionKey}"]`,
        ) as HTMLElement | null
        if (!el) return

        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null)
        const segments: Array<{ node: Text; start: number; end: number }> = []
        let flat = ''
        let tn: Text | null
        while ((tn = walker.nextNode() as Text | null)) {
          const text = tn.textContent || ''
          const start = flat.length
          flat += text
          segments.push({ node: tn, start, end: flat.length })
        }
        const matchStart = flat.indexOf(selectedText)
        if (matchStart < 0) return
        const matchEnd = matchStart + selectedText.length

        for (const seg of segments) {
          if (seg.end <= matchStart) continue
          if (seg.start >= matchEnd) break
          const localStart = Math.max(0, matchStart - seg.start)
          const localEnd = Math.min(seg.end - seg.start, matchEnd - seg.start)
          let target = seg.node
          if (localStart > 0) target = target.splitText(localStart)
          const matchLen = localEnd - localStart
          if (target.length > matchLen) target.splitText(matchLen)
          const mark = document.createElement('mark')
          mark.className = 'line-highlight'
          mark.setAttribute('data-highlight-id', id)
          if (userName) mark.setAttribute('title', `Highlighted by ${userName}`)
          mark.addEventListener('click', (e) => {
            e.stopPropagation()
            onStandaloneHighlightClickRef.current?.(id)
          })
          const parent = target.parentNode
          if (parent) {
            parent.insertBefore(mark, target)
            mark.appendChild(target)
          }
        }
      })
    },
    [standaloneHighlights],
  )

  // Full rebuild when the highlight list or the shadow tree changes.
  useEffect(() => {
    applyStandaloneHighlights(null)
  }, [standaloneHighlights, html, applyStandaloneHighlights])

  // Targeted refresh when specific region contents change.
  const prevRegionsForStandaloneRef = useRef<Record<string, string>>({})
  useEffect(() => {
    const prev = prevRegionsForStandaloneRef.current
    const changed = new Set<string>()
    Object.keys(regions).forEach((key) => {
      if (prev[key] !== regions[key]) changed.add(key)
    })
    Object.keys(prev).forEach((key) => {
      if (!(key in regions)) changed.add(key)
    })
    prevRegionsForStandaloneRef.current = { ...regions }
    if (changed.size === 0) return
    const anchored = new Set(standaloneHighlights.map((h) => h.regionKey))
    const intersect = new Set<string>()
    changed.forEach((k) => {
      if (anchored.has(k)) intersect.add(k)
    })
    if (intersect.size === 0) return
    applyStandaloneHighlights(intersect)
  }, [regions, standaloneHighlights, applyStandaloneHighlights])

  // Scroll to the active comment highlight in the document and add a
  // persistent visual emphasis class. Tracks the previously-active mark
  // so switching between comments doesn't accumulate classes.
  const prevActiveMarkRef = useRef<HTMLElement | null>(null)
  useEffect(() => {
    const shadowRoot = shadowRootRef.current
    if (!shadowRoot || !containerRef.current) return

    // Remove active-highlight from the previous mark
    if (prevActiveMarkRef.current) {
      prevActiveMarkRef.current.classList.remove('active-highlight')
      prevActiveMarkRef.current = null
    }

    if (!activeHighlightCommentId) return

    const mark = shadowRoot.querySelector(
      `mark.comment-highlight[data-comment-id="${activeHighlightCommentId}"]`
    ) as HTMLElement | null
    if (!mark) return

    // Persistent highlight while this comment is selected in the panel
    mark.classList.add('active-highlight')
    prevActiveMarkRef.current = mark

    const rect = mark.getBoundingClientRect()

    // Walk up the light DOM from the shadow host to find the scroll container.
    let scrollEl: HTMLElement | null = containerRef.current.parentElement
    while (scrollEl) {
      const { overflowY } = window.getComputedStyle(scrollEl)
      if (overflowY === 'auto' || overflowY === 'scroll') break
      scrollEl = scrollEl.parentElement
    }
    if (scrollEl) {
      const containerRect = scrollEl.getBoundingClientRect()
      // Center the mark vertically within the scroll container.
      const targetTop =
        scrollEl.scrollTop + rect.top - containerRect.top - containerRect.height / 2 + rect.height / 2
      scrollEl.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' })
    }
  }, [activeHighlightCommentId])

  // Update active region styling. Tracks the previously-active element
  // in a ref so the diff is two DOM ops (remove from previous, add to
  // current) instead of querySelectorAll over every region.
  const prevActiveRef = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (!shadowRootRef.current) return
    const shadowRoot = shadowRootRef.current
    // Drop class from previous element if it still exists in this tree.
    const prev = prevActiveRef.current
    if (prev && shadowRoot.contains(prev)) {
      prev.classList.remove('active')
    }
    prevActiveRef.current = null
    if (activeRegion) {
      const el = shadowRoot.querySelector(
        `[data-editable-region="${activeRegion}"]`,
      ) as HTMLElement | null
      if (el) {
        el.classList.add('active')
        prevActiveRef.current = el
      }
    }
  }, [activeRegion, html])

  // Native browser carets only render in the focused editing surface. Keep a
  // block-level insertion marker visible when focus moves to Docsmith, the
  // toolbar, or another side panel so the next inserted block has an obvious
  // anchor. This is an overlay rather than DOM inside the region, so it cannot
  // leak into saved HTML or disturb the user's text selection.
  useEffect(() => {
    const shadowRoot = shadowRootRef.current
    const host = containerRef.current
    if (!shadowRoot || !host || readOnly || !activeRegion) return

    const marker = document.createElement('div')
    marker.setAttribute('data-html-docs-insertion-marker', '')
    marker.setAttribute('contenteditable', 'false')
    marker.setAttribute('aria-hidden', 'true')

    const label = document.createElement('span')
    label.textContent = persistentInsertionLabel || ''
    marker.appendChild(label)
    shadowRoot.appendChild(marker)

    const important = (
      element: HTMLElement,
      property: string,
      value: string,
    ) => element.style.setProperty(property, value, 'important')

    important(marker, 'position', 'fixed')
    important(marker, 'display', 'none')
    important(marker, 'height', '3px')
    important(marker, 'min-width', '24px')
    important(marker, 'border-radius', '9999px')
    important(marker, 'background', 'hsl(217 91% 60%)')
    important(marker, 'box-shadow', '0 1px 3px rgba(37, 99, 235, 0.28)')
    important(marker, 'pointer-events', 'none')
    important(marker, 'user-select', 'none')
    important(marker, 'z-index', '2147483000')

    important(label, 'position', 'absolute')
    important(label, 'right', '0')
    important(label, 'bottom', '7px')
    important(label, 'display', persistentInsertionLabel ? 'block' : 'none')
    important(label, 'max-width', 'min(240px, 80vw)')
    important(label, 'padding', '4px 8px')
    important(label, 'border-radius', '9999px')
    important(label, 'background', 'hsl(217 91% 50%)')
    important(label, 'color', 'white')
    important(label, 'font', '600 11px/1.2 Inter, system-ui, sans-serif')
    important(label, 'letter-spacing', '0')
    important(label, 'white-space', 'nowrap')
    important(label, 'box-shadow', '0 4px 12px rgba(37, 99, 235, 0.24)')
    important(label, 'pointer-events', 'none')
    important(label, 'user-select', 'none')

    const editorHasFocus = () =>
      Boolean(
        (shadowRoot as unknown as { activeElement?: Element | null })
          .activeElement || document.activeElement === host,
      )

    const positionMarker = () => {
      const region = shadowRoot.querySelector<HTMLElement>(
        `[data-editable-region="${CSS.escape(activeRegion)}"]`,
      )
      if (!region || !region.isConnected || editorHasFocus()) {
        important(marker, 'display', 'none')
        return
      }

      const hostRect = host.getBoundingClientRect()
      const regionRect = region.getBoundingClientRect()
      const scaleX = host.offsetWidth > 0 ? hostRect.width / host.offsetWidth : 1
      const scaleY = host.offsetHeight > 0 ? hostRect.height / host.offsetHeight : 1
      const safeScaleX = Number.isFinite(scaleX) && scaleX > 0 ? scaleX : 1
      const safeScaleY = Number.isFinite(scaleY) && scaleY > 0 ? scaleY : 1

      important(marker, 'left', `${(regionRect.left - hostRect.left) / safeScaleX}px`)
      // Keep the rail just inside the block edge so the host's overflow
      // clipping cannot hide it on the final block in a document.
      important(marker, 'top', `${(regionRect.bottom - hostRect.top) / safeScaleY - 2}px`)
      important(marker, 'width', `${Math.max(24, regionRect.width / safeScaleX)}px`)
      important(marker, 'display', 'block')
    }

    let focusFrame: number | null = null
    const schedulePosition = () => {
      if (focusFrame !== null) cancelAnimationFrame(focusFrame)
      focusFrame = requestAnimationFrame(() => {
        focusFrame = null
        positionMarker()
      })
    }

    const resizeObserver = new ResizeObserver(schedulePosition)
    const activeElement = shadowRoot.querySelector<HTMLElement>(
      `[data-editable-region="${CSS.escape(activeRegion)}"]`,
    )
    if (activeElement) resizeObserver.observe(activeElement)
    resizeObserver.observe(host)

    shadowRoot.addEventListener('focusin', schedulePosition)
    shadowRoot.addEventListener('focusout', schedulePosition)
    window.addEventListener('resize', schedulePosition)
    schedulePosition()

    return () => {
      if (focusFrame !== null) cancelAnimationFrame(focusFrame)
      resizeObserver.disconnect()
      shadowRoot.removeEventListener('focusin', schedulePosition)
      shadowRoot.removeEventListener('focusout', schedulePosition)
      window.removeEventListener('resize', schedulePosition)
      marker.remove()
    }
  }, [activeRegion, html, persistentInsertionLabel, readOnly])

  // Update saving indicator. Same ref-based pattern as activeRegion.
  const prevSavingRef = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (!shadowRootRef.current) return
    const shadowRoot = shadowRootRef.current
    const prev = prevSavingRef.current
    if (prev && shadowRoot.contains(prev)) {
      prev.classList.remove('saving')
    }
    prevSavingRef.current = null
    if (isSaving) {
      const el = shadowRoot.querySelector(
        `[data-editable-region="${isSaving}"]`,
      ) as HTMLElement | null
      if (el) {
        el.classList.add('saving')
        prevSavingRef.current = el
      }
    }
  }, [isSaving, html])

  // Track the latest selection text inside the shadow root.
  // `shadowRoot.getSelection()` only exists in Chrome; everywhere else the
  // selection is hidden from `window.getSelection()` once it crosses the shadow
  // boundary. We capture text on every interaction we *can* observe so the
  // contextmenu / keyboard-shortcut handlers always have a value to fall back
  // to, even when the live read returns an empty string.
  useEffect(() => {
    const shadowRoot = shadowRootRef.current
    if (!shadowRoot) return

    const readSelection = (): {
      text: string
      anchor: Node | null
      focus: Node | null
    } => {
      const sel =
        (shadowRoot as unknown as { getSelection?: () => Selection | null }).getSelection?.() ||
        window.getSelection()
      return {
        text: sel?.toString() || '',
        anchor: sel?.anchorNode ?? null,
        focus: sel?.focusNode ?? null,
      }
    }

    const regionKeyForNode = (node: Node | null): string => {
      let n: Node | null = node?.nodeType === 1 ? node : node?.parentNode ?? null
      while (n && n !== shadowRoot) {
        if ((n as Element).getAttribute) {
          const k = (n as Element).getAttribute('data-editable-region')
          if (k) return k
        }
        n = (n as Node).parentNode
      }
      return ''
    }

    let selPostTimer: ReturnType<typeof setTimeout> | null = null
    const broadcastSelection = () => {
      if (selPostTimer) clearTimeout(selPostTimer)
      selPostTimer = setTimeout(() => {
        const { text, anchor, focus } = readSelection()
        if (!text || text.trim().length < 2) {
          onSelectionChangeRef.current?.(null)
          return
        }
        // A selection that spans blocks can start in shell HTML or in a
        // gap; fall back to the focus end so it still resolves to a
        // region (used as the anchor block for comments / Docsmith).
        const key = regionKeyForNode(anchor) || regionKeyForNode(focus)
        if (!key) {
          onSelectionChangeRef.current?.(null)
          return
        }
        // Collect ALL region keys that fall within the selection range.
        // Used by multi-block operations like "Turn into" which should
        // apply the conversion to every selected block, not just the
        // anchor.
        const anchorKey = regionKeyForNode(anchor)
        const focusKey = regionKeyForNode(focus)
        let regionKeys: string[] = [key]
        if (anchorKey && focusKey && anchorKey !== focusKey) {
          const allRegions = Array.from(
            shadowRoot.querySelectorAll('[data-editable-region]'),
          ) as HTMLElement[]
          const anchorIdx = allRegions.findIndex(
            (el) => el.getAttribute('data-editable-region') === anchorKey,
          )
          const focusIdx = allRegions.findIndex(
            (el) => el.getAttribute('data-editable-region') === focusKey,
          )
          if (anchorIdx !== -1 && focusIdx !== -1) {
            const startIdx = Math.min(anchorIdx, focusIdx)
            const endIdx = Math.max(anchorIdx, focusIdx)
            regionKeys = allRegions
              .slice(startIdx, endIdx + 1)
              .map((el) => el.getAttribute('data-editable-region')!)
              .filter(Boolean)
          }
        }
        // Get the bounding rect of the selection for positioning floating UI
        const sel =
          (shadowRoot as unknown as { getSelection?: () => Selection | null }).getSelection?.() ||
          window.getSelection()
        const range = sel?.rangeCount ? sel.getRangeAt(0) : null
        const rect = range?.getBoundingClientRect()
        let from: number | undefined
        let to: number | undefined
        if (range && regionKeys.length === 1) {
          const region = shadowRoot.querySelector<HTMLElement>(
            `[data-editable-region="${CSS.escape(key)}"]`,
          )
          if (
            region?.contains(range.startContainer) &&
            region.contains(range.endContainer)
          ) {
            try {
              const prefix = document.createRange()
              prefix.selectNodeContents(region)
              prefix.setEnd(range.startContainer, range.startOffset)
              from = prefix.toString().length
              prefix.setEnd(range.endContainer, range.endOffset)
              to = prefix.toString().length
            } catch {
              from = undefined
              to = undefined
            }
          }
        }
        onSelectionChangeRef.current?.({
          regionKey: key,
          regionKeys,
          text,
          rect: rect || undefined,
          from,
          to,
        })
      }, 120)
    }

    const update = () => {
      const { text, anchor, focus } = readSelection()
      const activeKey = regionKeyForNode(anchor) || regionKeyForNode(focus)
      if (activeKey) onRegionFocusRef.current?.(activeKey)
      // Only overwrite when there's actually a selection — preserve the last
      // non-empty value across the brief gap between mousedown and the
      // contextmenu event firing.
      if (text) currentSelectionRef.current = text
      broadcastSelection()
    }

    const clearOnCollapse = () => {
      const { text, anchor, focus } = readSelection()
      // The single editing host receives browser focus for ordinary blocks,
      // so their individual `focus` listeners do not reliably fire. Resolve
      // the caret's real region from the selection instead and retain it when
      // selection later moves into adjacent UI.
      const activeKey = regionKeyForNode(anchor) || regionKeyForNode(focus)
      if (activeKey) onRegionFocusRef.current?.(activeKey)
      if (text) currentSelectionRef.current = text
      broadcastSelection()
    }

    shadowRoot.addEventListener('mouseup', update)
    shadowRoot.addEventListener('keyup', update)
    document.addEventListener('selectionchange', clearOnCollapse)

    return () => {
      if (selPostTimer) clearTimeout(selPostTimer)
      shadowRoot.removeEventListener('mouseup', update)
      shadowRoot.removeEventListener('keyup', update)
      document.removeEventListener('selectionchange', clearOnCollapse)
    }
  }, [html])

  // Drag-and-drop image handling. Listeners go on the host element
  // (NOT the shadow root) because drag/drop events compose into the
  // shadow tree but are observable from the light DOM host. We need
  // dragover.preventDefault to enable the drop target, dragleave to
  // clear visual state, and drop to extract files + locate the anchor
  // region under the cursor (elementFromPoint walks INTO shadow trees
  // when called on the document; we use shadowRoot.elementFromPoint
  // for the precise hit test).
  useEffect(() => {
    const host = containerRef.current
    if (!host) return

    const findAnchorRegion = (clientX: number, clientY: number): string | null => {
      // Read shadowRoot fresh on each drop — the bridge effect runs in
      // declaration order so on first render the ref may not be set
      // yet. Capturing in the closure once would freeze a null value.
      const shadowRoot = shadowRootRef.current
      // Try shadow-root hit test first (precise — the file is being
      // dropped over actual editor content). Falls back to the last
      // editable region if outside any region (e.g. dropped in the
      // padding).
      let el: Element | null = null
      try {
        el =
          (shadowRoot as unknown as {
            elementFromPoint?: (x: number, y: number) => Element | null
          })?.elementFromPoint?.(clientX, clientY) ?? null
      } catch {
        el = null
      }
      while (el && (el as Node) !== shadowRoot) {
        if (el instanceof HTMLElement && el.hasAttribute('data-editable-region')) {
          return el.getAttribute('data-editable-region')
        }
        el = el.parentElement
      }
      // Fallback: drop landed outside any region (e.g. doc padding).
      // Anchor on the LAST region so the image is appended at the end.
      const all = shadowRoot?.querySelectorAll('[data-editable-region]')
      const last = all?.[all.length - 1] as HTMLElement | undefined
      return last?.getAttribute('data-editable-region') ?? null
    }

    const onDragOver = (e: DragEvent) => {
      // Only enable drop target when the user is actually dragging
      // files (not text selection drags inside the editor).
      if (!e.dataTransfer?.types?.includes('Files')) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'copy'
    }
    const onDrop = (e: DragEvent) => {
      const files = Array.from(e.dataTransfer?.files ?? []).filter((f) =>
        f.type.startsWith('image/'),
      )
      if (files.length === 0) return
      e.preventDefault()
      const anchor = findAnchorRegion(e.clientX, e.clientY)
      if (!anchor) return
      onDropImagesRef.current?.(anchor, files)
    }

    host.addEventListener('dragover', onDragOver)
    host.addEventListener('drop', onDrop)
    return () => {
      host.removeEventListener('dragover', onDragOver)
      host.removeEventListener('drop', onDrop)
    }
  }, [])

  // Cleanup timeouts, interactive patterns, and the Tailwind iframe bridge
  // on unmount.
  useEffect(() => {
    return () => {
      interactivePatternsRef.current.forEach(p => p.cleanup())
      imageResizeCleanupRef.current?.()
      imageResizeCleanupRef.current = null
      tailwindBridgeCleanupRef.current?.()
      tailwindBridgeCleanupRef.current = null
    }
  }, [])

  return (
    // `isolate` (= `isolation: isolate`) forces this host into its own
    // stacking context. Imported docs frequently include `position: sticky`
    // / `fixed` elements with high z-index (e.g. Tailwind's `z-50` on a
    // top nav). Without isolation those elements escape the shadow root
    // and render *above* dialog overlays / context menus / toasts in the
    // host page. Isolating here clamps them to the host's z=0 plane.
    <div
      ref={containerRef}
      className="min-h-[400px] w-full overflow-hidden isolate"
    />
  )
}

// ── Caret preservation helpers ────────────────────────────────────────
//
// captureShadowCaret + restoreShadowCaret bridge a shadow DOM rebuild
// (`shadowRoot.innerHTML = …`) without disrupting where the user is
// typing. The flow:
//   1. Before the rebuild, capture (regionKey, charOffset) — the data-
//      editable-region attribute identifies which block the caret was
//      in, and charOffset is the count of textContent characters from
//      the region's start to the caret position.
//   2. After the rebuild + region wiring, find the same region by key
//      in the new tree and walk text nodes to the same offset.
//   3. If the region didn't survive (was deleted/merged), do nothing —
//      the caller's reloadDoc focusRegionKey handler will set focus
//      somewhere appropriate.

interface SavedCaret {
  regionKey: string
  /** Character offset within the region's textContent. */
  offset: number
}

function captureShadowCaret(shadowRoot: ShadowRoot): SavedCaret | null {
  // shadowRoot.getSelection is Chrome-only; window.getSelection is the
  // fallback path. Both expose the same Selection shape for our needs.
  const sel =
    (shadowRoot as unknown as { getSelection?: () => Selection | null }).getSelection?.() ||
    window.getSelection()
  if (!sel || sel.rangeCount === 0) return null
  const range = sel.getRangeAt(0)
  // Walk up to the enclosing region.
  let node: Node | null = range.startContainer
  let regionEl: HTMLElement | null = null
  while (node && node !== shadowRoot) {
    if (
      node.nodeType === 1 &&
      (node as HTMLElement).hasAttribute?.('data-editable-region')
    ) {
      regionEl = node as HTMLElement
      break
    }
    node = node.parentNode
  }
  if (!regionEl) return null

  // Compute character offset by walking text nodes inside the region
  // until we hit the caret container, then add range.startOffset.
  const walker = document.createTreeWalker(regionEl, NodeFilter.SHOW_TEXT, null)
  let offset = 0
  let n: Node | null
  while ((n = walker.nextNode())) {
    if (n === range.startContainer) {
      offset += range.startOffset
      break
    }
    offset += (n.textContent ?? '').length
  }
  // If we never matched the start container (caret is in regionEl
  // itself or some non-text descendant), fall back to start-of-region.
  return {
    regionKey: regionEl.getAttribute('data-editable-region') ?? '',
    offset,
  }
}

function restoreShadowCaret(shadowRoot: ShadowRoot, saved: SavedCaret): void {
  if (!saved.regionKey) return
  const regionEl = shadowRoot.querySelector(
    `[data-editable-region="${CSS.escape(saved.regionKey)}"]`,
  ) as HTMLElement | null
  if (!regionEl) return // region didn't survive the rebuild — caller's
  // focusRegionKey path will handle whatever it wants instead.

  // Walk text nodes forward until we've consumed `saved.offset`
  // characters; that's where the caret should land. If the region
  // contains less text than the saved offset (content got shorter),
  // collapse to the end.
  let remaining = saved.offset
  let targetNode: Node = regionEl
  let targetOffset = 0
  const walker = document.createTreeWalker(regionEl, NodeFilter.SHOW_TEXT, null)
  let n: Node | null
  while ((n = walker.nextNode())) {
    const len = (n.textContent ?? '').length
    if (remaining <= len) {
      targetNode = n
      targetOffset = remaining
      remaining = -1
      break
    }
    remaining -= len
  }
  if (remaining > 0) {
    // Region shorter than saved offset — collapse to end.
    const lastText = lastTextNode(regionEl)
    if (lastText) {
      targetNode = lastText
      targetOffset = (lastText.textContent ?? '').length
    } else {
      targetNode = regionEl
      targetOffset = regionEl.childNodes.length
    }
  }

  const range = document.createRange()
  try {
    range.setStart(targetNode, targetOffset)
    range.collapse(true)
    const sel =
      (shadowRoot as unknown as { getSelection?: () => Selection | null }).getSelection?.() ||
      window.getSelection()
    if (sel) {
      sel.removeAllRanges()
      sel.addRange(range)
    }
    regionEl.focus({ preventScroll: true })
  } catch {
    /* selection API can throw when the new tree is in an odd state;
       caller's focusRegionKey path remains the safety net. */
  }
}

function focusEditableAtEnd(
  shadowRoot: ShadowRoot,
  regionEl: HTMLElement,
  atStart = false,
): void {
  const editable =
    regionEl.tagName === 'DIV' && regionEl.classList.contains('todo')
      ? (regionEl.querySelector('span') ?? regionEl)
      : regionEl

  regionEl.focus({ preventScroll: true })
  const range = document.createRange()
  range.selectNodeContents(editable)
  // collapse(true) → caret at START; collapse(false) → END.
  range.collapse(atStart)

  const sel =
    (shadowRoot as unknown as { getSelection?: () => Selection | null }).getSelection?.() ||
    window.getSelection()
  if (sel) {
    sel.removeAllRanges()
    sel.addRange(range)
  }
}

function lastTextNode(root: Node): Text | null {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null)
  let last: Text | null = null
  let n: Node | null
  while ((n = walker.nextNode())) last = n as Text
  return last
}
