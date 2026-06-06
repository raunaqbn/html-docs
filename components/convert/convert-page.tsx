'use client'

import { useState, useRef, useCallback, useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  FileText,
  ArrowRight,
  Copy,
  Check,
  Download,
  Upload,
  Loader2,
  RefreshCw,
  Wand2,
  FileCode,
  ClipboardPaste,
} from 'lucide-react'
import { BEAUTIFY_TEMPLATES, type BeautifyTemplateId } from '@/lib/beautify-templates'
import { importDocument } from '@/lib/actions/documents'
import { UserMenu } from '@/components/user-menu'
import { MobileNav } from '@/components/mobile-nav'
import { useAuth } from '@/lib/auth-context'

/* ── Types ────────────────────────────────────────────────────────── */

type InputFormat = 'html' | 'markdown' | 'plaintext'
type Transformation = 'beautify' | 'keep' | 'custom'
type OutputFormat = 'html-doc' | 'google-doc' | 'html-download'

/* ── Styling ──────────────────────────────────────────────────────── */

const NAV_LINK =
  'hidden sm:inline-flex rounded-md px-2.5 py-1.5 text-sm font-medium text-accent transition-colors hover:bg-accent/10 hover:text-accent-deep'
const NAV_LINK_ACTIVE =
  'hidden sm:inline-flex rounded-md px-2.5 py-1.5 text-sm font-medium text-accent bg-accent/10 transition-colors hover:text-accent-deep'

/* ── Format detection ─────────────────────────────────────────────── */

