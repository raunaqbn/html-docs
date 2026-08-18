'use client'

import { useState } from 'react'
import { Maximize2 } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

/**
 * A Docsmith-drawn SVG diagram in the chat thread.
 *
 * The chat panel is a few hundred pixels wide, which is not enough for a
 * diagram with any real structure — labels collapse and arrows overlap. The
 * inline copy is a legible thumbnail; clicking opens it at full width.
 *
 * The markup is already sanitized server-side in the showDiagram tool's
 * `execute` (see `lib/docsmith-svg.ts`), so both copies render the same trusted
 * string rather than re-deriving anything from the model's raw output.
 */
export function ChatDiagram({
  svg,
  caption,
}: {
  svg: string
  caption?: string
}) {
  const [expanded, setExpanded] = useState(false)
  const label = caption || 'Docsmith diagram'

  return (
    <>
      <figure className="group relative rounded-lg border border-border bg-card p-2">
        <button
          type="button"
          onClick={() => setExpanded(true)}
          // zoom-in rather than pointer: the click magnifies, it does not
          // navigate anywhere.
          className="block w-full cursor-zoom-in rounded outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          aria-label={`Expand diagram: ${label}`}
        >
          <div
            className="overflow-x-auto"
            dangerouslySetInnerHTML={{ __html: svg }}
          />
        </button>
        <span
          className="pointer-events-none absolute right-3 top-3 flex items-center gap-1 rounded-md bg-background/85 px-1.5 py-1 text-[10px] font-medium text-muted-foreground opacity-0 shadow-sm ring-1 ring-border transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"
          aria-hidden
        >
          <Maximize2 className="size-3" />
          Expand
        </span>
        {caption && (
          <figcaption className="mt-1.5 px-1 text-[11px] text-muted-foreground">
            {caption}
          </figcaption>
        )}
      </figure>

      <Dialog open={expanded} onOpenChange={setExpanded}>
        {/* The `sm:` variant has to be overridden explicitly: DialogContent
            defaults to `sm:max-w-lg`, and tailwind-merge keys responsive
            variants separately, so a base max-w alone would still clamp to
            512px on desktop — barely wider than the panel it expanded from. */}
        <DialogContent className="max-w-[min(1100px,95vw)] sm:max-w-[min(1100px,95vw)]">
          <DialogHeader className="sr-only">
            <DialogTitle>{label}</DialogTitle>
            <DialogDescription>
              A diagram Docsmith drew in the conversation.
            </DialogDescription>
          </DialogHeader>
          {/* Tall diagrams scroll inside the dialog rather than pushing it off
              the viewport. */}
          <div
            className="max-h-[80vh] overflow-auto"
            dangerouslySetInnerHTML={{ __html: svg }}
          />
          {caption && (
            <p className="text-xs text-muted-foreground">{caption}</p>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
