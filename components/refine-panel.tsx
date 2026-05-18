'use client'

import { useState, useRef, useEffect, useMemo } from 'react'
import { X, Check, RotateCcw, Loader2, Send, Wand2 } from 'lucide-react'
import { Textarea } from '@/components/ui/textarea'

interface RefinePanelProps {
  regionKey: string
  originalContent: string
  selectedText: string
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

  // Simple line-by-line diff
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
      // Look ahead to find if this line exists later
      const futureNew = newLines.indexOf(origLines[oi], ni)
      const futureOrig = origLines.indexOf(newLines[ni], oi)

      if (futureNew !== -1 && (futureOrig === -1 || futureNew - ni <= futureOrig - oi)) {
        // Lines were added before the current original line
        while (ni < futureNew) {
          result.push({ type: 'added', text: newLines[ni] })
          ni++
        }
      } else if (futureOrig !== -1) {
        // Lines were removed before the current new line
        while (oi < futureOrig) {
          result.push({ type: 'removed', text: origLines[oi] })
          oi++
        }
      } else {
        // Line was changed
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
  onClose,
  onAccept,
}: RefinePanelProps) {
  const [instruction, setInstruction] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [refinedContent, setRefinedContent] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    textareaRef.current?.focus()
  }, [])

  const diff = useMemo(() => {
    if (!refinedContent) return null
    return computeTextDiff(originalContent, refinedContent)
  }, [originalContent, refinedContent])

  const handleSubmit = async () => {
    if (!instruction.trim()) return
    setIsLoading(true)
    setError(null)
    setRefinedContent(null)

    try {
      const res = await fetch('/api/refine', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          regionContent: originalContent,
          selectedText,
          instruction: instruction.trim(),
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

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      handleSubmit()
    }
  }

  const handleAccept = () => {
    if (refinedContent) {
      onAccept(regionKey, refinedContent)
      onClose()
    }
  }

  const handleRetry = () => {
    setRefinedContent(null)
    setError(null)
    textareaRef.current?.focus()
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

      {/* Selected text preview */}
      {selectedText && (
        <div className="px-4 pt-3 pb-2 border-b shrink-0" style={{ borderColor: 'var(--border)' }}>
          <p className="text-xs text-muted-foreground mb-1">Selected text:</p>
          <p className="text-sm italic text-foreground/80 line-clamp-3">
            &ldquo;{selectedText}&rdquo;
          </p>
        </div>
      )}

      {/* Input area (shown when no result yet) */}
      {!refinedContent && (
        <div className="px-4 pt-3 pb-3 border-b shrink-0" style={{ borderColor: 'var(--border)' }}>
          <Textarea
            ref={textareaRef}
            placeholder="How should this be refined? e.g. &quot;Make it more concise&quot;, &quot;Fix grammar&quot;, &quot;Make it more professional&quot;..."
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={isLoading}
            className="min-h-[80px] resize-none text-sm"
          />
          <div className="flex items-center justify-between mt-2">
            <span className="text-xs text-muted-foreground">⌘+Enter to submit</span>
            <button
              onClick={handleSubmit}
              disabled={!instruction.trim() || isLoading}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-foreground text-background text-sm hover:bg-foreground/90 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {isLoading ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  <span>Refining…</span>
                </>
              ) : (
                <>
                  <Send className="size-3.5" />
                  <span>Refine</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Error state */}
      {error && (
        <div className="px-4 py-3">
          <p className="text-sm text-destructive">{error}</p>
          <button
            onClick={handleRetry}
            className="mt-2 text-sm text-accent hover:underline"
          >
            Try again
          </button>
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
                {line.text || ' '}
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
            onClick={handleRetry}
            className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-md border text-sm hover:bg-secondary transition-colors"
            style={{ borderColor: 'var(--border)' }}
          >
            <RotateCcw className="size-4" />
            Retry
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
    </div>
  )
}
