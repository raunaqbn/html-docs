'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { renderChatMarkdown } from '@/lib/chat-markdown'
import { cn } from '@/lib/utils'

export function CommentContent({
  content,
  compact = false,
  className,
}: {
  content: string
  compact?: boolean
  className?: string
}) {
  const contentId = useId()
  const previewRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [overflowing, setOverflowing] = useState(false)

  useEffect(() => {
    const preview = previewRef.current
    const body = bodyRef.current
    if (compact || expanded || !preview || !body) return

    // Measure rendered markdown, including wrapping and font changes,
    // rather than guessing from the number of characters.
    const measure = () => setOverflowing(preview.scrollHeight > preview.clientHeight + 1)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(preview)
    observer.observe(body)
    return () => observer.disconnect()
  }, [content, compact, expanded])

  return (
    <div className={className}>
      <div
        id={contentId}
        ref={previewRef}
        className={cn(!compact && !expanded && 'max-h-64 overflow-hidden')}
      >
        <div
          ref={bodyRef}
          className={cn(
            'flow-root text-sm text-foreground [&>*:first-child]:mt-0',
            compact && 'line-clamp-2',
          )}
        >
          {renderChatMarkdown(content)}
        </div>
      </div>
      {!compact && overflowing && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="mt-2 text-muted-foreground hover:text-foreground"
          aria-expanded={expanded}
          aria-controls={contentId}
          onClick={(event) => {
            event.stopPropagation()
            setExpanded(!expanded)
            const preview = previewRef.current
            if (expanded && preview && preview.getBoundingClientRect().top < 0) {
              preview.scrollIntoView({ block: 'start' })
            }
          }}
        >
          {expanded ? 'Show less' : 'Show more'}
          {expanded ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
        </Button>
      )}
    </div>
  )
}
