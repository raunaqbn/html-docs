'use client'

import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'
import { isBusyPhase, cursorPhaseAccent } from '@/lib/docsmith-cursor'
import type { DocsmithCursorController, DocsmithCursorState } from '@/hooks/use-docsmith-cursor'
import { DocsmithPaperclipMark } from './docsmith-character'

/**
 * The local view of the Docsmith collaborator cursor: a pointer glyph, an
 * outline around the block it is working in, and translucent rectangles over
 * the exact characters it is talking about.
 *
 * Everything is `pointer-events-none` and `aria-hidden` — it is decoration over
 * the reader's document, never something they can click or tab into, and it
 * never steals the caret. Peers see the same thing drawn from presence data by
 * `components/collaboration/supabase-cursors.tsx`.
 */
export function DocsmithCursorLayer({
  controller,
}: {
  controller: DocsmithCursorController
}) {
  const { cursor, portalTarget } = controller
  if (!cursor || !portalTarget) return null
  return createPortal(<AgentCursorOverlay cursor={cursor} />, portalTarget)
}

export function AgentCursorOverlay({ cursor }: { cursor: DocsmithCursorState }) {
  const busy = isBusyPhase(cursor.phase)
  const accent = cursorPhaseAccent(cursor.phase)

  return (
    <>
      {cursor.selectionRects.map((rect, index) => (
        <span
          key={`${cursor.pulse}-${index}`}
          className="pointer-events-none absolute z-[28] rounded-[3px] bg-blue-400/30 ring-1 ring-blue-500/45 transition-all duration-500"
          style={{
            left: rect.x,
            top: rect.y,
            width: rect.width,
            height: rect.height,
          }}
          data-docsmith-selection
          aria-hidden
        />
      ))}

      <div
        className={cn(
          'pointer-events-none absolute z-[29] rounded-lg border-2 transition-all duration-500',
          accent === 'success'
            ? 'border-emerald-400/90 bg-emerald-400/10 shadow-[0_0_0_4px_rgba(52,211,153,0.12)]'
            : accent === 'danger'
              ? 'border-red-400/90 bg-red-400/10 shadow-[0_0_0_4px_rgba(248,113,113,0.12)]'
              : 'border-blue-400/90 bg-blue-400/[0.06] shadow-[0_0_0_4px_rgba(96,165,250,0.12)]',
        )}
        style={{
          left: cursor.target.x - 5,
          top: cursor.target.y - 5,
          width: cursor.target.width + 10,
          height: cursor.target.height + 10,
        }}
        aria-hidden
      >
        {busy && (
          <span className="absolute inset-0 rounded-[inherit] bg-blue-400/[0.08] motion-safe:animate-pulse" />
        )}
      </div>

      <div
        className="pointer-events-none absolute left-0 top-0 z-30 will-change-transform motion-reduce:transition-none"
        style={{
          transform: `translate3d(${cursor.x}px, ${cursor.y}px, 0)`,
          transition: 'transform 520ms cubic-bezier(.22,1,.36,1)',
        }}
        data-docsmith-cursor
        data-phase={cursor.phase}
        data-source={cursor.source}
        aria-hidden
      >
        <span
          key={cursor.pulse}
          className={cn(
            'absolute -left-3 -top-3 size-9 rounded-full border-2',
            accent === 'success'
              ? 'border-emerald-500/60 motion-safe:animate-ping'
              : accent === 'danger'
                ? 'border-red-500/60'
                : 'border-blue-500/50 motion-safe:animate-ping',
          )}
        />
        <svg
          className={cn(
            busy && 'motion-safe:animate-[pulse_1.15s_ease-in-out_infinite]',
          )}
          width="34"
          height="46"
          viewBox="0 0 27 39"
          fill="none"
        >
          <path
            d="M2 2v23.8l6.7-6.1 4.7 10.7 5.1-2.4-4.5-10.1h9.2L2 2Z"
            fill={
              accent === 'success'
                ? '#059669'
                : accent === 'danger'
                  ? '#dc2626'
                  : '#2876d2'
            }
            stroke="white"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
        <div
          className={cn(
            'absolute top-7 flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 text-[11px] font-semibold text-white shadow-[0_8px_24px_rgba(15,23,42,0.28)] ring-2 ring-white/90',
            cursor.phase === 'syncing' || cursor.phase === 'complete'
              ? 'right-3'
              : 'left-7',
            accent === 'success'
              ? 'bg-emerald-600'
              : accent === 'danger'
                ? 'bg-red-600'
                : 'bg-blue-600',
          )}
        >
          <DocsmithPaperclipMark className="h-5 w-4" />
          <span>Docsmith · {cursor.activity}</span>
          {busy && (
            <span className="ml-0.5 inline-flex gap-0.5" aria-hidden>
              <span className="size-1 rounded-full bg-white motion-safe:animate-bounce [animation-delay:-.2s]" />
              <span className="size-1 rounded-full bg-white motion-safe:animate-bounce [animation-delay:-.1s]" />
              <span className="size-1 rounded-full bg-white motion-safe:animate-bounce" />
            </span>
          )}
        </div>
      </div>
    </>
  )
}
