'use client'

import { useState, useRef, useEffect, useMemo } from 'react'
import { X, Check, RotateCcw, Loader2, Send, Wand2, ClipboardPaste } from 'lucide-react'
import { Textarea } from '@/components/ui/textarea'

interface RefinePanelProps {
  regionKey: string
  originalContent: string
  selectedText: string
  instruction: string
  onClose: () => void
  onAccept: (regionKey: string, newContent: string) => void
}

type DiffLine = {
  type: 'same' | 'added' | 'removed'
  text: string
}

function computeTextDiff(original: string, refined: string): DiffLine[] {
  const origLines = stripHtml(original).split('\n')
  const newLines = stripHtml(refined).split('\n')

  const result: DiffLine[] = []

  let oi = 0
  let ni = 0

  while (oi < origLines.length || ni < newLines.length) {
    if (oi >= origLines.length) {
      result.push({ type: 'added', text: newLines[ni] })
      ni++
    } else if (ni >= newLines.length) {
      result.push({ type: 'removed', text: origLines[oi] })
      oi++
    } else if (origLines[oi] === newLines[ni]) {
      result.push({ type: 'same', text: origLines[oi] })
      oi++
      ni++
    } else {
      const futureNew = newLines.indexOf(origLines[oi], ni)
      const futureOrig = origLines.indexOf(newLines[ni], oi)

      if (futureNew !== -1 && (futureOrig === -1 || futureNew - ni <= futureOrig - oi)) {
        while (ni < futureNew) {
          result.push({ type: 'added', text: newLines[ni] })
          ni++
        }
      } else if (futureOrig !== -1) {
        while (oi < futureOrig) {
          result.push({ type: 'removed', text: origLines[oi] })
          oi++
        }
      } else {
        result.push({ type: 'removed', text: origLines[oi] })
        result.push({ type: 'added', text: newLines[ni] })
        oi++
        ni++
      }
    }
  }

  return result
}

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim()
}

