'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FileAudio2, FileVideo2, Loader2, MessageSquarePlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { getDocumentFileUrl } from '@/lib/actions/documents'
import { formatMediaTime } from '@/lib/document-files'
import { getCachedDocumentFileUrl } from '@/lib/document-file-url-cache'

interface MediaCommentAnchor {
  commentId: string
  anchorOffset?: number
  selectedText?: string
}

interface MediaViewerProps {
  documentId: string
  type: 'audio' | 'video'
  title: string
  comments: MediaCommentAnchor[]
  activeCommentId?: string | null
  onAddComment: (anchor: {
    x: number
    y: number
    regionKey: string
    selectedText: string
    anchorOffset: number
  }) => void
  onCommentClick?: (commentId: string) => void
}

export function MediaViewer({
  documentId,
  type,
  title,
  comments,
  activeCommentId,
  onAddComment,
  onCommentClick,
}: MediaViewerProps) {
  const mediaRef = useRef<HTMLMediaElement | null>(null)
  const commentButtonRef = useRef<HTMLButtonElement | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)

  useEffect(() => {
    let cancelled = false
    void getCachedDocumentFileUrl(documentId, () => getDocumentFileUrl(documentId)).then((result) => {
      if (cancelled) return
      if (!result.ok) {
        setError(result.error)
        setLoading(false)
        return
      }
      setUrl(result.url)
      setLoading(false)
    })
    return () => { cancelled = true }
  }, [documentId])

  const anchoredComments = useMemo(
    () => comments
      .filter((comment) => typeof comment.anchorOffset === 'number')
      .sort((a, b) => (a.anchorOffset ?? 0) - (b.anchorOffset ?? 0)),
    [comments],
  )

  useEffect(() => {
    if (!activeCommentId) return
    const active = anchoredComments.find((comment) => comment.commentId === activeCommentId)
    if (!active || typeof active.anchorOffset !== 'number' || !mediaRef.current) return
    mediaRef.current.currentTime = active.anchorOffset / 1000
    setCurrentTime(active.anchorOffset / 1000)
  }, [activeCommentId, anchoredComments])

  const addComment = useCallback(() => {
    const seconds = mediaRef.current?.currentTime ?? currentTime
    const anchorOffset = Math.max(0, Math.round(seconds * 1000))
    const buttonRect = commentButtonRef.current?.getBoundingClientRect()
    const label = formatMediaTime(seconds)
    onAddComment({
      x: buttonRect?.left ?? window.innerWidth / 2,
      y: (buttonRect?.bottom ?? window.innerHeight / 2) + 8,
      regionKey: `time-${anchorOffset}`,
      selectedText: `Timestamp ${label}`,
      anchorOffset,
    })
  }, [currentTime, onAddComment])

  const seekToComment = (comment: MediaCommentAnchor) => {
    if (typeof comment.anchorOffset === 'number' && mediaRef.current) {
      mediaRef.current.currentTime = comment.anchorOffset / 1000
      setCurrentTime(comment.anchorOffset / 1000)
    }
    onCommentClick?.(comment.commentId)
  }

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Loading {type}…
      </div>
    )
  }

  if (error || !url) {
    return (
      <div className="flex h-full items-center justify-center p-8 text-center text-sm text-destructive">
        {error || 'The original file could not be loaded.'}
      </div>
    )
  }

  const MediaIcon = type === 'audio' ? FileAudio2 : FileVideo2

  return (
    <div className="flex min-h-full w-full items-center justify-center p-4 sm:p-8">
      <section className="w-full max-w-5xl overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
        <div className="flex items-center gap-3 border-b border-border px-4 py-3 sm:px-5">
          <span className="flex size-9 items-center justify-center rounded-lg bg-accent/10 text-accent">
            <MediaIcon className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{title}</p>
            <p className="text-xs text-muted-foreground">
              {type === 'audio' ? 'Audio' : 'Video'} · comments attach to the playhead
            </p>
          </div>
          <Button ref={commentButtonRef} size="sm" className="gap-2" onClick={addComment}>
            <MessageSquarePlus className="size-4" />
            Comment at {formatMediaTime(currentTime)}
          </Button>
        </div>

        <div className={type === 'video' ? 'bg-black' : 'bg-muted/40 px-5 py-12 sm:px-12'}>
          {type === 'video' ? (
            <video
              ref={(node) => { mediaRef.current = node }}
              src={url}
              controls
              preload="metadata"
              className="mx-auto max-h-[72vh] w-full"
              onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
              onLoadedMetadata={(event) => setDuration(event.currentTarget.duration || 0)}
            >
              Your browser does not support this video.
            </video>
          ) : (
            <div className="mx-auto flex max-w-2xl flex-col items-center gap-6">
              <div className="flex size-24 items-center justify-center rounded-full bg-accent/10 text-accent">
                <FileAudio2 className="size-11" />
              </div>
              <audio
                ref={(node) => { mediaRef.current = node }}
                src={url}
                controls
                preload="metadata"
                className="w-full"
                onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
                onLoadedMetadata={(event) => setDuration(event.currentTarget.duration || 0)}
              >
                Your browser does not support this audio.
              </audio>
            </div>
          )}
        </div>

        <div className="border-t border-border px-5 py-4">
          <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground">
            <span>{anchoredComments.length} timestamp comment{anchoredComments.length === 1 ? '' : 's'}</span>
            <span>{formatMediaTime(duration)}</span>
          </div>
          <div className="relative h-7 rounded-full bg-muted" aria-label="Timestamp comments">
            {anchoredComments.map((comment) => {
              const percent = duration > 0
                ? Math.min(100, Math.max(0, ((comment.anchorOffset ?? 0) / 1000 / duration) * 100))
                : 0
              const active = comment.commentId === activeCommentId
              return (
                <button
                  key={comment.commentId}
                  type="button"
                  data-media-comment-id={comment.commentId}
                  className={`absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background shadow-sm transition-transform hover:scale-125 ${
                    active ? 'bg-accent ring-2 ring-accent/30' : 'bg-amber-400'
                  }`}
                  style={{ left: `${percent}%` }}
                  title={comment.selectedText || `Comment at ${formatMediaTime((comment.anchorOffset ?? 0) / 1000)}`}
                  aria-label={comment.selectedText || `Open comment at ${formatMediaTime((comment.anchorOffset ?? 0) / 1000)}`}
                  onClick={() => seekToComment(comment)}
                />
              )
            })}
          </div>
        </div>
      </section>
    </div>
  )
}
