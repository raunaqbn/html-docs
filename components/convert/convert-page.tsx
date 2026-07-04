'use client'

import { useState, useRef, useCallback, useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  FileText,
  ArrowRight,
  ArrowLeft,
  Copy,
  Check,
  Download,
  Upload,
  Loader2,
  RefreshCw,
  Wand2,
  FileCode,
  ClipboardPaste,
  X,
  Table,
  LayoutGrid,
  Square,
  FileDown,
} from 'lucide-react'
import { marked } from 'marked'
import { BEAUTIFY_TEMPLATES, type BeautifyTemplateId } from '@/lib/beautify-templates'
import {
  importDocument,
  getSignedPdfUploadUrl,
  extractPdfText,
} from '@/lib/actions/documents'
import { AppNav } from '@/components/app-nav'
import { useAuth } from '@/lib/auth-context'
import {
  parseOfficeFile,
  isOfficeFile,
  getAcceptString,
  type ParseResult,
} from '@/lib/office-parser'
import { extractRichPaste, type ClipboardSource } from '@/lib/clipboard-import'
import { buildPdfFromHtml } from '@/lib/export/convert-pdf'

/* ── Types ────────────────────────────────────────────────────────── */

type InputFormat = 'html' | 'markdown' | 'plaintext'
type InputMode = 'paste' | 'file'
type Transformation = 'beautify' | 'keep' | 'custom' | 'native'
type OutputFormat = 'html-doc' | 'google-doc' | 'html-download' | 'pdf-download'
// Two-step flow: compose on the input step, then a dedicated preview step
// that streams the conversion in real time (with stop/back controls).
type Step = 'input' | 'preview'

/* ── Native (no-AI) HTML builder ──────────────────────────────────── */

