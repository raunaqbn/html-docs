'use client'

import { useState, useEffect, useCallback } from 'react'
import { MessageSquare, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { CommentThread } from './comment-thread'
import { getDocumentComments, type Comment } from '@/lib/actions/comments'

interface CommentPanelProps {
  documentId: string
  activeRegion: string | null
  onClose: () => void
}

export function CommentPanel({ documentId, activeRegion, onClose }: CommentPanelProps) {
  const [comments, setComments] = useState<Comment[]>([])
  const [isLoading, setIsLoading] = useState(true)

  const fetchComments = useCallback(async () => {
    setIsLoading(true)
    const data = await getDocumentComments(documentId)
    setComments(data)
    setIsLoading(false)
  }, [documentId])

  useEffect(() => {
    fetchComments()
  }, [fetchComments])

  // Group comments by region
  const commentsByRegion = comments.reduce((acc, comment) => {
    if (!acc[comment.region_key]) {
      acc[comment.region_key] = []
    }
    acc[comment.region_key].push(comment)
    return acc
  }, {} as Record<string, Comment[]>)

  const regionKeys = Object.keys(commentsByRegion)
  const unresolvedCount = comments.filter(c => !c.resolved && !c.parent_id).length
  const resolvedCount = comments.filter(c => c.resolved && !c.parent_id).length

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b px-4 py-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="size-5" />
          <h2 className="font-semibold">Comments</h2>
        </div>
        <Button variant="ghost" size="icon-sm" onClick={onClose}>
          <X className="size-4" />
        </Button>
      </div>

      <Tabs defaultValue="region" className="flex flex-1 flex-col overflow-hidden">
        <TabsList className="mx-4 mt-3 grid w-auto grid-cols-2">
          <TabsTrigger value="region">This Region</TabsTrigger>
          <TabsTrigger value="all">
            All ({unresolvedCount + resolvedCount})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="region" className="flex-1 overflow-hidden mt-0">
          <ScrollArea className="h-full">
            <div className="p-4">
              {activeRegion ? (
                <CommentThread
                  comments={comments}
                  documentId={documentId}
                  regionKey={activeRegion}
                  onUpdate={fetchComments}
                />
              ) : (
                <p className="text-center text-sm text-muted-foreground py-8">
                  Select a region to view its comments
                </p>
              )}
            </div>
          </ScrollArea>
        </TabsContent>

        <TabsContent value="all" className="flex-1 overflow-hidden mt-0">
          <ScrollArea className="h-full">
            <div className="space-y-6 p-4">
              {isLoading ? (
                <p className="text-center text-sm text-muted-foreground py-8">
                  Loading comments...
                </p>
              ) : regionKeys.length === 0 ? (
                <p className="text-center text-sm text-muted-foreground py-8">
                  No comments on this document yet
                </p>
              ) : (
                regionKeys.map((regionKey) => (
                  <div key={regionKey} className="space-y-3">
                    <div className="flex items-center gap-2">
                      <div className="h-px flex-1 bg-border" />
                      <span className="text-xs font-medium text-muted-foreground">
                        Region: {regionKey.slice(0, 20)}...
                      </span>
                      <div className="h-px flex-1 bg-border" />
                    </div>
                    <CommentThread
                      comments={comments}
                      documentId={documentId}
                      regionKey={regionKey}
                      onUpdate={fetchComments}
                    />
                  </div>
                ))
              )}
            </div>
          </ScrollArea>
        </TabsContent>
      </Tabs>
    </div>
  )
}
