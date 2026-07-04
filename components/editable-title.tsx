'use client'

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react'

interface EditableTitleProps {
  /** Current title; controlled. */
  value: string
  /**
   * Persist callback. Called when the user commits a non-empty change
   * (blur, Enter, or click-outside). Should return a Promise so we can
   * show a saving state and roll back on failure.
   */
  onSave: (next: string) => Promise<void>
  /** Optional placeholder shown when the title is empty during editing. */
  placeholder?: string
  /** Tailwind classes applied to BOTH the static <h1> and the <input>. */
  className?: string
  /**
   * Called when the user starts editing. Used by the dashboard to
   * stop row-click navigation while editing (otherwise clicking inside
   * the input bubbles up to the row's onClick and navigates away).
   */
  onEditingChange?: (editing: boolean) => void
  /** Disable click-to-edit. Read-only mode. */
  readOnly?: boolean
  /** When false, callers must use the exposed edit button/handle. */
  editOnClick?: boolean
  /** Tag the static (non-editing) display uses. */
  as?: 'h1' | 'h2' | 'h3' | 'span'
}

export interface EditableTitleHandle {
  startEditing: () => void
}

/**
 * Click-to-edit title. Used by the editor header and the dashboard row.
 *
 * Behavior:
 *   • Click → input replaces the static text, focus + select-all.
 *   • Enter or blur → onSave (skipped if value unchanged or empty).
 *   • Escape → revert to last-saved value, exit edit mode.
 *
 * Style: the input matches the static text exactly (font, size, color)
 * so the swap is invisible aside from a subtle ring on focus.
 */
export const EditableTitle = forwardRef<EditableTitleHandle, EditableTitleProps>(
  function EditableTitle(
    {
      value,
      onSave,
      placeholder = 'Untitled',
      className = '',
      onEditingChange,
      readOnly = false,
      editOnClick = true,
      as = 'h1',
    },
    ref,
  ) {
    const [editing, setEditing] = useState(false)
    const [draft, setDraft] = useState(value)
    const [saving, setSaving] = useState(false)
    const inputRef = useRef<HTMLInputElement>(null)

    // Keep the draft in sync with prop changes coming from the outside
    // (e.g. another collaborator renamed via realtime, or a refetch).
    useEffect(() => {
      if (!editing) setDraft(value)
    }, [value, editing])

    const startEditing = useCallback(() => {
      if (readOnly) return
      setEditing(true)
      onEditingChange?.(true)
    }, [readOnly, onEditingChange])

    useImperativeHandle(
      ref,
      () => ({
        startEditing,
      }),
      [startEditing],
    )

    const beginEditing = useCallback(() => {
      if (!editOnClick) return
      startEditing()
    }, [editOnClick, startEditing])

    const exitEditing = useCallback(
      (commit: boolean) => {
        const trimmed = draft.trim()
        const changed = commit && trimmed !== '' && trimmed !== value
        setEditing(false)
        onEditingChange?.(false)
        if (!changed) {
          setDraft(value)
          return
        }
        setSaving(true)
        onSave(trimmed)
          .catch((err) => {
            console.error('[EditableTitle] save failed:', err)
            setDraft(value)
          })
          .finally(() => setSaving(false))
      },
      [draft, value, onSave, onEditingChange],
    )

    // Auto-focus + select-all when entering edit mode.
    useEffect(() => {
      if (!editing) return
      const el = inputRef.current
      if (!el) return
      el.focus()
      el.select()
    }, [editing])

    if (!editing) {
      const Tag = as
      return (
        <Tag
          onClick={beginEditing}
          className={
            className +
            (readOnly
              ? ''
              : editOnClick
                ? ' cursor-text rounded-sm hover:bg-muted/40 transition-colors px-1 -mx-1'
                : ' px-1 -mx-1')
          }
          // Inline title — the static element is also interactive in
          // edit mode, so spell out the role to assistive tech.
          {...(readOnly || !editOnClick ? {} : { role: 'button', tabIndex: 0 })}
          onKeyDown={(e) => {
            if (readOnly) return
            // Enter or Space to enter edit mode via keyboard nav.
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              beginEditing()
            }
          }}
          title={readOnly ? undefined : editOnClick ? 'Click to rename' : undefined}
        >
          {value || placeholder}
        </Tag>
      )
    }

    return (
      <input
        ref={inputRef}
        value={draft}
        placeholder={placeholder}
        disabled={saving}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            exitEditing(true)
          } else if (e.key === 'Escape') {
            e.preventDefault()
            exitEditing(false)
          }
          // Stop the keystroke from bubbling out of the input — global
          // shortcuts (slash menu, etc.) shouldn't fire while renaming.
          e.stopPropagation()
        }}
        onBlur={() => exitEditing(true)}
        onClick={(e) => e.stopPropagation()}
        className={
          className +
          ' bg-transparent border-0 outline-none ring-1 ring-citron-signal rounded-sm px-1 -mx-1 w-full min-w-0' +
          (saving ? ' opacity-60' : '')
        }
      />
    )
  },
)