function escapeHtmlNative(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

const NATIVE_BASE_STYLE =
  'body{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;line-height:1.6;max-width:960px;margin:0 auto;padding:24px;color:#1a1a1a}img{max-width:100%;height:auto}table{border-collapse:collapse}th,td{border:1px solid #ddd;padding:6px 10px}pre,code{font-family:ui-monospace,Menlo,monospace}'

function buildNativeHtml(content: string, fmt: InputFormat): string {
  if (fmt === 'html') {
    if (/<html[\s>]/i.test(content) || /<body[\s>]/i.test(content)) return content
    return `<!doctype html><html><head><meta charset="utf-8"><style>${NATIVE_BASE_STYLE}</style></head><body>${content}</body></html>`
  }
  let inner: string
  if (fmt === 'markdown') {
    inner = marked.parse(content, { async: false }) as string
  } else {
    inner = content
      .split(/\n{2,}/)
      .map((p) => `<p>${escapeHtmlNative(p).replace(/\n/g, '<br>')}</p>`)
      .join('\n')
  }
  return `<!doctype html><html><head><meta charset="utf-8"><style>${NATIVE_BASE_STYLE}</style></head><body>${inner}</body></html>`
}

/* ── Format detection ─────────────────────────────────────────────── */

function detectFormat(content: string): InputFormat {
  if (!content.trim()) return 'plaintext'
  if (/<[a-z][a-z0-9]*\b[^>]*>/i.test(content)) return 'html'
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

/* ── File format icons ────────────────────────────────────────────── */

function FormatIcon({ format }: { format: string }) {
  const colors: Record<string, string> = {
    docx: '#2b7cff',
    xlsx: '#22c55e',
    pptx: '#f97316',
  }
  const icons: Record<string, React.ReactNode> = {
    docx: <FileText className="size-4" />,
    xlsx: <Table className="size-4" />,
    pptx: <LayoutGrid className="size-4" />,
  }
  return (
    <span style={{ color: colors[format] || 'currentColor' }}>
      {icons[format] || <FileText className="size-4" />}
    </span>
  )
}

/* ── Component ────────────────────────────────────────────────────── */

export function ConvertPage() {
  const { user } = useAuth()
  const router = useRouter()

  // Input state
  const [inputMode, setInputMode] = useState<InputMode>('paste')
  const [content, setContent] = useState('')
  const detectedFormat = detectFormat(content)
  const [sourceTitle, setSourceTitle] = useState<string | undefined>(undefined)

  // File state (Office files)
  const [parsedFile, setParsedFile] = useState<ParseResult | null>(null)
  const [fileName, setFileName] = useState('')
  const [parsing, setParsing] = useState(false)
  const [parseError, setParseError] = useState('')
  const [dragOver, setDragOver] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Rich paste state
  const [richSource, setRichSource] = useState<ClipboardSource | null>(null)

  // Options state
  const [transformation, setTransformation] = useState<Transformation>('beautify')
  const [template, setTemplate] = useState<BeautifyTemplateId>('auto')
  const [customPrompt, setCustomPrompt] = useState('')
  const [outputFormat, setOutputFormat] = useState<OutputFormat>('html-doc')

  // Conversion state
  const [step, setStep] = useState<Step>('input')
  const [converting, setConverting] = useState(false)
  const [resultHtml, setResultHtml] = useState('')
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [pdfRendering, setPdfRendering] = useState(false)
  const abortRef = useRef<AbortController | null>(null)
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const iframeReadyRef = useRef(false)

  // ── Iframe streaming ───────────────────────────────────────────
  useEffect(() => {
    const iframe = iframeRef.current
    if (!iframe) return

    if (!resultHtml) {
      iframeReadyRef.current = false
      return
    }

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

    try {
      const doc = iframe.contentDocument
      if (!doc?.body) return
      doc.body.innerHTML = resultHtml
    } catch {
      // sandbox fallback
    }
  }, [resultHtml, outputFormat])

  // ── Office file handling ───────────────────────────────────────

  const handleOfficeFile = useCallback(async (file: File) => {
    if (!isOfficeFile(file)) {
      setParseError('Unsupported file type. Drop a .docx, .xlsx, or .pptx file.')
      return
    }

    setParsing(true)
    setParseError('')
    setParsedFile(null)
    setFileName(file.name)
    setInputMode('file')

    try {
      const result = await parseOfficeFile(file)
      setParsedFile(result)
      setContent(result.content)
      setSourceTitle(result.title)
      setParseError('')
    } catch (e) {
      setParseError((e as Error).message || 'Failed to parse file.')
      setParsedFile(null)
    } finally {
      setParsing(false)
    }
  }, [])

  const clearFile = useCallback(() => {
    setParsedFile(null)
    setFileName('')
    setParseError('')
    setContent('')
    setSourceTitle(undefined)
    setInputMode('paste')
    setRichSource(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }, [])

  // ── Rich paste handler (Google Docs, Notion, Word) ──

  const handleTextareaPaste = useCallback(
    (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
      const result = extractRichPaste(e.nativeEvent.clipboardData!)
      if (result.isRichContent) {
        e.preventDefault()
        setContent(result.html)
        setRichSource(result.source)
      } else {
        setRichSource(null)
      }
    },
    [],
  )

  // ── PDF handling (signed upload + server-side text extraction) ──

  const isPdfFile = (file: File) =>
    file.type === 'application/pdf' || /\.pdf$/i.test(file.name)

  const handlePdfFile = useCallback(
    async (file: File) => {
      if (!user) {
        router.push('/auth/login?redirect=/convert')
        return
      }
      const baseName = file.name.replace(/\.[^.]+$/, '')
      setError('')
      setParseError('')
      setParsedFile(null)
      setFileName(file.name)
      setInputMode('file')
      setParsing(true)
      try {
        const signed = await getSignedPdfUploadUrl(file.name)
        if (!signed.ok) throw new Error(signed.error)
        const put = await fetch(signed.signedUrl, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/pdf' },
          body: file,
        })
        if (!put.ok) throw new Error('Upload failed. Please try again.')
        const res = await extractPdfText(signed.path)
        if (!res.ok) throw new Error(res.error)
        // Extracted text lands in the paste textarea, same as a text drop.
        setContent(res.text)
        setSourceTitle(res.title || baseName)
        setInputMode('paste')
      } catch (e) {
        setParseError((e as Error).message || 'Could not read that PDF.')
      } finally {
        setParsing(false)
      }
    },
    [user, router],
  )

  // ── Legacy file handling (PDF + text, on paste-mode textarea) ──

  const handleLegacyFile = useCallback(
    async (file: File) => {
      // Check if it's an Office file -- redirect to the Office handler
      if (isOfficeFile(file)) {
        handleOfficeFile(file)
        return
      }

      if (isPdfFile(file)) {
        handlePdfFile(file)
        return
      }

      setError('')
      const baseName = file.name.replace(/\.[^.]+$/, '')

      const textLike =
        /\.(html?|txt|md|markdown)$/i.test(file.name) || /^text\//.test(file.type)
      if (!textLike) {
        setError('Unsupported file type. Use the Upload tab for .docx, .xlsx, .pptx, or .pdf.')
        return
      }
      try {
        const text = await file.text()
        setContent(text)
        setSourceTitle(baseName)
      } catch {
        setError('Could not read that file.')
      }
    },
    [handleOfficeFile, handlePdfFile],
  )

  // ── Drop zone handlers ─────────────────────────────────────────

  // The Upload tab takes Office files (parsed locally) and PDFs
  // (uploaded + text-extracted server-side).
  const handleUploadFile = useCallback(
    (file: File) => {
      if (isPdfFile(file)) handlePdfFile(file)
      else handleOfficeFile(file)
    },
    [handlePdfFile, handleOfficeFile],
  )

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      setDragOver(false)
      const file = e.dataTransfer.files[0]
      if (file) handleUploadFile(file)
    },
    [handleUploadFile],
  )

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(true)
  }, [])

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(false)
  }, [])

  const handleFileInput = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0]
      if (file) handleUploadFile(file)
    },
    [handleUploadFile],
  )

  // ── Convert ────────────────────────────────────────────────────

  const handleConvert = useCallback(async () => {
    const inputContent = parsedFile ? parsedFile.content : content
    if (!inputContent.trim()) return
    setError('')
    setCopied(false)

    setStep('preview')

    // Native HTML: no LLM. Build the doc locally and preview it directly.
    if (transformation === 'native') {
      iframeReadyRef.current = false
      setResultHtml(buildNativeHtml(inputContent, parsedFile ? 'html' : detectedFormat))
      return
    }

    setConverting(true)
    setResultHtml('')
    iframeReadyRef.current = false

    const controller = new AbortController()
    abortRef.current = controller

    try {
      const response = await fetch('/api/convert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          content: inputContent,
          inputFormat: parsedFile ? parsedFile.inputFormat : detectedFormat,
          transformation,
          template: transformation === 'beautify' ? template : undefined,
          customPrompt: transformation === 'custom' ? customPrompt : undefined,
          outputFormat,
          sourceHint: parsedFile?.format === 'pptx' ? 'presentation' : undefined,
        }),
      })

      if (!response.ok) {
        const err = await response.json().catch(() => ({ error: 'Conversion failed.' }))
        throw new Error(err.error || `Server error (${response.status})`)
      }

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
            // skip malformed
          }
        }
      }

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
  }, [content, parsedFile, detectedFormat, transformation, template, customPrompt, outputFormat])

  // Stop mid-stream: abort the request but stay on the preview step with
  // whatever has streamed so far.
  const handleStop = useCallback(() => {
    abortRef.current?.abort()
  }, [])

  // Back to the input step; aborts an in-flight conversion. Input state is
  // untouched so the user can tweak and re-convert.
  const handleBack = useCallback(() => {
    abortRef.current?.abort()
    setStep('input')
  }, [])

  const handlePublish = useCallback(async () => {
    if (!resultHtml) return
    if (!user) {
      router.push('/auth/login?redirect=/convert')
      return
    }
    setPublishing(true)
    try {
      const doc = await importDocument(
        resultHtml,
        sourceTitle,
        transformation === 'native' ? 'upload' : 'paste',
      )
      router.push(`/documents/${doc.id}`)
    } catch (e) {
      setError((e as Error).message || 'Failed to publish.')
    } finally {
      setPublishing(false)
    }
  }, [resultHtml, user, router, sourceTitle, transformation])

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

  // PDF download — same Chromium + print-CSS pipeline as the in-doc
  // "Export PDF", fed the converted HTML directly (no saved doc needed).
  const handleDownloadPdf = useCallback(async () => {
    if (!resultHtml || pdfRendering) return
    setPdfRendering(true)
    setError('')
    try {
      const result = await buildPdfFromHtml(resultHtml, sourceTitle)
      if ('error' in result) throw new Error(result.error)
      const byteChars = atob(result.base64)
      const bytes = new Uint8Array(byteChars.length)
      for (let i = 0; i < byteChars.length; i++) {
        bytes[i] = byteChars.charCodeAt(i)
      }
      const blob = new Blob([bytes], { type: 'application/pdf' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = result.filename
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch (e) {
      setError((e as Error).message || 'Could not render the PDF.')
    } finally {
      setPdfRendering(false)
    }
  }, [resultHtml, pdfRendering, sourceTitle])

  const hasContent = parsedFile ? !!parsedFile.content : !!content.trim()

  return (
    <main className="min-h-screen bg-background flex flex-col">
      {/* ── Header ──────────────────────────────────────────────── */}
      <AppNav active="convert" />

      {/* ── Page content ────────────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto">
        {step === 'input' && (
        <div className="mx-auto max-w-3xl px-4 sm:px-8 py-8">
          {/* Title */}
          <div className="mb-6">
            <p className="eyebrow mb-2">Tools</p>
            <h1 className="font-serif text-2xl sm:text-[26px] font-semibold tracking-tight">
              Convert anything into a page
            </h1>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Paste content or drop a file. Get a polished, editable document.
            </p>
          </div>

          {/* Input */}
            <div className="flex flex-col gap-4">
              {/* Input mode tabs */}
              <div className="flex items-center gap-4">
                <div className="flex items-center rounded-md border p-0.5" style={{ borderColor: 'var(--border)' }}>
                  <button
                    className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                      inputMode === 'paste'
                        ? 'bg-accent-soft text-foreground'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                    onClick={() => { if (!parsedFile) setInputMode('paste') }}
                  >
                    Paste
                  </button>
                  <button
                    className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                      inputMode === 'file'
                        ? 'bg-accent-soft text-foreground'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                    onClick={() => setInputMode('file')}
                  >
                    Upload file
                  </button>
                </div>
                {inputMode === 'paste' && content.trim() && (
                  <span className="text-xs text-muted-foreground font-mono">
                    {formatLabel(detectedFormat)}
                  </span>
                )}
                {parsedFile && (
                  <div className="flex items-center gap-2 text-xs">
                    <FormatIcon format={parsedFile.format} />
                    <span className="font-mono text-muted-foreground truncate max-w-[180px]">
                      {fileName}
                    </span>
                    <button
                      onClick={clearFile}
                      className="text-muted-foreground hover:text-foreground transition-colors"
                      title="Remove file"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {/* File drop zone (Upload tab, no file yet) */}
              {inputMode === 'file' && !parsedFile && !parsing && !parseError && (
                <label
                  className={`flex flex-col items-center justify-center gap-4 rounded-xl border-[1.5px] border-dashed cursor-pointer transition-all duration-150 ${
                    dragOver
                      ? 'border-accent bg-accent-soft scale-[1.003]'
                      : 'border-border hover:border-accent/40'
                  }`}
                  style={{ minHeight: '220px' }}
                  onDrop={handleDrop}
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={`${getAcceptString()},.pdf,application/pdf`}
                    onChange={handleFileInput}
                    className="hidden"
                  />
                  <div
                    className="flex items-center justify-center size-14 rounded-full border"
                    style={{ borderColor: 'var(--border)', background: 'var(--background)' }}
                  >
                    <Upload className="size-6 text-accent" />
                  </div>
                  <div className="text-center">
                    <p className="text-sm font-medium">
                      Drop a file here, or{' '}
                      <span className="text-accent underline underline-offset-2">browse</span>
                    </p>
                    <p className="mt-2 font-mono text-xs text-muted-foreground/60">
                      .docx &middot; .xlsx &middot; .pptx &mdash; processed locally &middot; .pdf &mdash; text extracted securely
                    </p>
                  </div>
                </label>
              )}

              {/* Parsing spinner */}
              {parsing && (
                <div
                  className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed text-muted-foreground"
                  style={{ minHeight: '220px', borderColor: 'var(--border)' }}
                >
                  <Loader2 className="size-6 animate-spin text-accent" />
                  <p className="text-sm font-mono">Parsing {fileName}...</p>
                </div>
              )}

              {/* Parse error */}
              {parseError && !parsing && (
                <div
                  className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed"
                  style={{ minHeight: '220px', borderColor: 'var(--border)' }}
                >
                  <p className="text-sm text-red-600 dark:text-red-400">{parseError}</p>
                  <button
                    onClick={clearFile}
                    className="text-xs text-accent hover:underline"
                  >
                    Try another file
                  </button>
                </div>
              )}

              {/* Paste textarea (paste mode, or showing extracted Office content) */}
              {(inputMode === 'paste' || (parsedFile && !parsing)) && !parseError && (
                <div className="relative">
                  <textarea
                    id="convert-input"
                    className="w-full rounded-lg border bg-background px-4 py-3 text-sm font-mono leading-relaxed resize-y focus:outline-none focus:ring-2 focus:ring-citron-signal/20 placeholder:text-muted-foreground/40"
                    style={{ borderColor: 'var(--border)', minHeight: '200px', maxHeight: '40vh' }}
                    placeholder="Paste your content here — plaintext, HTML, markdown, anything. Or drop a .html / .txt / .md / .pdf file."
                    value={content}
                    onChange={(e) => {
                      if (!parsedFile) {
                        setContent(e.target.value)
                        if (richSource) setRichSource(null)
                      }
                    }}
                    onPaste={!parsedFile ? handleTextareaPaste : undefined}
                    readOnly={!!parsedFile}
                    spellCheck={false}
                    onDragOver={
                      inputMode === 'paste'
                        ? (e) => { e.preventDefault() }
                        : undefined
                    }
                    onDrop={
                      inputMode === 'paste'
                        ? (e) => {
                            e.preventDefault()
                            const f = e.dataTransfer.files?.[0]
                            if (f) handleLegacyFile(f)
                          }
                        : undefined
                    }
                  />
                  {richSource && (
                    <div className="absolute right-3 top-3 flex items-center gap-2 rounded-lg bg-accent-soft px-2.5 py-1 text-xs font-medium text-foreground">
                      <span>
                        {richSource === 'google-docs' ? 'Google Docs' : richSource === 'notion' ? 'Notion' : richSource === 'word' ? 'Word' : 'Rich content'} detected
                      </span>
                      <button
                        onClick={() => {
                          const tmp = document.createElement('div')
                          tmp.innerHTML = content
                          setContent(tmp.textContent || tmp.innerText || '')
                          setRichSource(null)
                        }}
                        className="text-muted-foreground hover:text-foreground underline underline-offset-2"
                      >
                        Use plain text
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

          {/* Options + run — a single band below the input, not a competing column */}
          <div
            className="mt-5 flex flex-col gap-5 rounded-xl border bg-card p-4 sm:p-5"
            style={{ borderColor: 'var(--border)' }}
          >
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <h3 className="text-xs font-medium uppercase tracking-wider text-muted-foreground mb-2">
                    Transformation
                  </h3>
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
                      value="native"
                      label="Native HTML doc"
                      desc="Import as-is into an editable doc — no AI"
                      icon={<FileCode className="size-3.5" />}
                      selected={transformation === 'native'}
                      onSelect={() => setTransformation('native')}
                    />
                    <TransformOption
                      value="keep"
                      label="Keep source format"
                      desc="AI cleans to tidy HTML, no redesign"
                      icon={<RefreshCw className="size-3.5" />}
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

                <div>
                  <h3 className="text-xs font-medium uppercase tracking-wider text-muted-foreground mb-2">
                    Output format
                  </h3>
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
                  <OutputOption
                    value="pdf-download"
                    label="PDF"
                    desc="Download as .pdf"
                    icon={<FileDown className="size-3.5" />}
                    selected={outputFormat === 'pdf-download'}
                    onSelect={() => setOutputFormat('pdf-download')}
                  />
                  </div>
                </div>
              </div>

              {transformation === 'beautify' && (
                <div>
                  <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground mb-2 block">
                    Template
                  </label>
                  <select
                    className="w-full rounded-lg border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-citron-signal/20"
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

              {transformation === 'custom' && (
                <div>
                  <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground mb-2 block">
                    Instructions
                  </label>
                  <textarea
                    className="w-full min-h-[64px] rounded-lg border bg-background px-3 py-2 text-sm resize-y focus:outline-none focus:ring-2 focus:ring-citron-signal/20 placeholder:text-muted-foreground/40"
                    style={{ borderColor: 'var(--border)' }}
                    placeholder='e.g. "Make it a slide deck" or "Summarize as a one-pager"'
                    value={customPrompt}
                    onChange={(e) => setCustomPrompt(e.target.value)}
                  />
                </div>
              )}

              {/* Convert button */}
              <button
                className="w-full rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-deep disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                disabled={!hasContent || converting}
                onClick={handleConvert}
              >
                {converting ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    Converting...
                  </>
                ) : (
                  <>
                    <ArrowRight className="size-4" />
                    Convert
                  </>
                )}
              </button>
          </div>

          {error && (
            <p className="mt-4 text-sm text-red-600 dark:text-red-400">{error}</p>
          )}
        </div>
        )}

        {/* ── Preview step — shown as soon as Convert is clicked ──── */}
        {step === 'preview' && (
          <div className="mx-auto flex max-w-4xl flex-col px-4 sm:px-8 py-6">
            {/* Header row: back, status, actions */}
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <button
                onClick={handleBack}
                className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
              >
                <ArrowLeft className="size-4" />
                Back
              </button>

              <div className="flex flex-wrap items-center gap-2">
                {converting ? (
                  <>
                    <span className="flex items-center gap-2 text-xs font-mono text-muted-foreground">
                      <span className="size-3 animate-spin rounded-full border-[1.5px] border-muted border-t-foreground" />
                      Converting...
                    </span>
                    <button
                      onClick={handleStop}
                      className="flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-red-400 hover:text-red-600"
                    >
                      <Square className="size-3 fill-current" />
                      Stop
                    </button>
                  </>
                ) : resultHtml ? (
                  <>
                    <button
                      className="flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-accent hover:bg-accent-soft hover:text-accent"
                      onClick={handleConvert}
                      title="Generate another visual style of the same content"
                    >
                      <RefreshCw className="size-3.5" />
                      Regenerate style
                    </button>
                    {outputFormat === 'html-doc' && (
                      <button
                        className="flex items-center gap-1.5 rounded-full bg-accent px-3.5 py-1.5 text-xs font-medium text-accent-foreground transition-colors hover:bg-accent-deep disabled:opacity-40"
                        onClick={handlePublish}
                        disabled={publishing}
                      >
                        {publishing ? (
                          <>
                            <Loader2 className="size-3.5 animate-spin" />
                            Publishing...
                          </>
                        ) : (
                          <>
                            <Upload className="size-3.5" />
                            Publish to HTML Docs
                          </>
                        )}
                      </button>
                    )}
                    {outputFormat === 'google-doc' && (
                      <button
                        className="flex items-center gap-1.5 rounded-full bg-accent px-3.5 py-1.5 text-xs font-medium text-accent-foreground transition-colors hover:bg-accent-deep"
                        onClick={handleCopyClipboard}
                      >
                        {copied ? (
                          <>
                            <Check className="size-3.5" />
                            Copied!
                          </>
                        ) : (
                          <>
                            <Copy className="size-3.5" />
                            Copy to clipboard
                          </>
                        )}
                      </button>
                    )}
                    {outputFormat === 'html-download' && (
                      <button
                        className="flex items-center gap-1.5 rounded-full bg-accent px-3.5 py-1.5 text-xs font-medium text-accent-foreground transition-colors hover:bg-accent-deep"
                        onClick={handleDownload}
                      >
                        <Download className="size-3.5" />
                        Download HTML
                      </button>
                    )}
                    {outputFormat === 'pdf-download' && (
                      <button
                        className="flex items-center gap-1.5 rounded-full bg-accent px-3.5 py-1.5 text-xs font-medium text-accent-foreground transition-colors hover:bg-accent-deep disabled:opacity-40"
                        onClick={handleDownloadPdf}
                        disabled={pdfRendering}
                      >
                        {pdfRendering ? (
                          <>
                            <Loader2 className="size-3.5 animate-spin" />
                            Rendering PDF...
                          </>
                        ) : (
                          <>
                            <FileDown className="size-3.5" />
                            Download PDF
                          </>
                        )}
                      </button>
                    )}
                  </>
                ) : null}
              </div>
            </div>

            {/* Preview canvas */}
            <div
              className="rounded-lg border bg-white overflow-hidden flex flex-col"
              style={{ borderColor: 'var(--border)', minHeight: '75vh' }}
            >
              {resultHtml ? (
                <iframe
                  ref={iframeRef}
                  title="Conversion preview"
                  className="w-full flex-1"
                  style={{ minHeight: '75vh', border: 'none' }}
                  sandbox="allow-same-origin"
                />
              ) : converting ? (
                <div className="flex-1 flex flex-col items-center justify-center gap-3 text-muted-foreground">
                  <div className="size-6 animate-spin rounded-full border-[1.5px] border-muted border-t-foreground" />
                  <p className="text-xs font-mono">Generating...</p>
                </div>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center gap-3 text-muted-foreground/60 p-8">
                  <FileText className="size-8 stroke-[1.2]" />
                  <p className="text-sm">
                    {error ? 'Conversion failed.' : 'Conversion stopped before any output.'}
                  </p>
                  <button
                    onClick={handleBack}
                    className="text-xs text-accent hover:underline"
                  >
                    Go back and try again
                  </button>
                </div>
              )}
            </div>

            {error && (
              <p className="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p>
            )}
          </div>
        )}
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
      className={`flex items-start gap-2.5 rounded-lg border px-3 py-2 text-left transition-all duration-150 ${
        selected
          ? 'border-accent bg-accent-soft'
          : 'border-transparent hover:bg-muted/50'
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
        <div className="text-sm font-medium leading-tight">{label}</div>
        <div className="text-[11px] text-muted-foreground leading-tight mt-0.5">{desc}</div>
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
      className={`flex items-start gap-2.5 rounded-lg border px-3 py-2 text-left transition-all duration-150 ${
        selected
          ? 'border-accent bg-accent-soft'
          : 'border-transparent hover:bg-muted/50'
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
        <div className="text-sm font-medium leading-tight">{label}</div>
        <div className="text-[11px] text-muted-foreground leading-tight mt-0.5">{desc}</div>
      </div>
    </button>
  )
}
