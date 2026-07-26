'use client'

import { useEffect, useMemo, useState } from 'react'

export interface HtmlBlockDialogProps {
  mode: 'insert' | 'edit'
  initialHtml?: string
  onCancel: () => void
  onSubmit: (html: string) => Promise<void>
}

const SVG_EXAMPLE = `<svg viewBox="0 0 720 240" role="img" aria-label="Three connected ideas" style="display:block;width:100%;height:auto">
  <defs>
    <linearGradient id="card-fill" x1="0" x2="1">
      <stop offset="0" stop-color="#fff7ed" />
      <stop offset="1" stop-color="#ffedd5" />
    </linearGradient>
    <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 0 L 10 5 L 0 10 z" fill="#c2410c" />
    </marker>
  </defs>
  <rect x="20" y="45" width="190" height="130" rx="20" fill="url(#card-fill)" stroke="#fdba74" />
  <rect x="265" y="45" width="190" height="130" rx="20" fill="#f0fdf4" stroke="#86efac" />
  <rect x="510" y="45" width="190" height="130" rx="20" fill="#eff6ff" stroke="#93c5fd" />
  <path d="M210 110 H255 M455 110 H500" fill="none" stroke="#c2410c" stroke-width="3" marker-end="url(#arrow)" />
  <g font-family="ui-sans-serif, system-ui" text-anchor="middle">
    <text x="115" y="105" font-size="19" font-weight="700" fill="#9a3412">Idea</text>
    <text x="115" y="132" font-size="13" fill="#7c2d12">Start with context</text>
    <text x="360" y="105" font-size="19" font-weight="700" fill="#166534">Shape</text>
    <text x="360" y="132" font-size="13" fill="#14532d">Make it visual</text>
    <text x="605" y="105" font-size="19" font-weight="700" fill="#1e40af">Share</text>
    <text x="605" y="132" font-size="13" fill="#1e3a8a">Keep editing</text>
  </g>
</svg>`

function previewDocument(html: string): string {
  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="color-scheme" content="light" />
  <style>
    * { box-sizing: border-box; }
    html, body { margin: 0; min-height: 100%; }
    body {
      padding: 20px;
      color: #1c1917;
      background:
        linear-gradient(45deg, #f5f5f4 25%, transparent 25%),
        linear-gradient(-45deg, #f5f5f4 25%, transparent 25%),
        linear-gradient(45deg, transparent 75%, #f5f5f4 75%),
        linear-gradient(-45deg, transparent 75%, #f5f5f4 75%);
      background-size: 20px 20px;
      background-position: 0 0, 0 10px, 10px -10px, -10px 0;
      font-family: ui-sans-serif, system-ui, sans-serif;
    }
    img, svg, video, canvas { max-width: 100%; }
  </style>
</head>
<body>${html}</body>
</html>`
}

export function HtmlBlockDialog({
  mode,
  initialHtml = '',
  onCancel,
  onSubmit,
}: HtmlBlockDialogProps) {
  const [html, setHtml] = useState(initialHtml)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const preview = useMemo(() => previewDocument(html), [html])

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isSaving) {
        event.preventDefault()
        onCancel()
      }
    }
    document.addEventListener('keydown', handleKey, true)
    return () => document.removeEventListener('keydown', handleKey, true)
  }, [isSaving, onCancel])

  const submit = async () => {
    if (!html.trim() || isSaving) return
    setIsSaving(true)
    setError(null)
    try {
      await onSubmit(html)
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : 'Could not save the HTML block.',
      )
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isSaving) onCancel()
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="html-block-dialog-title"
        className="flex max-h-[min(820px,calc(100vh-2rem))] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-border bg-card text-foreground shadow-2xl"
      >
        <header className="border-b border-border px-5 py-4">
          <h2 id="html-block-dialog-title" className="text-base font-semibold">
            {mode === 'edit' ? 'Edit HTML / SVG' : 'Insert HTML / SVG'}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Add a self-contained visual or layout. Inline styles and SVG are preserved.
          </p>
        </header>

        <div className="grid min-h-0 flex-1 md:grid-cols-2">
          <div className="flex min-h-[280px] flex-col border-b border-border md:border-r md:border-b-0">
            <div className="flex items-center justify-between px-4 py-2">
              <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Source
              </span>
              {!html.trim() && (
                <button
                  type="button"
                  onClick={() => setHtml(SVG_EXAMPLE)}
                  className="rounded-md px-2 py-1 text-xs font-medium text-accent hover:bg-accent/10"
                >
                  Use SVG example
                </button>
              )}
            </div>
            <textarea
              autoFocus
              value={html}
              onChange={(event) => setHtml(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                  event.preventDefault()
                  void submit()
                }
              }}
              spellCheck={false}
              placeholder={'<svg viewBox="0 0 640 240">…</svg>\n\n<!-- or any nested HTML layout -->'}
              className="min-h-[240px] flex-1 resize-none border-0 bg-background p-4 font-mono text-[13px] leading-5 text-foreground outline-none"
            />
          </div>

          <div className="flex min-h-[280px] flex-col bg-muted/30">
            <div className="px-4 py-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Preview
            </div>
            <iframe
              title="HTML block preview"
              sandbox=""
              referrerPolicy="no-referrer"
              srcDoc={preview}
              className="min-h-[240px] flex-1 border-0 bg-white"
            />
          </div>
        </div>

        <footer className="flex flex-col gap-3 border-t border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">
              Scripts, event handlers, frames, and nested editor markers are removed when saved.
            </p>
            {error && <p className="mt-1 text-sm text-destructive">{error}</p>}
          </div>
          <div className="flex shrink-0 justify-end gap-2">
            <button
              type="button"
              disabled={isSaving}
              onClick={onCancel}
              className="rounded-md border border-border px-4 py-2 text-sm font-medium hover:bg-muted disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!html.trim() || isSaving}
              onClick={() => void submit()}
              className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-foreground hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSaving
                ? 'Saving…'
                : mode === 'edit'
                  ? 'Update block'
                  : 'Insert block'}
            </button>
          </div>
        </footer>
      </section>
    </div>
  )
}
