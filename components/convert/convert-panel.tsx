'use client'

import { useCallback, useRef, useState } from 'react'
import {
  X,
  ClipboardPaste,
  Loader2,
  FileText,
  Wand2,
  Upload,
} from 'lucide-react'
import { toast } from 'sonner'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Button } from '@/components/ui/button'
import { marked } from 'marked'

interface ConvertPanelProps {
  documentId: string
  onClose: () => void
  /** Insert converted blocks into the document. */
  onInsertBlocks: (blocks: Array<{ tag: string; html: string }>) => Promise<void>
}

/**
 * Side panel for pasting content (markdown, HTML, plain text) and
 * converting it into document blocks. A lightweight inline version
 * of the /convert page.
 */
export function ConvertPanel({
  documentId,
  onClose,
  onInsertBlocks,
}: ConvertPanelProps) {
  const [input, setInput] = useState('')
  const [isConverting, setIsConverting] = useState(false)
  const [previewHtml, setPreviewHtml] = useState<string | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const detectFormat = (text: string): 'html' | 'markdown' | 'plaintext' => {
    if (/<(div|p|h[1-6]|ul|ol|table|section|article|style|html)\b/i.test(text)) return 'html'
    if (/^#{1,6}\s|^\*\s|^-\s|^\d+\.\s|```|\*\*|__|\[.*\]\(.*\)/m.test(text)) return 'markdown'
    return 'plaintext'
  }

  const handleConvert = useCallback(async () => {
    const text = input.trim()
    if (!text) return

    setIsConverting(true)
    setPreviewHtml(null)

    try {
      const format = detectFormat(text)
      let html: string

      if (format === 'html') {
        html = text
      } else if (format === 'markdown') {
        html = await marked.parse(text)
      } else {
        // Plain text → paragraphs
        html = text
          .split(/\n{2,}/)
          .filter((p) => p.trim())
          .map((p) => `<p>${p.trim().replace(/\n/g, '<br>')}</p>`)
          .join('\n')
      }

      setPreviewHtml(html)
    } catch (e) {
      console.error('[convert-panel] convert failed:', e)
      toast.error('Conversion failed.')
    } finally {
      setIsConverting(false)
    }
  }, [input])

  const handleConvertWithAI = useCallback(async () => {
    const text = input.trim()
    if (!text) return

    setIsConverting(true)
    setPreviewHtml(null)

    try {
      const res = await fetch('/api/convert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: text,
          template: 'auto',
        }),
      })

      if (!res.ok) {
        throw new Error(`Conversion failed (${res.status})`)
      }

      // The convert API streams SSE — collect all chunks
      const reader = res.body?.getReader()
      if (!reader) throw new Error('No response body')
      const decoder = new TextDecoder()
      let html = ''
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        const chunk = decoder.decode(value)
        const lines = chunk.split('\n').filter((l) => l.startsWith('data: '))
        for (const line of lines) {
          try {
            const data = JSON.parse(line.slice(6))
            if (data.content) html += data.content
          } catch { /* skip non-JSON lines */ }
        }
      }

      if (html) {
        setPreviewHtml(html)
      } else {
        toast.error('AI returned no content.')
      }
    } catch (e) {
      console.error('[convert-panel] AI convert failed:', e)
      toast.error(e instanceof Error ? e.message : 'AI conversion failed.')
    } finally {
      setIsConverting(false)
    }
  }, [input])

  const handleInsert = useCallback(async () => {
    if (!previewHtml) return
    setIsConverting(true)
    try {
      // Parse the HTML into blocks
      const parser = new DOMParser()
      const doc = parser.parseFromString(previewHtml, 'text/html')
      const blocks: Array<{ tag: string; html: string }> = []
      const allowedTags = new Set(['h1', 'h2', 'h3', 'h4', 'p', 'ul', 'ol', 'li', 'blockquote', 'pre', 'table', 'hr'])

      doc.body.childNodes.forEach((node) => {
        if (node.nodeType === Node.ELEMENT_NODE) {
          const el = node as HTMLElement
          const tag = el.tagName.toLowerCase()
          if (allowedTags.has(tag)) {
            blocks.push({ tag, html: el.innerHTML })
          } else {
            // Wrap unknown tags as paragraphs
            blocks.push({ tag: 'p', html: el.innerHTML || el.textContent || '' })
          }
        } else if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) {
          blocks.push({ tag: 'p', html: node.textContent.trim() })
        }
      })

      if (blocks.length === 0) {
        blocks.push({ tag: 'p', html: previewHtml })
      }

      await onInsertBlocks(blocks)
      toast.success(`Inserted ${blocks.length} block${blocks.length === 1 ? '' : 's'}`)
      setInput('')
      setPreviewHtml(null)
    } catch (e) {
      console.error('[convert-panel] insert failed:', e)
      toast.error('Insert failed.')
    } finally {
      setIsConverting(false)
    }
  }, [previewHtml, onInsertBlocks])

  const handlePaste = useCallback(async () => {
    try {
      const text = await navigator.clipboard.readText()
      if (text) setInput(text)
    } catch {
      toast.error('Could not read clipboard.')
    }
  }, [])

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div
        className="flex items-center justify-between border-b px-4 py-3"
        style={{ borderColor: 'var(--border)' }}
      >
        <h3 className="text-sm font-semibold">Convert & Insert</h3>
        <button
          onClick={onClose}
          className="rounded-md p-1 text-muted-foreground hover:bg-muted/60 hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      </div>

      <ScrollArea className="flex-1">
        <div className="p-4 space-y-4">
          {/* Input area */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium">
                Paste content
              </label>
              <button
                onClick={handlePaste}
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] text-muted-foreground hover:bg-muted/60 hover:text-foreground transition-colors"
              >
                <ClipboardPaste className="size-3" />
                Paste
              </button>
            </div>
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => {
                setInput(e.target.value)
                setPreviewHtml(null)
              }}
              placeholder="Paste HTML, Markdown, or plain text here…"
              rows={8}
              className="w-full resize-none rounded-lg border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-citron-signal/20 focus:border-accent"
              style={{ borderColor: 'var(--border)' }}
              disabled={isConverting}
            />
            <p className="text-[11px] text-muted-foreground">
              Auto-detects HTML, Markdown, and plain text.
            </p>
          </div>

          {/* Action buttons */}
          <div className="flex gap-2">
            <Button
              onClick={handleConvert}
              disabled={!input.trim() || isConverting}
              variant="outline"
              size="sm"
              className="flex-1 gap-1.5"
            >
              {isConverting && !previewHtml ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <FileText className="size-3.5" />
              )}
              Convert
            </Button>
            <Button
              onClick={handleConvertWithAI}
              disabled={!input.trim() || isConverting}
              size="sm"
              className="flex-1 gap-1.5"
            >
              {isConverting && !previewHtml ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Wand2 className="size-3.5" />
              )}
              Beautify with AI
            </Button>
          </div>

          {/* Preview */}
          {previewHtml && (
            <div className="space-y-2">
              <label className="text-sm font-medium">Preview</label>
              <div
                className="rounded-lg border bg-white p-4 text-sm overflow-auto max-h-64"
                style={{ borderColor: 'var(--border)' }}
              >
                <div
                  className="prose prose-sm max-w-none"
                  dangerouslySetInnerHTML={{ __html: previewHtml }}
                />
              </div>
              <Button
                onClick={handleInsert}
                disabled={isConverting}
                className="w-full gap-1.5"
              >
                {isConverting ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Upload className="size-4" />
                )}
                Insert into Document
              </Button>
            </div>
          )}
        </div>
      </ScrollArea>
    </div>
  )
}
