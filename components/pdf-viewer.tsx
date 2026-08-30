'use client'

import { useEffect, useRef, useState, useCallback } from 'react'
import { Loader2, ZoomIn, ZoomOut, ChevronLeft, ChevronRight, Maximize } from 'lucide-react'
import { getDocumentFileUrl } from '@/lib/actions/documents'
import { getCachedDocumentFileUrl } from '@/lib/document-file-url-cache'
import {
  buildPageTextModel,
  hitTest,
  charIndexAtX,
  getSelectionRange,
  getHighlightRects,
  hitTestInColumn,
  findCommentHighlightRanges,
  type PageTextModel,
  type HighlightRect,
} from '@/lib/pdf/text-selection'

// pdfjs-dist is imported dynamically to avoid SSR issues
type PDFDocumentProxy = import('pdfjs-dist').PDFDocumentProxy
type PDFPageProxy = import('pdfjs-dist/types/src/display/api').PDFPageProxy

interface PdfViewerProps {
  documentId: string
  onSelectionChange?: (selection: { text: string; regionKey: string; anchorOffset: number } | null) => void
  onContextMenu?: (e: { x: number; y: number; regionKey: string; selectedText: string; anchorOffset: number }) => void
  commentHighlights?: Array<{
    regionKey: string
    selectedText: string
    commentId: string
    anchorOffset?: number
  }>
  onCommentHighlightClick?: (commentId: string) => void
  activeHighlightCommentId?: string | null
}

interface PageState {
  rendered: boolean
  rendering: boolean
}

const ZOOM_LEVELS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5]
const DEFAULT_ZOOM_INDEX = 2 // 1x
const BUFFER_PAGES = 2 // render this many pages above/below viewport

