'use client'

import {
  useState,
  useRef,
  useCallback,
  useEffect,
  type KeyboardEvent,
  type TextareaHTMLAttributes,
} from 'react'
import { cn } from '@/lib/utils'
import {
  searchMentionableParticipants,
  type MentionCandidate,
} from '@/lib/actions/mentions'

type BaseProps = Omit<
  TextareaHTMLAttributes<HTMLTextAreaElement>,
  'value' | 'onChange' | 'onKeyDown'
>

/**
 * A textarea with an @-mention typeahead. When the caret sits in an `@token`,
 * it queries the document's participants and offers a dropdown; picking one
 * inserts `@Display Name `. Mentions are plain text — the server resolves them
 * against participants when the comment is saved (see lib/actions/mentions.ts).
 *
 * `onSubmit` fires on Enter (without Shift) ONLY when the dropdown is closed, so
 * Enter can select a suggestion without also posting the comment.
 */
export function MentionTextarea({
  documentId,
  value,
  onChange,
  onSubmit,
  className,
  ...rest
}: BaseProps & {
  documentId: string
  value: string
  onChange: (value: string) => void
  onSubmit?: () => void
}) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const [candidates, setCandidates] = useState<MentionCandidate[]>([])
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  // The [start,end) span of the @token currently being edited.
  const tokenRef = useRef<{ start: number; end: number } | null>(null)

  // Find an @token immediately before the caret: "@" then word chars/space-free.
  const detectToken = useCallback((text: string, caret: number) => {
    const upto = text.slice(0, caret)
    const match = /(^|\s)@([^\s@]{0,40})$/.exec(upto)
    if (!match) return null
    const query = match[2]
    const start = caret - query.length - 1 // include the '@'
    return { query, start, end: caret }
  }, [])

  const runSearch = useCallback(
    async (text: string, caret: number) => {
      const tok = detectToken(text, caret)
      if (!tok) {
        setOpen(false)
        tokenRef.current = null
        return
      }
      tokenRef.current = { start: tok.start, end: tok.end }
      const results = await searchMentionableParticipants(documentId, tok.query)
      setCandidates(results)
      setActive(0)
      setOpen(results.length > 0)
    },
    [detectToken, documentId],
  )

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const text = e.target.value
    onChange(text)
    void runSearch(text, e.target.selectionStart ?? text.length)
  }

  const pick = useCallback(
    (c: MentionCandidate) => {
      const tok = tokenRef.current
      if (!tok) return
      const before = value.slice(0, tok.start)
      const after = value.slice(tok.end)
      const inserted = `@${c.name} `
      const next = before + inserted + after
      onChange(next)
      setOpen(false)
      tokenRef.current = null
      // Restore caret just after the inserted mention.
      const caret = before.length + inserted.length
      requestAnimationFrame(() => {
        const el = ref.current
        if (el) {
          el.focus()
          el.setSelectionRange(caret, caret)
        }
      })
    },
    [value, onChange],
  )

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (open && candidates.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setActive((a) => (a + 1) % candidates.length)
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setActive((a) => (a - 1 + candidates.length) % candidates.length)
        return
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault()
        pick(candidates[active])
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        setOpen(false)
        return
      }
    }
    if (e.key === 'Enter' && !e.shiftKey && onSubmit) {
      e.preventDefault()
      onSubmit()
    }
  }

  // Close the dropdown if the value is cleared externally (e.g. after submit).
  useEffect(() => {
    if (!value) setOpen(false)
  }, [value])

  return (
    <div className="relative">
      <textarea
        ref={ref}
        value={value}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        className={className}
        {...rest}
      />
      {open && candidates.length > 0 && (
        <ul className="absolute bottom-full left-0 z-50 mb-1 max-h-56 w-64 overflow-y-auto rounded-lg border border-border bg-popover p-1 shadow-lg">
          {candidates.map((c, i) => (
            <li key={c.id}>
              <button
                type="button"
                onMouseDown={(e) => {
                  // mousedown (not click) so the textarea doesn't blur first.
                  e.preventDefault()
                  pick(c)
                }}
                className={cn(
                  'flex w-full flex-col items-start rounded-md px-2.5 py-1.5 text-left',
                  i === active ? 'bg-accent/10' : 'hover:bg-muted',
                )}
              >
                <span className="text-sm font-medium">{c.name}</span>
                {c.email && (
                  <span className="text-xs text-muted-foreground">{c.email}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