export function RefinePanel({
  regionKey,
  originalContent,
  selectedText,
  instruction: initialInstruction,
  onClose,
  onAccept,
}: RefinePanelProps) {
  const [currentInstruction, setCurrentInstruction] = useState(initialInstruction)
  const [isLoading, setIsLoading] = useState(true)
  const [refinedContent, setRefinedContent] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [inputValue, setInputValue] = useState('')
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const hasCalledRef = useRef(false)

  const diff = useMemo(() => {
    if (!refinedContent) return null
    return computeTextDiff(originalContent, refinedContent)
  }, [originalContent, refinedContent])

  const callRefine = async (instr: string) => {
    setIsLoading(true)
    setError(null)
    setRefinedContent(null)
    setCurrentInstruction(instr)

    try {
      const res = await fetch('/api/refine', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          regionContent: originalContent,
          selectedText,
          instruction: instr,
        }),
      })

      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || `Request failed (${res.status})`)
      }

      const data = await res.json()
      setRefinedContent(data.refinedContent)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to refine content.')
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    if (hasCalledRef.current) return
    hasCalledRef.current = true
    callRefine(initialInstruction)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleAccept = () => {
    if (refinedContent) {
      onAccept(regionKey, refinedContent)
      onClose()
    }
  }

  const handleSubmit = () => {
    const val = inputValue.trim()
    if (!val) return
    setInputValue('')
    callRefine(val)
  }

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText()
      if (text) setInputValue(text)
    } catch {
      /* clipboard may not be available */
    }
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b shrink-0" style={{ borderColor: 'var(--border)' }}>
        <div className="flex items-center gap-2">
          <Wand2 className="size-4 text-accent" />
          <h3 className="text-sm font-medium">Refine with AI</h3>
        </div>
        <button
          onClick={onClose}
          className="p-1 rounded hover:bg-secondary transition-colors"
        >
          <X className="size-4 text-muted-foreground" />
        </button>
      </div>

      {/* Instruction display */}
      <div className="px-4 pt-3 pb-2 border-b shrink-0" style={{ borderColor: 'var(--border)' }}>
        {selectedText && (
          <div className="mb-2">
            <p className="text-xs text-muted-foreground line-clamp-2 italic">
              &ldquo;{selectedText}&rdquo;
            </p>
          </div>
        )}
        <p className="text-sm text-foreground">{currentInstruction}</p>
      </div>

      {/* Loading state */}
      {isLoading && (
        <div className="flex-1 flex items-center justify-center py-12">
          <div className="flex flex-col items-center gap-2">
            <Loader2 className="size-5 animate-spin text-accent" />
            <p className="text-sm text-muted-foreground">Refining...</p>
          </div>
        </div>
      )}

      {/* Error state */}
      {error && (
        <div className="px-4 py-3">
          <p className="text-sm text-destructive">{error}</p>
        </div>
      )}

      {/* Diff view */}
      {diff && (
        <div className="flex-1 overflow-y-auto px-4 py-3">
          <p className="text-xs text-muted-foreground mb-2 font-medium">Changes:</p>
          <div className="rounded-md border overflow-hidden text-sm font-mono" style={{ borderColor: 'var(--border)' }}>
            {diff.map((line, i) => (
              <div
                key={i}
                className={`px-3 py-1 whitespace-pre-wrap break-words ${
                  line.type === 'added'
                    ? 'bg-green-500/10 text-green-700 dark:text-green-400'
                    : line.type === 'removed'
                    ? 'bg-red-500/10 text-red-700 dark:text-red-400 line-through'
                    : 'text-foreground/70'
                }`}
              >
                <span className="select-none mr-2 text-muted-foreground/50">
                  {line.type === 'added' ? '+' : line.type === 'removed' ? '−' : ' '}
                </span>
                {line.text || ' '}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Accept / Reject buttons */}
      {refinedContent && (
        <div className="flex items-center gap-2 px-4 py-3 border-t shrink-0" style={{ borderColor: 'var(--border)' }}>
          <button
            onClick={handleAccept}
            className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-md bg-green-600 text-white text-sm font-medium hover:bg-green-700 transition-colors"
          >
            <Check className="size-4" />
            Accept changes
          </button>
          <button
            onClick={onClose}
            className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-md border text-sm text-destructive hover:bg-destructive/10 transition-colors"
            style={{ borderColor: 'var(--border)' }}
          >
            <X className="size-4" />
            Discard
          </button>
        </div>
      )}

      {/* Always-visible input — refine again, paste content, or convert */}
      <div className="px-4 py-3 border-t shrink-0" style={{ borderColor: 'var(--border)' }}>
        <div
          className="flex items-end gap-2 rounded-lg border bg-background px-3 py-2"
          style={{ borderColor: 'var(--border)' }}
        >
          <textarea
            ref={inputRef}
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                handleSubmit()
              }
            }}
            placeholder="Refine again, or paste content to convert…"
            rows={1}
            className="flex-1 resize-none bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            style={{ maxHeight: '100px' }}
            onInput={(e) => {
              const target = e.target as HTMLTextAreaElement
              target.style.height = 'auto'
              target.style.height = Math.min(target.scrollHeight, 100) + 'px'
            }}
            disabled={isLoading}
          />
          <button
            onClick={handlePaste}
            className="shrink-0 rounded p-1 text-muted-foreground hover:bg-muted/60 hover:text-foreground transition-colors"
            title="Paste from clipboard"
          >
            <ClipboardPaste className="size-3.5" />
          </button>
          <button
            onClick={handleSubmit}
            disabled={!inputValue.trim() || isLoading}
            className="shrink-0 rounded p-1 text-muted-foreground hover:bg-muted/60 hover:text-foreground transition-colors disabled:opacity-30"
            title="Refine"
          >
            <Send className="size-3.5" />
          </button>
        </div>
      </div>
    </div>
  )
}