export function PdfViewer({
  documentId,
  onSelectionChange,
  onContextMenu,
  commentHighlights,
  onCommentHighlightClick,
  activeHighlightCommentId,
}: PdfViewerProps) {
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [currentPage, setCurrentPage] = useState(1)
  const [totalPages, setTotalPages] = useState(0)
  const [zoomIndex, setZoomIndex] = useState(DEFAULT_ZOOM_INDEX)
  const [fitPage, setFitPage] = useState(true)
  const [containerWidth, setContainerWidth] = useState(0)
  const [containerHeight, setContainerHeight] = useState(0)
  const [pageStates, setPageStates] = useState<Map<number, PageState>>(new Map())

  // Custom selection state
  const [selectionRects, setSelectionRects] = useState<Map<number, HighlightRect[]>>(new Map())
  const [commentHighlightRects, setCommentHighlightRects] = useState<
    Map<number, Array<{ rects: HighlightRect[]; commentId: string; active: boolean }>>
  >(new Map())

  const containerRef = useRef<HTMLDivElement>(null)
  const pageRefs = useRef<Map<number, HTMLDivElement>>(new Map())
  const canvasRefs = useRef<Map<number, HTMLCanvasElement>>(new Map())
  const textLayerRefs = useRef<Map<number, HTMLDivElement>>(new Map())
  const renderTasks = useRef<Map<number, { cancel: () => void }>>(new Map())
  const observerRef = useRef<IntersectionObserver | null>(null)

  // Text model per page (built after render)
  const textModels = useRef<Map<number, PageTextModel>>(new Map())
  // Rendering guard ref -- avoids stale closure issues with pageStates in renderPage
  const renderingPages = useRef<Set<number>>(new Set())

  // Selection tracking refs (avoid stale closures in mouse handlers)
  const isDragging = useRef(false)
  const dragStartPage = useRef(0)
  const dragStartItem = useRef(-1)
  const dragStartChar = useRef(0)
  const dragStartColumn = useRef(-1)
  const dragCurrentPage = useRef(0)
  const dragCurrentItem = useRef(-1)
  const dragCurrentChar = useRef(0)
  // Store the current selection data so mouseup can access it
  const currentSelectionRef = useRef<{ text: string; regionKey: string; anchorOffset: number } | null>(null)

  const zoom = ZOOM_LEVELS[zoomIndex]

  // Load pdfjs and the document
  useEffect(() => {
    let cancelled = false

    async function loadPdf() {
      try {
        setLoading(true)
        setError(null)

        const result = await getCachedDocumentFileUrl(documentId, () =>
          getDocumentFileUrl(documentId),
        )
        if (!result.ok) {
          setError(result.error)
          setLoading(false)
          return
        }
        if (result.documentType !== 'pdf') {
          setError('Not a PDF document')
          setLoading(false)
          return
        }
        if (cancelled) return

        const pdfjs = await import('pdfjs-dist')
        pdfjs.GlobalWorkerOptions.workerSrc = new URL(
          'pdfjs-dist/build/pdf.worker.min.mjs',
          import.meta.url,
        ).toString()

        const loadingTask = pdfjs.getDocument({
          url: result.url,
          cMapUrl: `https://cdn.jsdelivr.net/npm/pdfjs-dist@${pdfjs.version}/cmaps/`,
          cMapPacked: true,
        })

        const doc = await loadingTask.promise
        if (cancelled) {
          doc.destroy()
          return
        }

        setPdfDoc(doc)
        setTotalPages(doc.numPages)
        setLoading(false)
      } catch (e) {
        if (!cancelled) {
          console.error('[PdfViewer] Load error:', e)
          setError('Failed to load PDF')
          setLoading(false)
        }
      }
    }

    loadPdf()
    return () => { cancelled = true }
  }, [documentId])

  // Observe the viewport so "Fit" can keep the whole page comfortably visible,
  // including when a side panel changes the available document area.
  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setContainerWidth(entry.contentRect.width)
        setContainerHeight(entry.contentRect.height)
      }
    })
    ro.observe(container)
    return () => ro.disconnect()
  }, [])

  // Render a specific page
  const renderPage = useCallback(async (pageNum: number) => {
    if (!pdfDoc) return

    const canvas = canvasRefs.current.get(pageNum)
    const textLayerDiv = textLayerRefs.current.get(pageNum)
    if (!canvas || !textLayerDiv) return

    // Use ref-based guard to avoid stale closure issues with pageStates
    if (renderingPages.current.has(pageNum)) return
    const state = pageStates.get(pageNum)
    if (state?.rendered) return

    renderingPages.current.add(pageNum)
    setPageStates(prev => {
      const next = new Map(prev)
      next.set(pageNum, { rendered: false, rendering: true })
      return next
    })

    renderTasks.current.get(pageNum)?.cancel()

    try {
      const page: PDFPageProxy = await pdfDoc.getPage(pageNum)

      const viewport = page.getViewport({ scale: 1 })
      let scale = zoom
      if (fitPage && containerWidth > 0 && containerHeight > 0) {
        const availableWidth = Math.max(containerWidth - 16, 1)
        const availableHeight = Math.max(containerHeight - 16, 1)
        scale = Math.min(
          availableWidth / viewport.width,
          availableHeight / viewport.height,
        )
      } else if (!fitPage) {
        scale = zoom
      }

      const scaledViewport = page.getViewport({ scale })

      const context = canvas.getContext('2d')
      if (!context) return

      const dpr = window.devicePixelRatio || 1
      canvas.width = scaledViewport.width * dpr
      canvas.height = scaledViewport.height * dpr
      canvas.style.width = `${scaledViewport.width}px`
      canvas.style.height = `${scaledViewport.height}px`
      context.scale(dpr, dpr)

      textLayerDiv.style.width = `${scaledViewport.width}px`
      textLayerDiv.style.height = `${scaledViewport.height}px`
      // pdfjs TextLayer uses --scale-factor for positioning text spans
      textLayerDiv.style.setProperty('--scale-factor', String(scale))

      const renderTask = page.render({
        canvasContext: context,
        viewport: scaledViewport,
      })

      renderTasks.current.set(pageNum, renderTask)
      await renderTask.promise

      // Render pdfjs text layer (for cursor styling only -- selection is custom)
      textLayerDiv.innerHTML = ''
      const textContent = await page.getTextContent()

      const pdfjs = await import('pdfjs-dist')
      const textLayer = new pdfjs.TextLayer({
        textContentSource: textContent,
        container: textLayerDiv,
        viewport: scaledViewport,
      })
      await textLayer.render()

      // pdfjs setLayerDimensions overwrites width/height with calc(var(--scale-factor)*...)
      // Re-set explicit pixel dimensions so our text layer matches the canvas exactly
      textLayerDiv.style.width = `${scaledViewport.width}px`
      textLayerDiv.style.height = `${scaledViewport.height}px`

      // Build text model for custom selection
      const model = buildPageTextModel(
        textContent.items as Array<{
          str?: string
          transform?: number[]
          width?: number
          height?: number
          hasEOL?: boolean
        }>,
        {
          scale,
          width: scaledViewport.width,
          height: scaledViewport.height,
          viewBox: scaledViewport.viewBox,
          transform: (scaledViewport as unknown as { transform: number[] }).transform,
        },
        pageNum,
      )
      textModels.current.set(pageNum, model)

      setPageStates(prev => {
        const next = new Map(prev)
        next.set(pageNum, { rendered: true, rendering: false })
        return next
      })
      renderingPages.current.delete(pageNum)
    } catch (e: unknown) {
      renderingPages.current.delete(pageNum)
      if (e && typeof e === 'object' && 'name' in e && (e as { name: string }).name === 'RenderingCancelled') return
      console.error(`[PdfViewer] Error rendering page ${pageNum}:`, e)
      setPageStates(prev => {
        const next = new Map(prev)
        next.set(pageNum, { rendered: false, rendering: false })
        return next
      })
    }
  }, [pdfDoc, zoom, fitPage, containerWidth, containerHeight, pageStates])

  // Reset rendered state when zoom/fit changes, and force re-render of
  // visible pages when the viewport size changes.
  const prevContainerWidth = useRef(0)
  const prevContainerHeight = useRef(0)
  const prevZoom = useRef(zoom)
  const prevFitPage = useRef(fitPage)
  useEffect(() => {
    const zoomChanged = zoom !== prevZoom.current
    const fitChanged = fitPage !== prevFitPage.current
    const sizeChanged =
      (containerWidth !== prevContainerWidth.current ||
        containerHeight !== prevContainerHeight.current) &&
      containerWidth > 0 &&
      containerHeight > 0
    prevZoom.current = zoom
    prevFitPage.current = fitPage

    if (!zoomChanged && !fitChanged && !sizeChanged) return

    prevContainerWidth.current = containerWidth
    prevContainerHeight.current = containerHeight

    // Clear all page state so pages re-render at the new scale
    setPageStates(new Map())
    textModels.current.clear()
    renderingPages.current.clear()
    setSelectionRects(new Map())
    renderTasks.current.forEach(task => task.cancel())
    renderTasks.current.clear()

    // The IntersectionObserver will re-fire because it depends on
    // renderPage which depends on pageStates. But as a safety net,
    // also explicitly disconnect + reconnect the observer so it
    // re-evaluates all visible pages.
    observerRef.current?.disconnect()
  }, [zoom, fitPage, containerWidth, containerHeight])

  // IntersectionObserver for virtualized rendering
  useEffect(() => {
    if (!pdfDoc || totalPages === 0) return

    observerRef.current?.disconnect()

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            const pageNum = parseInt(entry.target.getAttribute('data-page') || '0')
            if (pageNum > 0) {
              setCurrentPage(pageNum)
              for (let i = Math.max(1, pageNum - BUFFER_PAGES); i <= Math.min(totalPages, pageNum + BUFFER_PAGES); i++) {
                renderPage(i)
              }
            }
          }
        })
      },
      {
        root: containerRef.current,
        rootMargin: '200px 0px',
        threshold: 0.1,
      }
    )
    observerRef.current = observer

    pageRefs.current.forEach((el) => {
      observer.observe(el)
    })

    return () => observer.disconnect()
  }, [pdfDoc, totalPages, renderPage])

  // ── Custom selection mouse handlers ──────────────────────────────────

  /**
   * Convert client coords to page-relative coords.
   * Returns { pageNum, x, y } or null if not over a page.
   */
  const clientToPage = useCallback((clientX: number, clientY: number): { pageNum: number; x: number; y: number } | null => {
    for (const [pageNum, el] of pageRefs.current) {
      const rect = el.getBoundingClientRect()
      if (clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom) {
        return { pageNum, x: clientX - rect.left, y: clientY - rect.top }
      }
    }
    return null
  }, [])

  /** Update selection highlight rects from current drag state. */
  const updateSelectionDisplay = useCallback(() => {
    if (dragStartPage.current === 0 || dragStartItem.current < 0) {
      setSelectionRects(new Map())
      currentSelectionRef.current = null
      return
    }

    // For now, selection is within a single page
    const pageNum = dragStartPage.current
    const model = textModels.current.get(pageNum)
    if (!model) return

    const range = getSelectionRange(
      model,
      dragStartItem.current,
      dragStartChar.current,
      dragCurrentItem.current,
      dragCurrentChar.current,
    )

    if (range && range.text.trim()) {
      const rects = getHighlightRects(model, range.charRanges)
      setSelectionRects(new Map([[pageNum, rects]]))
      const selData = {
        text: range.text,
        regionKey: `page-${pageNum}`,
        anchorOffset: range.anchorOffset,
      }
      currentSelectionRef.current = selData
      onSelectionChange?.(selData)
    } else {
      setSelectionRects(new Map())
      currentSelectionRef.current = null
      onSelectionChange?.(null)
    }
  }, [onSelectionChange])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const handleMouseDown = (e: MouseEvent) => {
      // Only left button
      if (e.button !== 0) return

      // Clear existing selection
      setSelectionRects(new Map())
      currentSelectionRef.current = null
      onSelectionChange?.(null)

      // Clear native browser selection too
      window.getSelection()?.removeAllRanges()

      const hit = clientToPage(e.clientX, e.clientY)
      if (!hit) return

      const model = textModels.current.get(hit.pageNum)
      if (!model) return

      // Unconstrained hit test -- mouseDown doesn't know which column yet
      const itemIdx = hitTest(model, hit.x, hit.y)
      if (itemIdx < 0) return

      isDragging.current = true
      dragStartPage.current = hit.pageNum
      dragStartItem.current = itemIdx
      dragStartChar.current = charIndexAtX(model.items[itemIdx], hit.x)
      dragStartColumn.current = model.items[itemIdx].column
      dragCurrentPage.current = hit.pageNum
      dragCurrentItem.current = itemIdx
      dragCurrentChar.current = dragStartChar.current

      // Prevent browser text selection
      e.preventDefault()
    }

    const handleDblClick = (e: MouseEvent) => {
      // Double-click: select entire word under cursor
      const hit = clientToPage(e.clientX, e.clientY)
      if (!hit) return

      const model = textModels.current.get(hit.pageNum)
      if (!model) return

      const itemIdx = hitTest(model, hit.x, hit.y)
      if (itemIdx < 0) return

      const item = model.items[itemIdx]
      const charIdx = charIndexAtX(item, hit.x)

      // Find word boundaries within the item's text
      const text = item.str
      let wordStart = charIdx
      let wordEnd = charIdx

      // Walk backward to find word start
      while (wordStart > 0 && /\w/.test(text[wordStart - 1])) wordStart--
      // Walk forward to find word end
      while (wordEnd < text.length && /\w/.test(text[wordEnd])) wordEnd++

      // If no word found (clicked on space/punctuation), select the whole item
      if (wordStart === wordEnd) {
        wordStart = 0
        wordEnd = text.length
      }

      // Set selection to cover the word
      isDragging.current = false
      dragStartPage.current = hit.pageNum
      dragStartItem.current = itemIdx
      dragStartChar.current = wordStart
      dragCurrentPage.current = hit.pageNum
      dragCurrentItem.current = itemIdx
      dragCurrentChar.current = wordEnd

      updateSelectionDisplay()

      // Show context menu
      const selData = currentSelectionRef.current
      if (selData && selData.text.trim()) {
        onContextMenu?.({
          x: e.clientX,
          y: e.clientY,
          regionKey: selData.regionKey,
          selectedText: selData.text,
          anchorOffset: selData.anchorOffset,
        })
      }

      e.preventDefault()
    }

    const handleMouseMove = (e: MouseEvent) => {
      if (!isDragging.current) return
      e.preventDefault()

      const hit = clientToPage(e.clientX, e.clientY)
      if (!hit) return

      // Stay within the same page for now
      if (hit.pageNum !== dragStartPage.current) return

      const model = textModels.current.get(hit.pageNum)
      if (!model) return

      // Constrain drag to the column where the selection started
      const itemIdx = hitTestInColumn(model, hit.x, hit.y, dragStartColumn.current)
      if (itemIdx < 0) return

      dragCurrentPage.current = hit.pageNum
      dragCurrentItem.current = itemIdx
      dragCurrentChar.current = charIndexAtX(model.items[itemIdx], hit.x)

      updateSelectionDisplay()
    }

    const handleMouseUp = (e: MouseEvent) => {
      if (!isDragging.current) return
      isDragging.current = false

      // Finalize selection display
      updateSelectionDisplay()

      // If we have a selection, show context menu
      const selData = currentSelectionRef.current
      if (selData && selData.text.trim()) {
        onContextMenu?.({
          x: e.clientX,
          y: e.clientY,
          regionKey: selData.regionKey,
          selectedText: selData.text,
          anchorOffset: selData.anchorOffset,
        })
      }
    }

    // Also handle mouseup outside the container
    container.addEventListener('mousedown', handleMouseDown)
    container.addEventListener('dblclick', handleDblClick)
    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseup', handleMouseUp)

    return () => {
      container.removeEventListener('mousedown', handleMouseDown)
      container.removeEventListener('dblclick', handleDblClick)
      document.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('mouseup', handleMouseUp)
    }
  }, [clientToPage, updateSelectionDisplay, onSelectionChange, onContextMenu])

  // ── Comment highlight rects ──────────────────────────────────────────

  useEffect(() => {
    if (!commentHighlights || commentHighlights.length === 0) {
      const frame = window.requestAnimationFrame(() => {
        setCommentHighlightRects(new Map())
      })
      return () => window.cancelAnimationFrame(frame)
    }

    const newRects = new Map<number, Array<{ rects: HighlightRect[]; commentId: string; active: boolean }>>()

    for (const highlight of commentHighlights) {
      // Parse page number from regionKey
      const match = highlight.regionKey.match(/^page-(\d+)$/)
      if (!match) continue
      const pageNum = parseInt(match[1])

      const model = textModels.current.get(pageNum)
      if (!model) continue

      const charRanges = findCommentHighlightRanges(
        model,
        highlight.selectedText,
        highlight.anchorOffset,
      )
      if (!charRanges) continue

      const rects = getHighlightRects(model, charRanges)
      if (rects.length === 0) continue

      const entry = {
        rects,
        commentId: highlight.commentId,
        active: highlight.commentId === activeHighlightCommentId,
      }

      const existing = newRects.get(pageNum) || []
      existing.push(entry)
      newRects.set(pageNum, existing)
    }

    const frame = window.requestAnimationFrame(() => {
      setCommentHighlightRects(newRects)
    })
    return () => window.cancelAnimationFrame(frame)
  }, [commentHighlights, activeHighlightCommentId, pageStates]) // re-run when pages render (models become available)

  // Zoom controls
  const handleZoomIn = () => {
    setFitPage(false)
    setZoomIndex(prev => Math.min(prev + 1, ZOOM_LEVELS.length - 1))
  }
  const handleZoomOut = () => {
    setFitPage(false)
    setZoomIndex(prev => Math.max(prev - 1, 0))
  }
  const handleFitPage = () => {
    setFitPage(true)
    setZoomIndex(DEFAULT_ZOOM_INDEX)
  }

  // Page navigation
  const goToPage = (page: number) => {
    const clamped = Math.max(1, Math.min(page, totalPages))
    const pageEl = pageRefs.current.get(clamped)
    pageEl?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full min-h-[400px]">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="size-8 animate-spin text-muted-foreground" />
          <p className="text-sm text-muted-foreground">Loading PDF...</p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex items-center justify-center h-full min-h-[400px]">
        <div className="flex flex-col items-center gap-3">
          <p className="text-sm text-destructive">{error}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full">
      {/* PDF Toolbar */}
      <div className="flex items-center justify-between px-3 py-1.5 bg-background border-b border-border shrink-0">
        <div className="flex items-center gap-1">
          <button
            onClick={() => goToPage(currentPage - 1)}
            disabled={currentPage <= 1}
            className="p-1.5 rounded hover:bg-muted disabled:opacity-30 transition-colors"
            title="Previous page"
          >
            <ChevronLeft className="size-4" />
          </button>
          <span className="text-xs text-muted-foreground tabular-nums min-w-[80px] text-center">
            {currentPage} / {totalPages}
          </span>
          <button
            onClick={() => goToPage(currentPage + 1)}
            disabled={currentPage >= totalPages}
            className="p-1.5 rounded hover:bg-muted disabled:opacity-30 transition-colors"
            title="Next page"
          >
            <ChevronRight className="size-4" />
          </button>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={handleZoomOut}
            disabled={zoomIndex <= 0 && !fitPage}
            className="p-1.5 rounded hover:bg-muted disabled:opacity-30 transition-colors"
            title="Zoom out"
          >
            <ZoomOut className="size-4" />
          </button>
          <span className="text-xs text-muted-foreground tabular-nums min-w-[40px] text-center">
            {fitPage ? 'Fit' : `${Math.round(zoom * 100)}%`}
          </span>
          <button
            onClick={handleZoomIn}
            disabled={zoomIndex >= ZOOM_LEVELS.length - 1}
            className="p-1.5 rounded hover:bg-muted disabled:opacity-30 transition-colors"
            title="Zoom in"
          >
            <ZoomIn className="size-4" />
          </button>
          <button
            onClick={handleFitPage}
            className={`p-1.5 rounded transition-colors ${fitPage ? 'bg-muted' : 'hover:bg-muted'}`}
            title="Fit page"
          >
            <Maximize className="size-4" />
          </button>
        </div>
      </div>

      {/* PDF Pages */}
      <div ref={containerRef} className="flex-1 overflow-auto bg-neutral-700">
        <div className="flex flex-col items-center gap-1 py-2 px-1">
          {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => (
            <div
              key={pageNum}
              data-page={pageNum}
              ref={(el) => {
                if (el) pageRefs.current.set(pageNum, el)
                else pageRefs.current.delete(pageNum)
              }}
              className="relative bg-white shadow-lg"
              style={{ minHeight: '200px' }}
            >
              <canvas
                ref={(el) => {
                  if (el) canvasRefs.current.set(pageNum, el)
                  else canvasRefs.current.delete(pageNum)
                }}
              />
              {/* pdfjs text layer (cursor styling only, not for selection) */}
              <div
                ref={(el) => {
                  if (el) textLayerRefs.current.set(pageNum, el)
                  else textLayerRefs.current.delete(pageNum)
                }}
                className="pdf-text-layer"
              />
              {/* Custom selection highlight overlay */}
              <div className="pdf-highlight-overlay" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 2 }}>
                {/* Selection highlights (blue) */}
                {(selectionRects.get(pageNum) || []).map((rect, i) => (
                  <div
                    key={`sel-${i}`}
                    className="pdf-selection-rect"
                    style={{
                      position: 'absolute',
                      left: rect.left,
                      top: rect.top,
                      width: rect.width,
                      height: rect.height,
                      background: 'rgba(59, 130, 246, 0.3)',
                      borderRadius: 2,
                      pointerEvents: 'none',
                    }}
                  />
                ))}
                {/* Comment highlights (yellow) */}
                {(commentHighlightRects.get(pageNum) || []).map((highlight, hi) =>
                  highlight.rects.map((rect, ri) => (
                    <div
                      key={`comment-${hi}-${ri}`}
                      data-pdf-comment-id={highlight.commentId}
                      style={{
                        position: 'absolute',
                        left: rect.left,
                        top: rect.top,
                        width: rect.width,
                        height: rect.height,
                        background: highlight.active
                          ? 'rgba(250, 204, 21, 0.7)'
                          : 'rgba(250, 204, 21, 0.45)',
                        borderRadius: 2,
                        pointerEvents: 'auto',
                        cursor: 'pointer',
                      }}
                      onClick={() => onCommentHighlightClick?.(highlight.commentId)}
                    />
                  ))
                )}
              </div>
              {/* Page loading placeholder */}
              {!pageStates.get(pageNum)?.rendered && !pageStates.get(pageNum)?.rendering && (
                <div className="absolute inset-0 flex items-center justify-center bg-white">
                  <span className="text-xs text-muted-foreground">Page {pageNum}</span>
                </div>
              )}
              {pageStates.get(pageNum)?.rendering && (
                <div className="absolute inset-0 flex items-center justify-center bg-white/80">
                  <Loader2 className="size-5 animate-spin text-muted-foreground" />
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Text layer styles */}
      <style jsx global>{`
        .pdf-text-layer {
          position: absolute;
          text-align: initial;
          inset: 0;
          overflow: clip;
          opacity: 1;
          line-height: 1;
          -webkit-text-size-adjust: none;
          -moz-text-size-adjust: none;
          text-size-adjust: none;
          forced-color-adjust: none;
          transform-origin: 0 0;
          z-index: 1;
        }
        .pdf-text-layer :is(span, br):not(.markedContent) {
          color: transparent;
          position: absolute;
          white-space: pre;
          cursor: text;
          transform-origin: 0% 0%;
          pointer-events: all;
          /* Disable browser selection -- we handle it ourselves */
          -webkit-user-select: none;
          -moz-user-select: none;
          user-select: none;
        }
        .pdf-text-layer .markedContent {
          /* pdfjs accessibility wrapper -- must NOT be position:absolute
             or it breaks percentage-based positioning of child text spans */
          position: static;
          display: contents;
        }
        .pdf-text-layer br {
          display: none;
        }
      `}</style>
    </div>
  )
}