function detectFormat(content: string): InputFormat {
  if (!content.trim()) return 'plaintext'
  // HTML: contains tags
  if (/<[a-z][a-z0-9]*\b[^>]*>/i.test(content)) return 'html'
  // Markdown: headers, bold, links, bullets, code blocks
  if (
    /^#{1,6}\s/m.test(content) ||
    /\[.+?\]\(.+?\)/.test(content) ||
    /\*\*.+?\*\*/.test(content) ||
    /^[-*+]\s/m.test(content) ||
    /^```/m.test(content) ||
    /^\d+\.\s/m.test(content)
  )
    return 'markdown'
  return 'plaintext'
}

function formatLabel(f: InputFormat): string {
  switch (f) {
    case 'html':
      return 'HTML'
    case 'markdown':
      return 'Markdown'
    case 'plaintext':
      return 'Plain text'
  }
}

/* ── Component ────────────────────────────────────────────────────── */

export function ConvertPage() {
  const { user } = useAuth()
  const router = useRouter()

  // Input state
  const [content, setContent] = useState('')
  const detectedFormat = detectFormat(content)

  // Options state
  const [transformation, setTransformation] = useState<Transformation>('beautify')
  const [template, setTemplate] = useState<BeautifyTemplateId>('auto')
  const [customPrompt, setCustomPrompt] = useState('')
  const [outputFormat, setOutputFormat] = useState<OutputFormat>('html-doc')

  // Conversion state
  const [converting, setConverting] = useState(false)
  const [resultHtml, setResultHtml] = useState('')
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const abortRef = useRef<AbortController | null>(null)
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const iframeReadyRef = useRef(false)

  // Stream HTML into the iframe via DOM manipulation -- no srcDoc changes,
  // no navigation, no white-flash flicker. The iframe document is written
  // once with a base shell, then body.innerHTML is updated on each chunk.
  useEffect(() => {
    const iframe = iframeRef.current
    if (!iframe) return

    // Reset when content is cleared
    if (!resultHtml) {
      iframeReadyRef.current = false
      return
    }

    // Initialize the iframe document shell once per conversion
    if (!iframeReadyRef.current) {
      try {
        const doc = iframe.contentDocument
        if (!doc) return
        const baseStyles =
          outputFormat === 'google-doc'
            ? 'body{margin:24px 32px;font-family:system-ui,-apple-system,sans-serif;line-height:1.15;color:#1a1a1a;max-width:100%;overflow-x:hidden;word-wrap:break-word}*{max-width:100%;box-sizing:border-box}table{border-collapse:collapse;width:100%}th,td{border:1px solid #ddd;padding:4px 8px;text-align:left}th{background:#f5f5f5;font-weight:600}img{max-width:100%;height:auto}pre,code{overflow-x:auto;white-space:pre-wrap;word-wrap:break-word}'
            : 'body{margin:16px;font-family:system-ui,-apple-system,sans-serif;color:#1a1a1a;}'
        doc.open()
        doc.write(
          `<!doctype html><html><head><meta charset="utf-8"><style>${baseStyles}</style></head><body></body></html>`,
        )
        doc.close()
        iframeReadyRef.current = true
      } catch {
        return
      }
    }

    // Update body content in-place -- no navigation, no flicker
    try {
      const doc = iframe.contentDocument
      if (!doc?.body) return
      doc.body.innerHTML = resultHtml
    } catch {
      // Sandbox restriction fallback -- shouldn't happen with allow-same-origin
    }
  }, [resultHtml, outputFormat])

  const handleConvert = useCallback(async () => {
    if (!content.trim()) return
    setConverting(true)
    setResultHtml('')
    setError('')
    setCopied(false)
    iframeReadyRef.current = false

    const controller = new AbortController()
    abortRef.current = controller

    try {
      const response = await fetch('/api/convert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          content,
          inputFormat: detectedFormat,
          transformation,
          template: transformation === 'beautify' ? template : undefined,
          customPrompt: transformation === 'custom' ? customPrompt : undefined,
          outputFormat,
        }),
      })

      if (!response.ok) {
        const err = await response.json().catch(() => ({ error: 'Conversion failed.' }))
        throw new Error(err.error || `Server error (${response.status})`)
      }

      // Read the SSE stream
      const reader = response.body?.getReader()
      if (!reader) throw new Error('No response body.')

      const decoder = new TextDecoder()
      let accumulated = ''
      let buffer = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() ?? ''

        for (const line of lines) {
          const trimmed = line.trim()
          if (!trimmed || !trimmed.startsWith('data: ')) continue
          try {
            const parsed = JSON.parse(trimmed.slice(6))
            if (parsed.done) break
            if (parsed.content) {
              accumulated += parsed.content
              setResultHtml(accumulated)
            }
          } catch {
            // skip malformed chunks
          }
        }
      }

      // Strip markdown fences if the LLM wrapped the output
      if (accumulated.startsWith('```')) {
        accumulated = accumulated
          .replace(/^```(?:html)?\s*\n?/i, '')
          .replace(/\n?```\s*$/i, '')
        setResultHtml(accumulated)
      }
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
      setError((e as Error).message || 'Conversion failed.')
    } finally {
      setConverting(false)
      abortRef.current = null
    }
  }, [content, detectedFormat, transformation, template, customPrompt, outputFormat])

  const handlePublish = useCallback(async () => {
    if (!resultHtml) return
    if (!user) {
      router.push('/auth/login?redirect=/convert')
      return
    }
    setPublishing(true)
    try {
      const doc = await importDocument(resultHtml, undefined, 'paste')
      router.push(`/documents/${doc.id}`)
    } catch (e) {
      setError((e as Error).message || 'Failed to publish.')
    } finally {
      setPublishing(false)
    }
  }, [resultHtml, user, router])

  const handleCopyClipboard = useCallback(async () => {
    if (!resultHtml) return
    try {
      const blob = new Blob([resultHtml], { type: 'text/html' })
      const plain = resultHtml
        .replace(/<style[\s\S]*?<\/style>/gi, '')
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/g, ' ')
        .replace(/\s+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': blob,
          'text/plain': new Blob([plain], { type: 'text/plain' }),
        }),
      ])
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    } catch {
      // Fallback
      try {
        await navigator.clipboard.writeText(resultHtml)
        setCopied(true)
        setTimeout(() => setCopied(false), 2500)
      } catch {
        setError('Failed to copy to clipboard.')
      }
    }
  }, [resultHtml])

  const handleDownload = useCallback(() => {
    if (!resultHtml) return
    const blob = new Blob([resultHtml], { type: 'text/html;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'converted.html'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }, [resultHtml])

  return (
    <main className="min-h-screen bg-background flex flex-col">
      {/* ── Header ──────────────────────────────────────────────── */}
      <header
        className="sticky top-0 z-40 border-b bg-background/95 shadow-sm backdrop-blur supports-[backdrop-filter]:bg-background/85"
        style={{ borderColor: 'var(--border)' }}
      >
        <div className="mx-auto flex max-w-full items-center justify-between gap-2 px-4 py-3 sm:px-8 sm:py-4">
          <div className="flex items-center gap-2 min-w-0">
            <MobileNav />
            <Link href="/" className="flex min-w-0 items-center gap-2">
              <FileText className="size-5 shrink-0 text-accent" />
              <span className="truncate font-semibold">HTML Docs</span>
            </Link>
          </div>
          <nav className="flex shrink-0 items-center gap-1 sm:gap-4">
            <Link href="/create" className={NAV_LINK}>
              Create
            </Link>
            <Link href="/convert" className={NAV_LINK_ACTIVE} aria-current="page">
              Convert
            </Link>
            <Link href="/artifacts" className={NAV_LINK}>
              Artifacts
            </Link>
            <Link href="/developers" className={NAV_LINK}>
              Developers
            </Link>
            {user ? (
              <>
                <Link href="/documents" className={NAV_LINK}>
                  Library
                </Link>
                <UserMenu />
              </>
            ) : (
              <Link href="/auth/login" className={NAV_LINK}>
                Sign in
              </Link>
            )}
          </nav>
        </div>
      </header>

      {/* ── Page content ────────────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[1400px] px-4 sm:px-8 py-8">
          {/* Title */}
          <div className="mb-8">
            <h1 className="text-2xl font-semibold tracking-tight">Convert</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Paste anything and convert it into a polished document.
            </p>
          </div>

          {/* 3-panel layout */}
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_280px_1fr] gap-6">
            {/* ── Left: Input ──────────────────────────────────── */}
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <label className="text-sm font-medium" htmlFor="convert-input">
                  Input
                </label>
                {content.trim() && (
                  <span className="text-xs text-muted-foreground">
                    Detected: {formatLabel(detectedFormat)}
                  </span>
                )}
              </div>
              <textarea
                id="convert-input"
                className="w-full min-h-[700px] rounded-md border bg-background px-4 py-3 text-sm font-mono leading-relaxed resize-y focus:outline-none focus:ring-2 focus:ring-accent/30 placeholder:text-muted-foreground/50"
                style={{ borderColor: 'var(--border)' }}
                placeholder="Paste your content here — plaintext, HTML, markdown, anything."
                value={content}
                onChange={(e) => setContent(e.target.value)}
                spellCheck={false}
              />
            </div>

            {/* ── Middle: Options ──────────────────────────────── */}
            <div className="flex flex-col gap-6">
              <div className="flex flex-col gap-4">
                <div>
                  <h3 className="text-sm font-medium mb-3">Transformation</h3>
                  <div className="flex flex-col gap-1.5">
                    <TransformOption
                      value="beautify"
                      label="Beautify"
                      desc="AI polishes into a styled document"
                      icon={<Wand2 className="size-3.5" />}
                      selected={transformation === 'beautify'}
                      onSelect={() => setTransformation('beautify')}
                    />
                    <TransformOption
                      value="keep"
                      label="Keep source format"
                      desc="Convert to clean HTML, no redesign"
                      icon={<FileCode className="size-3.5" />}
                      selected={transformation === 'keep'}
                      onSelect={() => setTransformation('keep')}
                    />
                    <TransformOption
                      value="custom"
                      label="Custom prompt"
                      desc="Your own instructions"
                      icon={<ClipboardPaste className="size-3.5" />}
                      selected={transformation === 'custom'}
                      onSelect={() => setTransformation('custom')}
                    />
                  </div>
                </div>

                {/* Template picker (visible when beautify selected) */}
                {transformation === 'beautify' && (
                  <div>
                    <label className="text-xs font-medium text-muted-foreground mb-1.5 block">
                      Template
                    </label>
                    <select
                      className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-accent/30"
                      style={{ borderColor: 'var(--border)' }}
                      value={template}
                      onChange={(e) => setTemplate(e.target.value as BeautifyTemplateId)}
                    >
                      {BEAUTIFY_TEMPLATES.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Custom prompt textarea */}
                {transformation === 'custom' && (
                  <div>
                    <label className="text-xs font-medium text-muted-foreground mb-1.5 block">
                      Instructions
                    </label>
                    <textarea
                      className="w-full min-h-[80px] rounded-md border bg-background px-3 py-2 text-sm resize-y focus:outline-none focus:ring-2 focus:ring-accent/30 placeholder:text-muted-foreground/50"
                      style={{ borderColor: 'var(--border)' }}
                      placeholder='e.g. "Make it a slide deck" or "Summarize as a one-pager"'
                      value={customPrompt}
                      onChange={(e) => setCustomPrompt(e.target.value)}
                    />
                  </div>
                )}
              </div>

              <div>
                <h3 className="text-sm font-medium mb-3">Output format</h3>
                <div className="flex flex-col gap-1.5">
                  <OutputOption
                    value="html-doc"
                    label="HTML Doc"
                    desc="Publish to html-docs.com"
                    icon={<Upload className="size-3.5" />}
                    selected={outputFormat === 'html-doc'}
                    onSelect={() => setOutputFormat('html-doc')}
                  />
                  <OutputOption
                    value="google-doc"
                    label="Google Doc"
                    desc="Copy to clipboard for Google Docs"
                    icon={<Copy className="size-3.5" />}
                    selected={outputFormat === 'google-doc'}
                    onSelect={() => setOutputFormat('google-doc')}
                  />
                  <OutputOption
                    value="html-download"
                    label="HTML file"
                    desc="Download as .html"
                    icon={<Download className="size-3.5" />}
                    selected={outputFormat === 'html-download'}
                    onSelect={() => setOutputFormat('html-download')}
                  />
                </div>
              </div>

              {/* Convert button */}
              <button
                className="w-full rounded-md bg-accent px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-deep disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                disabled={!content.trim() || converting}
                onClick={handleConvert}
              >
                {converting ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    Converting…
                  </>
                ) : (
                  <>
                    <ArrowRight className="size-4" />
                    Convert
                  </>
                )}
              </button>
            </div>

            {/* ── Right: Preview ───────────────────────────────── */}
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Preview</span>
                {resultHtml && !converting && (
                  <button
                    className="text-xs text-muted-foreground hover:text-accent transition-colors flex items-center gap-1"
                    onClick={handleConvert}
                    title="Re-convert"
                  >
                    <RefreshCw className="size-3" />
                    Regenerate
                  </button>
                )}
              </div>

              <div
                className="rounded-md border bg-white overflow-hidden flex flex-col"
                style={{ borderColor: 'var(--border)', minHeight: '700px' }}
              >
                {converting && !resultHtml ? (
                  /* Initial spinner before any content arrives */
                  <div className="flex-1 flex flex-col items-center justify-center gap-3 text-muted-foreground">
                    <div className="size-8 animate-spin rounded-full border-2 border-muted border-t-foreground" />
                    <p className="text-sm">Generating…</p>
                  </div>
                ) : resultHtml ? (
                  /* Streaming / complete preview -- iframe updated via ref, no srcDoc */
                  <div className="relative flex-1 flex flex-col" style={{ minHeight: '700px' }}>
                    <iframe
                      ref={iframeRef}
                      title="Conversion preview"
                      className="w-full flex-1"
                      style={{ minHeight: '700px', border: 'none' }}
                      sandbox="allow-same-origin"
                    />
                    {converting && (
                      /* Subtle streaming indicator overlay */
                      <div className="absolute top-3 right-3 flex items-center gap-2 rounded-full bg-background/90 border px-3 py-1.5 shadow-sm" style={{ borderColor: 'var(--border)' }}>
                        <div className="size-3 animate-spin rounded-full border-[1.5px] border-muted border-t-foreground" />
                        <span className="text-xs text-muted-foreground">Streaming…</span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center gap-2 text-muted-foreground/50 p-8">
                    <FileText className="size-10 stroke-[1.2]" />
                    <p className="text-sm text-center">
                      Your converted document will appear here.
                    </p>
                  </div>
                )}
              </div>

              {/* Error */}
              {error && (
                <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
              )}

              {/* Action buttons */}
              {resultHtml && !converting && (
                <div className="flex gap-2">
                  {outputFormat === 'html-doc' && (
                    <button
                      className="flex-1 rounded-md bg-accent px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-accent-deep disabled:opacity-50 flex items-center justify-center gap-2"
                      onClick={handlePublish}
                      disabled={publishing}
                    >
                      {publishing ? (
                        <>
                          <Loader2 className="size-4 animate-spin" />
                          Publishing…
                        </>
                      ) : (
                        <>
                          <Upload className="size-4" />
                          Publish to HTML Docs
                        </>
                      )}
                    </button>
                  )}
                  {outputFormat === 'google-doc' && (
                    <button
                      className="flex-1 rounded-md bg-accent px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-accent-deep flex items-center justify-center gap-2"
                      onClick={handleCopyClipboard}
                    >
                      {copied ? (
                        <>
                          <Check className="size-4" />
                          Copied!
                        </>
                      ) : (
                        <>
                          <Copy className="size-4" />
                          Copy to clipboard
                        </>
                      )}
                    </button>
                  )}
                  {outputFormat === 'html-download' && (
                    <button
                      className="flex-1 rounded-md bg-accent px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-accent-deep flex items-center justify-center gap-2"
                      onClick={handleDownload}
                    >
                      <Download className="size-4" />
                      Download HTML
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </main>
  )
}

/* ── Sub-components ───────────────────────────────────────────────── */

function TransformOption({
  value,
  label,
  desc,
  icon,
  selected,
  onSelect,
}: {
  value: string
  label: string
  desc: string
  icon: React.ReactNode
  selected: boolean
  onSelect: () => void
}) {
  return (
    <button
      className={`flex items-start gap-2.5 rounded-md border px-3 py-2.5 text-left transition-colors ${
        selected
          ? 'border-accent/40 bg-accent/5'
          : 'border-transparent hover:bg-accent/5'
      }`}
      style={selected ? undefined : { borderColor: 'var(--border)' }}
      onClick={onSelect}
    >
      <div
        className={`mt-0.5 ${
          selected ? 'text-accent' : 'text-muted-foreground'
        }`}
      >
        {icon}
      </div>
      <div>
        <div className="text-sm font-medium">{label}</div>
        <div className="text-xs text-muted-foreground">{desc}</div>
      </div>
    </button>
  )
}

function OutputOption({
  value,
  label,
  desc,
  icon,
  selected,
  onSelect,
}: {
  value: string
  label: string
  desc: string
  icon: React.ReactNode
  selected: boolean
  onSelect: () => void
}) {
  return (
    <button
      className={`flex items-start gap-2.5 rounded-md border px-3 py-2.5 text-left transition-colors ${
        selected
          ? 'border-accent/40 bg-accent/5'
          : 'border-transparent hover:bg-accent/5'
      }`}
      style={selected ? undefined : { borderColor: 'var(--border)' }}
      onClick={onSelect}
    >
      <div
        className={`mt-0.5 ${
          selected ? 'text-accent' : 'text-muted-foreground'
        }`}
      >
        {icon}
      </div>
      <div>
        <div className="text-sm font-medium">{label}</div>
        <div className="text-xs text-muted-foreground">{desc}</div>
      </div>
    </button>
  )
}
