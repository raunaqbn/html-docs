'use client'

import { useEffect, useRef, useState, useCallback } from 'react'
import { Loader2, ZoomIn, ZoomOut, ChevronLeft, ChevronRight, Maximize } from 'lucide-react'
import { getPdfUrl } from '@/lib/actions/documents'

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
  const [fitWidth, setFitWidth] = useState(true)
  const [containerWidth, setContainerWidth] = useState(0)
  const [pageStates, setPageStates] = useState<Map<number, PageState>>(new Map())
  
  const containerRef = useRef<HTMLDivElement>(null)
  const pageRefs = useRef<Map<number, HTMLDivElement>>(new Map())
  const canvasRefs = useRef<Map<number, HTMLCanvasElement>>(new Map())
  const textLayerRefs = useRef<Map<number, HTMLDivElement>>(new Map())
  const renderTasks = useRef<Map<number, { cancel: () => void }>>(new Map())
  const observerRef = useRef<IntersectionObserver | null>(null)

  const zoom = ZOOM_LEVELS[zoomIndex]

  // Load pdfjs and the document
  useEffect(() => {
    let cancelled = false

    async function loadPdf() {
      try {
        setLoading(true)
        setError(null)

        // Get signed URL
        const result = await getPdfUrl(documentId)
        if (!result.ok) {
          setError(result.error)
          setLoading(false)
          return
        }
        if (cancelled) return

        // Dynamically import pdfjs-dist
        const pdfjs = await import('pdfjs-dist')
        
        // Set up worker
        pdfjs.GlobalWorkerOptions.workerSrc = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`

        // Load the document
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

  // Observe container width for fit-width zoom
  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setContainerWidth(entry.contentRect.width)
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

    // Skip if already rendering or rendered
    const state = pageStates.get(pageNum)
    if (state?.rendering || state?.rendered) return

    setPageStates(prev => {
      const next = new Map(prev)
      next.set(pageNum, { rendered: false, rendering: true })
      return next
    })

    // Cancel any existing render task for this page
    renderTasks.current.get(pageNum)?.cancel()

    try {
      const page: PDFPageProxy = await pdfDoc.getPage(pageNum)
      
      // Calculate scale
      const viewport = page.getViewport({ scale: 1 })
      let scale = zoom
      if (fitWidth && containerWidth > 0) {
        // Fit to container width with minimal padding
        const availableWidth = containerWidth - 16 // 8px padding on each side
        scale = availableWidth / viewport.width
      } else if (!fitWidth) {
        // Manual zoom mode — scale is just the zoom level
        scale = zoom
      }

      const scaledViewport = page.getViewport({ scale })
      
      // Set up canvas
      const context = canvas.getContext('2d')
      if (!context) return

      // Use devicePixelRatio for crisp rendering
      const dpr = window.devicePixelRatio || 1
      canvas.width = scaledViewport.width * dpr
      canvas.height = scaledViewport.height * dpr
      canvas.style.width = `${scaledViewport.width}px`
      canvas.style.height = `${scaledViewport.height}px`
      context.scale(dpr, dpr)

      // Set text layer dimensions
      textLayerDiv.style.width = `${scaledViewport.width}px`
      textLayerDiv.style.height = `${scaledViewport.height}px`

      // Render the page to canvas
      const renderTask = page.render({
        canvasContext: context,
        viewport: scaledViewport,
      })

      renderTasks.current.set(pageNum, renderTask)
      await renderTask.promise

      // Render text layer for selection
      textLayerDiv.innerHTML = ''
      const textContent = await page.getTextContent()

      const pdfjs = await import('pdfjs-dist')
      // Use the TextLayer API
      const textLayer = new pdfjs.TextLayer({
        textContentSource: textContent,
        container: textLayerDiv,
        viewport: scaledViewport,
      })
      await textLayer.render()

      // Apply comment highlights to text layer spans
      if (commentHighlights) {
        applyHighlights(textLayerDiv, pageNum, commentHighlights, onCommentHighlightClick, activeHighlightCommentId)
      }

      setPageStates(prev => {
        const next = new Map(prev)
        next.set(pageNum, { rendered: true, rendering: false })
        return next
      })
    } catch (e: unknown) {
      if (e && typeof e === 'object' && 'name' in e && (e as { name: string }).name === 'RenderingCancelled') return
      console.error(`[PdfViewer] Error rendering page ${pageNum}:`, e)
      setPageStates(prev => {
        const next = new Map(prev)
        next.set(pageNum, { rendered: false, rendering: false })
        return next
      })
    }
  }, [pdfDoc, zoom, fitWidth, containerWidth, commentHighlights, onCommentHighlightClick, activeHighlightCommentId, pageStates])

  // Reset rendered state when zoom changes
  useEffect(() => {
    setPageStates(new Map())
    // Cancel all current render tasks
    renderTasks.current.forEach(task => task.cancel())
    renderTasks.current.clear()
  }, [zoom, fitWidth, containerWidth])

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
              // Update current page indicator
              setCurrentPage(pageNum)
              // Render this page and buffer pages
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

    // Observe all page containers
    pageRefs.current.forEach((el) => {
      observer.observe(el)
    })

    return () => observer.disconnect()
  }, [pdfDoc, totalPages, renderPage])

  // Handle text selection for comments and Docsmith context
  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    // Helper: find the page number from a DOM node by walking up to [data-page]
    const pageNumFromNode = (node: Node | null): number => {
      let el: HTMLElement | null = node instanceof HTMLElement ? node : node?.parentElement ?? null
      while (el && el !== container) {
        const attr = el.getAttribute('data-page')
        if (attr) return parseInt(attr, 10) || 0
        el = el.parentElement
      }
      return 0
    }

    // Helper: compute offset within the text layer for the selection start
    const computeOffset = (range: Range, pageNum: number): number => {
      const textLayer = textLayerRefs.current.get(pageNum)
      if (!textLayer) return 0
      let offset = 0
      const walker = document.createTreeWalker(textLayer, NodeFilter.SHOW_TEXT)
      let node: Node | null
      while ((node = walker.nextNode())) {
        if (node === range.startContainer) {
          offset += range.startOffset
          break
        }
        offset += (node.textContent?.length || 0)
      }
      return offset
    }

    // Helper: extract selection data if valid
    const getSelectionData = () => {
      const selection = window.getSelection()
      if (!selection || selection.isCollapsed || !selection.rangeCount) return null
      
      const range = selection.getRangeAt(0)
      const text = selection.toString().trim()
      if (!text) return null

      const pageNum = pageNumFromNode(range.startContainer)
      if (pageNum <= 0) return null

      const offset = computeOffset(range, pageNum)
      return { text, regionKey: `page-${pageNum}`, anchorOffset: offset }
    }

    // Feed selection changes to Docsmith chat panel
    const handleSelectionChange = () => {
      if (!onSelectionChange) return
      const data = getSelectionData()
      onSelectionChange(data)
    }

    // On mouseup, if there's a text selection, show the context menu
    // (comment button + Docsmith "ask about this" option)
    const handleMouseUp = (e: MouseEvent) => {
      // Small delay to let the selection finalize
      setTimeout(() => {
        const data = getSelectionData()
        if (!data) return

        // Fire selection change for Docsmith
        onSelectionChange?.(data)

        // Fire context menu for comment/refine buttons
        onContextMenu?.({
          x: e.clientX,
          y: e.clientY,
          regionKey: data.regionKey,
          selectedText: data.text,
          anchorOffset: data.anchorOffset,
        })
      }, 10)
    }

    // Clear selection state when clicking without selecting
    const handleMouseDown = () => {
      onSelectionChange?.(null)
    }

    document.addEventListener('selectionchange', handleSelectionChange)
    container.addEventListener('mouseup', handleMouseUp)
    container.addEventListener('mousedown', handleMouseDown)
    return () => {
      document.removeEventListener('selectionchange', handleSelectionChange)
      container.removeEventListener('mouseup', handleMouseUp)
      container.removeEventListener('mousedown', handleMouseDown)
    }
  }, [onSelectionChange, onContextMenu])

  // Re-apply comment highlights when they change (new comment added,
  // active comment changed, etc.). Runs across all rendered pages.
  useEffect(() => {
    if (!pdfDoc) return

    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
      const textLayerDiv = textLayerRefs.current.get(pageNum)
      if (!textLayerDiv) continue

      // Clear existing highlights without cloning nodes (preserves pdfjs layout)
      textLayerDiv.querySelectorAll('.pdf-comment-highlight').forEach((el) => {
        el.classList.remove('pdf-comment-highlight', 'active')
      })

      // Apply fresh highlights
      if (commentHighlights && commentHighlights.length > 0) {
        applyHighlights(textLayerDiv, pageNum, commentHighlights, onCommentHighlightClick, activeHighlightCommentId)
      }
    }
  }, [commentHighlights, activeHighlightCommentId, onCommentHighlightClick, pdfDoc, totalPages])

  // Zoom controls
  const handleZoomIn = () => {
    setFitWidth(false)
    setZoomIndex(prev => Math.min(prev + 1, ZOOM_LEVELS.length - 1))
  }
  const handleZoomOut = () => {
    setFitWidth(false)
    setZoomIndex(prev => Math.max(prev - 1, 0))
  }
  const handleFitWidth = () => {
    setFitWidth(true)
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
            disabled={zoomIndex <= 0 && !fitWidth}
            className="p-1.5 rounded hover:bg-muted disabled:opacity-30 transition-colors"
            title="Zoom out"
          >
            <ZoomOut className="size-4" />
          </button>
          <span className="text-xs text-muted-foreground tabular-nums min-w-[40px] text-center">
            {fitWidth ? 'Fit' : `${Math.round(zoom * 100)}%`}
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
            onClick={handleFitWidth}
            className={`p-1.5 rounded transition-colors ${fitWidth ? 'bg-muted' : 'hover:bg-muted'}`}
            title="Fit width"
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
              style={{ 
                minHeight: '200px',
                // Width is set dynamically by the canvas
              }}
            >
              <canvas
                ref={(el) => {
                  if (el) canvasRefs.current.set(pageNum, el)
                  else canvasRefs.current.delete(pageNum)
                }}
              />
              <div
                ref={(el) => {
                  if (el) textLayerRefs.current.set(pageNum, el)
                  else textLayerRefs.current.delete(pageNum)
                }}
                className="pdf-text-layer"
              />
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

      {/* Text layer styles -- matches pdfjs official .textLayer CSS */}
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
          z-index: 0;
        }
        .pdf-text-layer :is(span, br) {
          color: transparent;
          position: absolute;
          white-space: pre;
          cursor: text;
          transform-origin: 0% 0%;
          pointer-events: all;
        }
        .pdf-text-layer br {
          display: none;
        }
        .pdf-text-layer span::selection {
          background: rgba(59, 130, 246, 0.3);
          color: transparent;
        }
        .pdf-text-layer span::-moz-selection {
          background: rgba(59, 130, 246, 0.3);
          color: transparent;
        }
        .pdf-text-layer .pdf-comment-highlight {
          background: rgba(250, 204, 21, 0.45) !important;
          border-radius: 2px;
          cursor: pointer;
        }
        .pdf-text-layer .pdf-comment-highlight.active {
          background: rgba(250, 204, 21, 0.7) !important;
        }
      `}</style>
    </div>
  )
}

/**
 * Apply comment highlight styling to text layer spans.
 * Finds spans whose text overlaps with comment selectedText and adds
 * highlight classes. Uses data attributes to prevent stacking click
 * listeners on re-apply.
 */
function applyHighlights(
  textLayerDiv: HTMLDivElement,
  pageNum: number,
  highlights: Array<{ regionKey: string; selectedText: string; commentId: string }>,
  onClick?: (commentId: string) => void,
  activeId?: string | null,
) {
  const pageHighlights = highlights.filter(h => h.regionKey === `page-${pageNum}`)
  if (pageHighlights.length === 0) return

  const spans = textLayerDiv.querySelectorAll('span')
  const allText = Array.from(spans).map(s => s.textContent || '').join('')

  for (const highlight of pageHighlights) {
    const idx = allText.indexOf(highlight.selectedText)
    if (idx === -1) continue

    // Find which spans contain the highlighted text
    let pos = 0
    for (const span of spans) {
      const spanText = span.textContent || ''
      const spanEnd = pos + spanText.length

      if (spanEnd > idx && pos < idx + highlight.selectedText.length) {
        span.classList.add('pdf-comment-highlight')
        if (highlight.commentId === activeId) {
          span.classList.add('active')
        }
        // Only bind click once per span
        if (onClick && !span.hasAttribute('data-highlight-bound')) {
          span.setAttribute('data-highlight-bound', '1')
          span.addEventListener('click', (e) => {
            // Find the current comment id from the span's highlight state
            const commentId = highlight.commentId
            onClick(commentId)
          })
        }
      }

      pos = spanEnd
    }
  }
}
