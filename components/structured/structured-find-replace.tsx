'use client'

import { useState } from 'react'
import type { Editor } from '@tiptap/react'
import { ChevronDown, ChevronUp, Replace, X } from 'lucide-react'
import {
  findStructuredTextMatches,
  type StructuredTextMatch,
} from '@html-docs/editor/structured/find'

function selectMatch(editor: Editor, match: StructuredTextMatch) {
  editor
    .chain()
    .focus()
    .setTextSelection({ from: match.from, to: match.to })
    .scrollIntoView()
    .run()
}

function findRelativeMatch(
  editor: Editor,
  matches: StructuredTextMatch[],
  direction: -1 | 1,
): StructuredTextMatch | null {
  if (matches.length === 0) return null
  const { from, to } = editor.state.selection
  if (direction > 0) {
    return matches.find((match) => match.from >= to) || matches[0]
  }
  return (
    [...matches].reverse().find((match) => match.to <= from) ||
    matches[matches.length - 1]
  )
}

interface StructuredFindReplaceProps {
  editor: Editor
  open: boolean
  onClose: () => void
}

export function StructuredFindReplace({
  editor,
  open,
  onClose,
}: StructuredFindReplaceProps) {
  const [query, setQuery] = useState('')
  const [replacement, setReplacement] = useState('')
  const matches = findStructuredTextMatches(editor.state.doc, query)

  if (!open) return null

  const move = (direction: -1 | 1) => {
    const match = findRelativeMatch(editor, matches, direction)
    if (match) selectMatch(editor, match)
  }

  const replaceCurrent = () => {
    const { from, to } = editor.state.selection
    const selected = editor.state.doc.textBetween(from, to)
    if (
      selected.toLocaleLowerCase() !== query.trim().toLocaleLowerCase()
    ) {
      move(1)
      return
    }
    editor
      .chain()
      .focus()
      .insertContentAt({ from, to }, replacement)
      .run()
  }

  const replaceAll = () => {
    if (matches.length === 0) return
    const transaction = editor.state.tr
    for (const match of [...matches].reverse()) {
      if (replacement) {
        transaction.replaceWith(
          match.from,
          match.to,
          editor.schema.text(replacement),
        )
      } else {
        transaction.delete(match.from, match.to)
      }
    }
    editor.view.dispatch(transaction.scrollIntoView())
  }

  return (
    <div className="structured-find-replace" role="dialog" aria-label="Find and replace">
      <div className="structured-find-row">
        <input
          autoFocus
          aria-label="Find"
          placeholder="Find in document"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              move(event.shiftKey ? -1 : 1)
            } else if (event.key === 'Escape') {
              event.preventDefault()
              onClose()
            }
          }}
        />
        <span className="structured-find-count">
          {query.trim() ? `${matches.length} found` : 'Find'}
        </span>
        <button
          type="button"
          aria-label="Previous match"
          disabled={matches.length === 0}
          onClick={() => move(-1)}
        >
          <ChevronUp />
        </button>
        <button
          type="button"
          aria-label="Next match"
          disabled={matches.length === 0}
          onClick={() => move(1)}
        >
          <ChevronDown />
        </button>
        <button type="button" aria-label="Close find and replace" onClick={onClose}>
          <X />
        </button>
      </div>
      <div className="structured-find-row">
        <input
          aria-label="Replace with"
          placeholder="Replace with"
          value={replacement}
          onChange={(event) => setReplacement(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') onClose()
          }}
        />
        <button
          type="button"
          className="structured-find-action"
          disabled={!query.trim() || matches.length === 0}
          onClick={replaceCurrent}
        >
          <Replace />
          Replace
        </button>
        <button
          type="button"
          className="structured-find-action"
          disabled={!query.trim() || matches.length === 0}
          onClick={replaceAll}
        >
          All
        </button>
      </div>
    </div>
  )
}
