'use client'

import { useCallback, useMemo } from 'react'
import type { KeyboardEvent, RefObject } from 'react'
import {
  emptyPromptHistory,
  navigateNext,
  navigatePrev,
  recordPrompt,
  resetNavigation,
  type PromptHistory,
} from '@/lib/chat/prompt-history'

type Options = {
  /**
   * Which composer's history to use. Buckets are module-level rather than
   * per-component so recall survives a remount — sending the first message on
   * /chat creates a session and rewrites the URL, which would otherwise throw
   * away the very prompt that was just sent.
   */
  scope: string
  textareaRef: RefObject<HTMLTextAreaElement | null>
  setInput: (value: string) => void
}

/** Lives for the page's lifetime; a reload starts everyone fresh. */
const stores = new Map<string, PromptHistory>()

/**
 * Shell-style Up/Down recall of prompts sent this session (memory only — it is
 * gone on reload). Up walks back only while the caret sits on the first line so
 * multi-line editing still works; Down walks forward and restores the draft.
 */
export function usePromptHistory({ scope, textareaRef, setInput }: Options) {
  const read = useCallback(
    () => stores.get(scope) ?? emptyPromptHistory,
    [scope],
  )
  const write = useCallback(
    (next: PromptHistory) => stores.set(scope, next),
    [scope],
  )

  const applyValue = useCallback(
    (value: string) => {
      setInput(value)
      // Wait for React to paint the new value before parking the caret at the
      // end, otherwise the browser restores the old selection offset.
      requestAnimationFrame(() => {
        const el = textareaRef.current
        if (!el) return
        el.selectionStart = el.selectionEnd = el.value.length
        el.scrollTop = el.scrollHeight
      })
    },
    [setInput, textareaRef],
  )

  /** Call when a prompt is sent so it becomes recallable. */
  const record = useCallback(
    (prompt: string) => write(recordPrompt(read(), prompt)),
    [read, write],
  )

  /** Call from onChange so typing drops out of history navigation. */
  const noteInputChanged = useCallback(
    () => write(resetNavigation(read())),
    [read, write],
  )

  /**
   * Call first in onKeyDown. Returns true when the key was consumed as history
   * navigation, so the caller can skip its own handling.
   */
  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLTextAreaElement>): boolean => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return false
      if (e.shiftKey || e.altKey || e.metaKey || e.ctrlKey) return false
      // An open @-mention/attachment menu owns the arrow keys.
      if (e.nativeEvent.isComposing) return false

      const el = e.currentTarget
      const { selectionStart, selectionEnd, value } = el
      if (selectionStart !== selectionEnd) return false

      if (e.key === 'ArrowUp') {
        // Only recall once the caret can't move up within the text itself.
        const onFirstLine = !value.slice(0, selectionStart).includes('\n')
        if (!onFirstLine) return false

        const next = navigatePrev(read(), value)
        if (!next) return false
        e.preventDefault()
        write(next.state)
        applyValue(next.value)
        return true
      }

      const onLastLine = !value.slice(selectionStart).includes('\n')
      if (!onLastLine) return false

      const next = navigateNext(read())
      if (!next) return false
      e.preventDefault()
      write(next.state)
      applyValue(next.value)
      return true
    },
    [applyValue, read, write],
  )

  // Stable identity so callers can list this in a useCallback dep array
  // without re-creating their send handler on every render.
  return useMemo(
    () => ({ record, noteInputChanged, handleKeyDown }),
    [record, noteInputChanged, handleKeyDown],
  )
}
