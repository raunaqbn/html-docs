'use client'

/**
 * Source picker popup for the Docsmith chat panel.
 *
 * Triggered when the user types `@` in the chat textarea. Shows two
 * context-attachment options:
 *   • @Document — search + select another html-docs document
 *   • @URL — paste a URL to fetch and attach
 *
 * After selection, the parent adds the source to its attachedSources
 * state and renders a context pill.
 */

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  FileText,
  Link as LinkIcon,
  Search,
  ArrowLeft,
  Loader2,
  Hash,
} from 'lucide-react'
import { searchUserDocuments, getDocumentPreview, type DocumentSummary } from '@/lib/actions/sources'
import { getSectionHeadings, getSectionContent, type SectionHeading } from '@/lib/actions/sections'

export type AttachedSource =
  | { type: 'document'; documentId: string; title: string; preview?: string }
  | { type: 'url'; url: string; title?: string; preview?: string }
  | { type: 'section'; heading: string; content: string }

type PickerMode = 'menu' | 'document' | 'url' | 'section'

interface SourcePickerProps {
  /** Exclude the current document from the picker */
  currentDocumentId: string
  onSelect: (source: AttachedSource) => void
  onClose: () => void
  /** Start directly in a specific sub-view (used by AttachmentMenu). */
  initialMode?: 'document' | 'url' | 'section'
  /** Called when the user clicks Back from a sub-view. If provided,
   *  replaces the default "go to menu" behaviour with a custom handler
   *  (e.g. return to the AttachmentMenu list). */
  onBack?: () => void
}

export function SourcePicker({
  currentDocumentId,
  onSelect,
  onClose,
  initialMode,
  onBack,
}: SourcePickerProps) {
  const [mode, setMode] = useState<PickerMode>(initialMode || 'menu')
  const containerRef = useRef<HTMLDivElement>(null)

  const handleBack = useCallback(() => {
    if (onBack) {
      onBack()
    } else {
      setMode('menu')
    }
  }, [onBack])

  // Close on outside clicks (skip when embedded in a Popover via initialMode)
  useEffect(() => {
    if (initialMode) return // Popover handles this
    const handler = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        onClose()
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [onClose, initialMode])

  // Close on Escape (skip when embedded in a Popover via initialMode)
  useEffect(() => {
    if (initialMode) return // Popover handles this
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [onClose, initialMode])

  return (
    <div
      ref={containerRef}
      className={initialMode ? '' : 'absolute bottom-full left-0 right-0 mb-1 z-20 rounded-lg border border-border bg-popover shadow-lg overflow-hidden'}
    >
      {mode === 'menu' && !initialMode && (
        <MenuView
          onSelectType={(type) => setMode(type)}
          onClose={onClose}
        />
      )}
      {mode === 'document' && (
        <DocumentSearchView
          currentDocumentId={currentDocumentId}
          onSelect={async (doc) => {
            // Fetch preview asynchronously; don't block selection
            const preview = await getDocumentPreview(doc.id).catch(() => '')
            onSelect({ type: 'document', documentId: doc.id, title: doc.title, preview })
          }}
          onBack={handleBack}
        />
      )}
      {mode === 'url' && (
        <UrlInputView
          onSelect={(url) => {
            onSelect({ type: 'url', url })
          }}
          onBack={handleBack}
        />
      )}
      {mode === 'section' && (
        <SectionPickerView
          documentId={currentDocumentId}
          onSelect={(heading, content) => {
            onSelect({ type: 'section', heading, content })
          }}
          onBack={handleBack}
        />
      )}
    </div>
  )
}

// ── Menu View ───────────────────────────────────────────────────────

function MenuView({
  onSelectType,
  onClose,
}: {
  onSelectType: (type: 'document' | 'url' | 'section') => void
  onClose: () => void
}) {
  const [focusIdx, setFocusIdx] = useState(0)
  const items = useMemo(
    () => [
      { type: 'document' as const, label: 'Document', icon: FileText, desc: 'Attach another document as context' },
      { type: 'section' as const, label: 'Section', icon: Hash, desc: 'Attach a section from this document' },
      { type: 'url' as const, label: 'URL', icon: LinkIcon, desc: 'Fetch a web page as context' },
    ],
    [],
  )

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setFocusIdx((i) => Math.min(i + 1, items.length - 1))
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setFocusIdx((i) => Math.max(i - 1, 0))
      } else if (e.key === 'Enter') {
        e.preventDefault()
        onSelectType(items[focusIdx].type)
      } else if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      }
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [focusIdx, items, onSelectType, onClose])

  return (
    <div className="py-1">
      <div className="px-3 py-1.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
        Attach context
      </div>
      {items.map((item, i) => (
        <button
          key={item.type}
          onClick={() => onSelectType(item.type)}
          className={`w-full flex items-center gap-2.5 px-3 py-2 text-left text-sm transition-colors cursor-pointer ${
            i === focusIdx ? 'bg-accent/10 text-foreground' : 'text-foreground/80 hover:bg-muted/60'
          }`}
        >
          <item.icon className="size-4 text-muted-foreground shrink-0" />
          <div className="min-w-0">
            <div className="font-medium text-xs">{item.label}</div>
            <div className="text-[10px] text-muted-foreground">{item.desc}</div>
          </div>
        </button>
      ))}
    </div>
  )
}

