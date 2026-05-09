'use client'

import { useState } from 'react'
import { formatDistanceToNow } from 'date-fns'
import { Check, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { Suggestion } from '@/lib/actions/suggestions'
import { acceptSuggestion, rejectSuggestion } from '@/lib/actions/suggestions'

interface SuggestionDiffProps {
  suggestion: Suggestion
  onUpdate: () => void
}

export function SuggestionDiff({ suggestion, onUpdate }: SuggestionDiffProps) {
  const [isLoading, setIsLoading] = useState(false)

  const handleAccept = async () => {
    setIsLoading(true)
    await acceptSuggestion(suggestion.id)
    setIsLoading(false)
    onUpdate()
  }

  const handleReject = async () => {
    setIsLoading(true)
    await rejectSuggestion(suggestion.id)
    setIsLoading(false)
    onUpdate()
  }

  const isPending = suggestion.status === 'pending'

  return (
    <div
      className={cn(
        'rounded-lg border bg-card p-4 space-y-3',
        suggestion.status === 'accepted' && 'border-green-500/30 bg-green-500/5',
        suggestion.status === 'rejected' && 'border-red-500/30 bg-red-500/5 opacity-60'
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/10 text-xs font-medium text-primary">
            {suggestion.author_name.slice(0, 2).toUpperCase()}
          </div>
          <div>
            <p className="text-sm font-medium">{suggestion.author_name}</p>
            <p className="text-xs text-muted-foreground">
              {formatDistanceToNow(new Date(suggestion.created_at), { addSuffix: true })}
            </p>
          </div>
        </div>

        {isPending && (
          <div className="flex gap-1">
            <Button
              size="icon-sm"
              variant="outline"
              onClick={handleAccept}
              disabled={isLoading}
              className="text-green-600 hover:bg-green-500/10 hover:text-green-600"
            >
              <Check className="size-4" />
            </Button>
            <Button
              size="icon-sm"
              variant="outline"
              onClick={handleReject}
              disabled={isLoading}
              className="text-red-600 hover:bg-red-500/10 hover:text-red-600"
            >
              <X className="size-4" />
            </Button>
          </div>
        )}

        {!isPending && (
          <span
            className={cn(
              'text-xs font-medium px-2 py-1 rounded-full',
              suggestion.status === 'accepted' && 'bg-green-500/10 text-green-600',
              suggestion.status === 'rejected' && 'bg-red-500/10 text-red-600'
            )}
          >
            {suggestion.status === 'accepted' ? 'Accepted' : 'Rejected'}
          </span>
        )}
      </div>

      <div className="space-y-2">
        <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground">Original:</p>
          <div className="rounded-md bg-red-500/5 border border-red-500/20 p-2">
            <p className="text-sm line-through text-muted-foreground whitespace-pre-wrap">
              {suggestion.original_content}
            </p>
          </div>
        </div>
        <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground">Suggested:</p>
          <div className="rounded-md bg-green-500/5 border border-green-500/20 p-2">
            <p className="text-sm whitespace-pre-wrap">{suggestion.suggested_content}</p>
          </div>
        </div>
      </div>
    </div>
  )
}
