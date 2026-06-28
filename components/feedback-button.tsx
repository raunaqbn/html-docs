'use client'

import { useState } from 'react'
import { MessageCircleQuestion, Bug, Lightbulb, MessageSquareText, Loader2, Check } from 'lucide-react'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { submitFeedback, type FeedbackKind } from '@/lib/actions/feedback'

/**
 * "Report a bug / send feedback" button — the html-docs analogue of
 * meta_docs' bug nub. Opens a small popover to capture a kind + message
 * and posts it via the feedback server action.
 */
export function FeedbackButton({ documentId }: { documentId?: string }) {
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState<FeedbackKind>('bug')
  const [message, setMessage] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle')

  const reset = () => {
    setKind('bug')
    setMessage('')
    setState('idle')
  }

  const handleSubmit = async () => {
    if (!message.trim() || state === 'sending') return
    setState('sending')
    const ok = await submitFeedback({
      kind,
      message,
      documentId,
      path: typeof window !== 'undefined' ? window.location.pathname : null,
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : null,
    })
    if (ok) {
      setState('sent')
      setTimeout(() => {
        setOpen(false)
        reset()
      }, 1200)
    } else {
      setState('idle')
    }
  }

  const kinds: { value: FeedbackKind; label: string; icon: typeof Bug }[] = [
    { value: 'bug', label: 'Bug', icon: Bug },
    { value: 'idea', label: 'Idea', icon: Lightbulb },
    { value: 'other', label: 'Other', icon: MessageSquareText },
  ]

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (!o) reset()
      }}
    >
      <PopoverTrigger asChild>
        <button
          className="p-2 rounded-full transition-colors hover:bg-secondary text-muted-foreground"
          title="Report a bug or send feedback"
          aria-label="Report a bug or send feedback"
        >
          <MessageCircleQuestion className="size-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-4">
        {state === 'sent' ? (
          <div className="flex flex-col items-center gap-2 py-4 text-center">
            <Check className="size-6 text-emerald-600" />
            <p className="text-sm font-medium">Thanks for the feedback!</p>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm font-medium">Send feedback</p>
            <div className="flex gap-1.5">
              {kinds.map(({ value, label, icon: Icon }) => (
                <button
                  key={value}
                  onClick={() => setKind(value)}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-md border px-2 py-1.5 text-xs transition-colors ${
                    kind === value
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-border text-muted-foreground hover:bg-secondary'
                  }`}
                >
                  <Icon className="size-3.5" />
                  {label}
                </button>
              ))}
            </div>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={
                kind === 'bug'
                  ? "What went wrong? What did you expect to happen?"
                  : 'Tell us what you think…'
              }
              rows={4}
              className="w-full resize-none rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus:border-accent"
            />
            <button
              onClick={handleSubmit}
              disabled={!message.trim() || state === 'sending'}
              className="flex w-full items-center justify-center gap-2 rounded-md bg-accent px-3 py-2 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-deep disabled:opacity-50"
            >
              {state === 'sending' && <Loader2 className="size-4 animate-spin" />}
              Send
            </button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}