// ── Document Search View ────────────────────────────────────────────

function DocumentSearchView({
  currentDocumentId,
  onSelect,
  onBack,
}: {
  currentDocumentId: string
  onSelect: (doc: DocumentSummary) => void
  onBack: () => void
}) {
  const [query, setQuery] = useState('')
  const [docs, setDocs] = useState<DocumentSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [focusIdx, setFocusIdx] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  // Fetch docs on mount and when query changes (debounced)
  useEffect(() => {
    let cancelled = false
    const timer = setTimeout(async () => {
      setLoading(true)
      const results = await searchUserDocuments(query)
      if (!cancelled) {
        // Exclude the current document
        setDocs(results.filter((d) => d.id !== currentDocumentId))
        setLoading(false)
        setFocusIdx(0)
      }
    }, query ? 200 : 0) // Debounce typed queries, load immediately on mount

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [query, currentDocumentId])

  // Focus the search input on mount
  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setFocusIdx((i) => Math.min(i + 1, docs.length - 1))
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setFocusIdx((i) => Math.max(i - 1, 0))
      } else if (e.key === 'Enter' && docs.length > 0) {
        e.preventDefault()
        onSelect(docs[focusIdx])
      } else if (e.key === 'Escape' || (e.key === 'Backspace' && !query)) {
        e.preventDefault()
        onBack()
      }
    },
    [docs, focusIdx, onSelect, onBack, query],
  )

  return (
    <div>
      <div className="flex items-center gap-2 px-3 py-2 border-b border-border">
        <button
          onClick={onBack}
          className="text-muted-foreground hover:text-foreground shrink-0 cursor-pointer"
        >
          <ArrowLeft className="size-3.5" />
        </button>
        <Search className="size-3.5 text-muted-foreground shrink-0" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Search your documents…"
          className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
      </div>
      <div className="max-h-48 overflow-y-auto py-1">
        {loading ? (
          <div className="flex items-center justify-center py-4">
            <Loader2 className="size-4 animate-spin text-muted-foreground" />
          </div>
        ) : docs.length === 0 ? (
          <div className="px-3 py-4 text-xs text-muted-foreground text-center">
            {query ? 'No documents found.' : 'No other documents yet.'}
          </div>
        ) : (
          docs.map((doc, i) => (
            <button
              key={doc.id}
              onClick={() => onSelect(doc)}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-left transition-colors cursor-pointer ${
                i === focusIdx ? 'bg-accent/10' : 'hover:bg-muted/60'
              }`}
            >
              <FileText className="size-3.5 text-muted-foreground shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium truncate">
                  {doc.title || 'Untitled'}
                </div>
                <div className="text-[10px] text-muted-foreground">
                  {formatRelativeDate(doc.updated_at)}
                </div>
              </div>
            </button>
          ))
        )}
      </div>
    </div>
  )
}

// ── URL Input View ──────────────────────────────────────────────────

function UrlInputView({
  onSelect,
  onBack,
}: {
  onSelect: (url: string) => void
  onBack: () => void
}) {
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const handleSubmit = useCallback(() => {
    const trimmed = url.trim()
    if (!trimmed) return

    // Auto-add https:// if missing
    let final = trimmed
    if (!/^https?:\/\//i.test(final)) {
      final = 'https://' + final
    }

    try {
      new URL(final)
    } catch {
      setError('Enter a valid URL.')
      return
    }

    onSelect(final)
  }, [url, onSelect])

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault()
        handleSubmit()
      } else if (e.key === 'Escape' || (e.key === 'Backspace' && !url)) {
        e.preventDefault()
        onBack()
      }
    },
    [handleSubmit, onBack, url],
  )

  return (
    <div>
      <div className="flex items-center gap-2 px-3 py-2 border-b border-border">
        <button
          onClick={onBack}
          className="text-muted-foreground hover:text-foreground shrink-0 cursor-pointer"
        >
          <ArrowLeft className="size-3.5" />
        </button>
        <LinkIcon className="size-3.5 text-muted-foreground shrink-0" />
        <input
          ref={inputRef}
          type="text"
          value={url}
          onChange={(e) => {
            setUrl(e.target.value)
            setError('')
          }}
          onKeyDown={handleKeyDown}
          placeholder="Paste a URL and press Enter…"
          className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
      </div>
      <div className="px-3 py-2">
        {error ? (
          <p className="text-[10px] text-destructive">{error}</p>
        ) : (
          <p className="text-[10px] text-muted-foreground">
            The page will be fetched and its text content attached as context.
          </p>
        )}
      </div>
    </div>
  )
}

// ── Helpers ─────────────────────────────────────────────────────────

function formatRelativeDate(iso: string): string {
  const date = new Date(iso)
  const now = new Date()
  const diffMs = now.getTime() - date.getTime()
  const diffMins = Math.floor(diffMs / 60_000)
  const diffHours = Math.floor(diffMs / 3_600_000)
  const diffDays = Math.floor(diffMs / 86_400_000)

  if (diffMins < 1) return 'just now'
  if (diffMins < 60) return `${diffMins}m ago`
  if (diffHours < 24) return `${diffHours}h ago`
  if (diffDays < 7) return `${diffDays}d ago`
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

// ── Section Picker View ─────────────────────────────────────────────

function SectionPickerView({
  documentId,
  onSelect,
  onBack,
}: {
  documentId: string
  onSelect: (heading: string, content: string) => void
  onBack: () => void
}) {
  const [headings, setHeadings] = useState<SectionHeading[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingSection, setLoadingSection] = useState<number | null>(null)
  const [focusIdx, setFocusIdx] = useState(0)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const h = await getSectionHeadings(documentId)
      if (!cancelled) {
        setHeadings(h)
        setLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [documentId])

  const handleSelect = useCallback(async (heading: SectionHeading) => {
    setLoadingSection(heading.index)
    const content = await getSectionContent(documentId, heading.index)
    onSelect(heading.text, content)
  }, [documentId, onSelect])

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setFocusIdx((i) => Math.min(i + 1, headings.length - 1))
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setFocusIdx((i) => Math.max(i - 1, 0))
      } else if (e.key === 'Enter') {
        e.preventDefault()
        if (headings[focusIdx]) handleSelect(headings[focusIdx])
      } else if (e.key === 'Backspace' || e.key === 'Escape') {
        onBack()
      }
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [headings, focusIdx, handleSelect, onBack])

  return (
    <div className="p-2">
      <button
        onClick={onBack}
        className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground mb-2 cursor-pointer"
      >
        <ArrowLeft className="size-3" />
        Back
      </button>
      <p className="text-[11px] text-muted-foreground px-1 mb-1.5">
        Select a section from this document
      </p>
      {loading ? (
        <div className="flex items-center justify-center py-6">
          <Loader2 className="size-4 animate-spin text-muted-foreground" />
        </div>
      ) : headings.length === 0 ? (
        <p className="text-xs text-muted-foreground text-center py-4">
          No headings found in this document.
        </p>
      ) : (
        <div className="max-h-52 overflow-y-auto">
          {headings.map((h, i) => (
            <button
              key={i}
              onClick={() => handleSelect(h)}
              disabled={loadingSection !== null}
              className={`w-full text-left px-2 py-1.5 rounded-md text-xs transition-colors cursor-pointer flex items-center gap-2 ${
                focusIdx === i ? 'bg-accent-soft text-accent' : 'hover:bg-muted text-foreground'
              }`}
              style={{ paddingLeft: `${(h.level - 1) * 12 + 8}px` }}
            >
              <Hash className="size-3 shrink-0 text-muted-foreground" />
              <span className="truncate">{h.text}</span>
              {loadingSection === h.index && (
                <Loader2 className="size-3 animate-spin ml-auto shrink-0" />
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

