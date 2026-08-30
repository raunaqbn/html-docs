'use client'

import { ArrowUpRight, X } from 'lucide-react'
import { useRef, useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { precompileHtml } from '@/lib/actions/precompile'

interface DocPreviewPaneProps {
  title: string
  html: string
  onClose: () => void
  onOpenDocument?: () => void
}

/**
 * Full-height document preview rendered in a sandboxed iframe.
 * Shown as the right pane of the split layout when Docsmith
 * generates a document.
 *
 * The HTML is precompiled server-side (Tailwind classes → inline
 * <style>) before rendering so there's no FOUC from the CDN script
 * loading asynchronously.
 */
export function DocPreviewPane({
  title,
  html,
  onClose,
  onOpenDocument,
}: DocPreviewPaneProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const [compiledHtml, setCompiledHtml] = useState<string | null>(null)
  const [isCompiling, setIsCompiling] = useState(true)

  // Precompile Tailwind classes server-side whenever the HTML changes
  useEffect(() => {
    let cancelled = false
    queueMicrotask(() => {
      if (!cancelled) setIsCompiling(true)
    })

    precompileHtml(html).then((result) => {
      if (!cancelled) {
        setCompiledHtml(result)
        setIsCompiling(false)
      }
    })

    return () => { cancelled = true }
  }, [html])

  const displayHtml = compiledHtml ?? html

  const srcDoc = `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 32px 40px;
      font-family: system-ui, -apple-system, 'Segoe UI', sans-serif;
      color: #1a1a1a;
      line-height: 1.7;
      max-width: 780px;
      margin-left: auto;
      margin-right: auto;
    }
    h1, h2, h3, h4 { line-height: 1.3; margin-top: 1.5em; }
    h1 { font-size: 2em; }
    h2 { font-size: 1.5em; }
    img { max-width: 100%; height: auto; border-radius: 8px; }
    table { border-collapse: collapse; width: 100%; }
    th, td { border: 1px solid #ddd; padding: 8px 12px; text-align: left; }
    th { background: #f5f5f5; font-weight: 600; }
    a { color: #2563eb; }
    pre { background: #f5f5f5; padding: 16px; border-radius: 8px; overflow-x: auto; }
    code { font-size: 0.9em; }
    blockquote { border-left: 3px solid #ddd; margin-left: 0; padding-left: 16px; color: #555; }
  </style>
</head>
<body>${displayHtml}</body>
</html>`

  // Auto-scroll iframe to top when content changes
  useEffect(() => {
    const iframe = iframeRef.current
    if (iframe?.contentWindow) {
      iframe.contentWindow.scrollTo(0, 0)
    }
  }, [displayHtml])

  return (
    <div className="flex flex-col h-full border-l bg-background" style={{ borderColor: 'var(--border)' }}>
      {/* Header */}
      <div className="shrink-0 flex items-center justify-between px-4 py-2.5 border-b bg-muted/30" style={{ borderColor: 'var(--border)' }}>
        <span className="text-sm font-medium truncate pr-4">{title}</span>
        <div className="flex shrink-0 items-center gap-1">
          {onOpenDocument && (
            <button
              type="button"
              onClick={onOpenDocument}
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-foreground px-3 text-xs font-medium text-background transition-colors hover:bg-foreground/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal"
            >
              Open document
              <ArrowUpRight className="size-3.5" />
            </button>
          )}
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-muted transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal"
            title="Close preview"
            aria-label="Close preview"
          >
            <X className="size-4 text-muted-foreground" />
          </button>
        </div>
      </div>

      {/* Document content */}
      <div className="flex-1 min-h-0 relative">
        {isCompiling && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-background">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        )}
        <iframe
          ref={iframeRef}
          title={`Preview: ${title}`}
          className="w-full h-full border-0"
          style={{ opacity: isCompiling ? 0 : 1, transition: 'opacity 0.15s ease-in' }}
          srcDoc={srcDoc}
          sandbox="allow-same-origin"
        />
      </div>
    </div>
  )
}
