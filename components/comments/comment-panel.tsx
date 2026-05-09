'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { MessageSquare, X } from 'lucide-react'
import { ScrollArea } from '@/components/ui/scroll-area'
import { CommentThread } from './comment-thread'
import { getDocumentComments, type Comment } from '@/lib/actions/comments'

interface CommentPanelProps {
  documentId: string
  activeRegion: string | null
  activeCommentId?: string | null
  onClose: () => void
}

export function CommentPanel({ documentId, activeRegion, activeCommentId, onClose }: CommentPanelProps) {
  const [comments, setComments] = useState<Comment[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [activeTab, setActiveTab] = useState<'region' | 'all'>('region')

  const fetchComments = useCallback(async () => {
    setIsLoading(true)
    const data = await getDocumentComments(documentId)
    setComments(data)
    setIsLoading(false)
  }, [documentId])

  useEffect(() => {
    fetchComments()
  }, [fetchComments])

  // Scroll to active comment when it changes
  useEffect(() => {
    if (activeCommentId) {
      setActiveTab('all')
      // Small delay to let the tab switch and render
      setTimeout(() => {
        const element = document.querySelector(`[data-comment-id="${activeCommentId}"]`)
        element?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }, 100)
    }
  }, [activeCommentId])

  // Group comments by region
  const commentsByRegion = comments.reduce((acc, comment) => {
    if (!acc[comment.region_key]) {
      acc[comment.region_key] = []
    }
    acc[comment.region_key].push(comment)
    return acc
  }, {} as Record<string, Comment[]>)

  const regionKeys = Object.keys(commentsByRegion)
  const totalCount = comments.filter(c => !c.parent_id).length

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b" style={{ borderColor: 'var(--border)' }}>
        <div className="flex items-center gap-2.5">
          <MessageSquare className="size-5 text-accent" />
          <h2 className="font-serif text-lg font-semibold">Comments</h2>
        </div>
        <button 
          onClick={onClose}
          className="size-8 rounded-lg hover:bg-muted flex items-center justify-center transition-colors"
        >
          <X className="size-4 text-muted-foreground" />
        </button>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 px-5 py-3 border-b" style={{ borderColor: 'var(--border)' }}>
        <button
          onClick={() => setActiveTab('region')}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
            activeTab === 'region'
              ? 'bg-accent text-accent-foreground'
              : 'text-muted-foreground hover:text-foreground hover:bg-muted'
          }`}
        >
          This Region
        </button>
        <button
          onClick={() => setActiveTab('all')}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
            activeTab === 'all'
              ? 'bg-accent text-accent-foreground'
              : 'text-muted-foreground hover:text-foreground hover:bg-muted'
          }`}
        >
          All ({totalCount})
        </button>
      </div>

      {/* Content */}
      <ScrollArea className="flex-1">
        <div className="p-5">
          {activeTab === 'region' ? (
            activeRegion ? (
              <CommentThread
                comments={comments}
                documentId={documentId}
                regionKey={activeRegion}
                onUpdate={fetchComments}
              />
            ) : (
              <div className="text-center py-12">
                <p className="text-sm text-muted-foreground">
                  Select a region to view its comments
                </p>
              </div>
            )
          ) : (
            <div className="space-y-8">
              {isLoading ? (
                <div className="text-center py-12">
                  <p className="text-sm text-muted-foreground">Loading comments...</p>
                </div>
              ) : regionKeys.length === 0 ? (
                <div className="text-center py-12">
                  <p className="text-sm text-muted-foreground">
                    No comments on this document yet
                  </p>
                </div>
              ) : (
                regionKeys.map((regionKey) => (
                  <div key={regionKey}>
                    <p className="eyebrow mb-3">
                      {regionKey.slice(0, 20)}...
                    </p>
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
          )}
        </div>
      </ScrollArea>
    </div>
  )
}
