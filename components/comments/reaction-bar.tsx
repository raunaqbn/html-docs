'use client'

import { useState } from 'react'
import { SmilePlus } from 'lucide-react'
import { cn } from '@/lib/utils'
import { toggleReaction, type ReactionSummary } from '@/lib/actions/comment-reactions'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

// The palette offered by the "add reaction" picker. Any emoji already on a
// comment renders as a pill regardless of whether it's in this list.
const PALETTE = ['👍', '❤️', '🎉', '😄', '👀', '🙏']

/**
 * The reaction row under a comment: one pill per emoji (with count + who), and
 * a picker to add a new one. Optimism is light — we call the server then ask the
 * parent to refresh, so counts stay consistent with other viewers.
 */
export function ReactionBar({
  commentId,
  reactions,
  onChange,
}: {
  commentId: string
  reactions: ReactionSummary[]
  /** Refresh reaction summaries after a toggle. */
  onChange: () => void
}) {
  const [busy, setBusy] = useState(false)

  const react = async (emoji: string) => {
    if (busy) return
    setBusy(true)
    try {
      const res = await toggleReaction(commentId, emoji)
      if (res.ok) onChange()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {reactions.map((r) => (
        <button
          key={r.emoji}
          onClick={(e) => {
            e.stopPropagation()
            react(r.emoji)
          }}
          disabled={busy}
          title={r.names.length ? r.names.join(', ') : undefined}
          className={cn(
            'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition-colors disabled:opacity-50',
            r.reactedByMe
              ? 'border-accent bg-accent/10 text-accent-deep'
              : 'border-border bg-card text-muted-foreground hover:bg-muted',
          )}
        >
          <span className="leading-none">{r.emoji}</span>
          <span className="tabular-nums">{r.count}</span>
        </button>
      ))}

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            onClick={(e) => e.stopPropagation()}
            disabled={busy}
            title="Add reaction"
            className="inline-flex size-6 items-center justify-center rounded-full border border-border bg-card text-muted-foreground transition-colors hover:bg-muted disabled:opacity-50"
          >
            <SmilePlus className="size-3.5" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="flex gap-1 p-1.5">
          {PALETTE.map((emoji) => (
            <button
              key={emoji}
              onClick={(e) => {
                e.stopPropagation()
                react(emoji)
              }}
              className="flex size-8 items-center justify-center rounded-md text-lg hover:bg-muted"
            >
              {emoji}
            </button>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
