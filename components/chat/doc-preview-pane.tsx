'use client'

import { X, ExternalLink } from 'lucide-react'
import { useRef, useEffect } from 'react'

interface DocPreviewPaneProps {
  title: string
  html: string
  onClose: () => void
}

/**
 * Full-height document preview rendered in a sandboxed iframe.
 * Shown as the right pane of the split layout when Docsmith
 * generates a document.
 */
export function DocPreviewPane({ title, html, onClose }: DocPreviewPaneProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null)

  // Build a complete standalone page for the iframe.
  // Include the Tailwind CDN script so Tailwind utility classes render
  // correctly — the AI sometimes uses them despite being told not to.
  // The CDN script processes the classes at runtime inside the iframe.
  const srcDoc = `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <script src="https://cdn.tailwindcss.com"><\/script>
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
<body>${html}</body>
</html>`

  // Auto-scroll iframe to top when content changes
  useEffect(() => {
    const iframe = iframeRef.current
    if (iframe?.contentWindow) {
      iframe.contentWindow.scrollTo(0, 0)
    }
  }, [html])

  return (
    <div className="flex flex-col h-full border-l bg-background" style={{ borderColor: 'var(--border)' }}>
      {/* Header */}
      <div className="shrink-0 flex items-center justify-between px-4 py-2.5 border-b bg-muted/30" style={{ borderColor: 'var(--border)' }}>
        <span className="text-sm font-medium truncate pr-4">{title}</span>
        <button
          onClick={onClose}
          className="p-1.5 rounded-lg hover:bg-muted transition-colors cursor-pointer shrink-0"
          title="Close preview"
        >
          <X className="size-4 text-muted-foreground" />
        </button>
      </div>

      {/* Document content */}
      <div className="flex-1 min-h-0">
        <iframe
          ref={iframeRef}
          title={`Preview: ${title}`}
          className="w-full h-full border-0"
          srcDoc={srcDoc}
          sandbox="allow-same-origin allow-scripts"
        />
      </div>
    </div>
  )
}
