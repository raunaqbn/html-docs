'use client'

import { useState, useEffect, useCallback } from 'react'
import { Lightbulb, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { SuggestionDiff } from './suggestion-diff'
import { getDocumentSuggestions, type Suggestion } from '@/lib/actions/suggestions'

interface SuggestionPanelProps {
  documentId: string
  activeRegion: string | null
  onClose: () => void
}

export function SuggestionPanel({ documentId, activeRegion, onClose }: SuggestionPanelProps) {
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [isLoading, setIsLoading] = useState(true)

  const fetchSuggestions = useCallback(async () => {
    setIsLoading(true)
    const data = await getDocumentSuggestions(documentId)
    setSuggestions(data)
    setIsLoading(false)
  }, [documentId])

  useEffect(() => {
    fetchSuggestions()
  }, [fetchSuggestions])

  const pendingSuggestions = suggestions.filter((s) => s.status === 'pending')
  const resolvedSuggestions = suggestions.filter((s) => s.status !== 'pending')
  
  const regionPendingSuggestions = activeRegion
    ? pendingSuggestions.filter((s) => s.region_key === activeRegion)
    : pendingSuggestions

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b px-4 py-3">
        <div className="flex items-center gap-2">
          <Lightbulb className="size-5" />
          <h2 className="font-semibold">Suggestions</h2>
          {pendingSuggestions.length > 0 && (
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-amber-500 text-xs font-medium text-white">
              {pendingSuggestions.length}
            </span>
          )}
        </div>
        <Button variant="ghost" size="icon-sm" onClick={onClose}>
          <X className="size-4" />
        </Button>
      </div>

      <Tabs defaultValue="pending" className="flex flex-1 flex-col overflow-hidden">
        <TabsList className="mx-4 mt-3 grid w-auto grid-cols-2">
          <TabsTrigger value="pending">
            Pending ({pendingSuggestions.length})
          </TabsTrigger>
          <TabsTrigger value="resolved">
            Resolved ({resolvedSuggestions.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="pending" className="flex-1 overflow-hidden mt-0">
          <ScrollArea className="h-full">
            <div className="space-y-3 p-4">
              {isLoading ? (
                <p className="text-center text-sm text-muted-foreground py-8">
                  Loading suggestions...
                </p>
              ) : regionPendingSuggestions.length === 0 ? (
                <p className="text-center text-sm text-muted-foreground py-8">
                  {activeRegion
                    ? 'No pending suggestions for this region'
                    : 'No pending suggestions'}
                </p>
              ) : (
                regionPendingSuggestions.map((suggestion) => (
                  <SuggestionDiff
                    key={suggestion.id}
                    suggestion={suggestion}
                    onUpdate={fetchSuggestions}
                  />
                ))
              )}
            </div>
          </ScrollArea>
        </TabsContent>

        <TabsContent value="resolved" className="flex-1 overflow-hidden mt-0">
          <ScrollArea className="h-full">
            <div className="space-y-3 p-4">
              {isLoading ? (
                <p className="text-center text-sm text-muted-foreground py-8">
                  Loading suggestions...
                </p>
              ) : resolvedSuggestions.length === 0 ? (
                <p className="text-center text-sm text-muted-foreground py-8">
                  No resolved suggestions
                </p>
              ) : (
                resolvedSuggestions.map((suggestion) => (
                  <SuggestionDiff
                    key={suggestion.id}
                    suggestion={suggestion}
                    onUpdate={fetchSuggestions}
                  />
                ))
              )}
            </div>
          </ScrollArea>
        </TabsContent>
      </Tabs>
    </div>
  )
}
