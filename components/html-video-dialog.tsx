'use client'

import { useEffect, useState } from 'react'
import { Film, Loader2, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { generateAndInsertHtmlVideo } from '@/lib/actions/html-video-action'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

interface HtmlVideoDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  documentId: string
  documentTitle: string
  afterRegionKey?: string | null
  onInserted: () => Promise<void> | void
}

const PROGRESS_MESSAGES = [
  'Reading the document and shaping a short motion brief…',
  'Authoring deterministic HTML, CSS, and animation code…',
  'Checking scene timing, security, and frame reproducibility…',
  'Capturing browser frames and encoding the MP4…',
  'Uploading and inserting the finished video…',
]

export function HtmlVideoDialog({
  open,
  onOpenChange,
  documentId,
  documentTitle,
  afterRegionKey,
  onInserted,
}: HtmlVideoDialogProps) {
  const [prompt, setPrompt] = useState('')
  const [title, setTitle] = useState('')
  const [aspectRatio, setAspectRatio] = useState<'landscape' | 'portrait' | 'square'>('landscape')
  const [duration, setDuration] = useState(8)
  const [isGenerating, setIsGenerating] = useState(false)
  const [progressIndex, setProgressIndex] = useState(0)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!isGenerating) return
    const timer = window.setInterval(() => {
      setProgressIndex((index) => Math.min(PROGRESS_MESSAGES.length - 1, index + 1))
    }, 14_000)
    return () => window.clearInterval(timer)
  }, [isGenerating])

  const close = () => {
    if (isGenerating) return
    onOpenChange(false)
    setError('')
  }

  const generate = async () => {
    if (!prompt.trim() || isGenerating) return
    setProgressIndex(0)
    setIsGenerating(true)
    setError('')
    try {
      const result = await generateAndInsertHtmlVideo({
        documentId,
        prompt: prompt.trim(),
        title: title.trim() || undefined,
        afterRegionKey,
        aspectRatio,
        durationSeconds: duration,
      })
      await onInserted()
      toast.success(`Inserted “${result.title}”`)
      setPrompt('')
      setTitle('')
      onOpenChange(false)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Video generation failed.')
    } finally {
      setIsGenerating(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
      <DialogContent className="sm:max-w-xl border-0 shadow-2xl">
        <DialogHeader>
          <div className="mb-2 flex size-10 items-center justify-center rounded-xl bg-accent-soft text-accent-deep">
            <Film className="size-5" />
          </div>
          <DialogTitle className="font-serif text-2xl">Generate an HTML video</DialogTitle>
          <DialogDescription>
            AI will turn content from “{documentTitle}” into deterministic HTML motion, render it frame by frame, and insert the MP4 here.
          </DialogDescription>
        </DialogHeader>

        {isGenerating ? (
          <div className="flex min-h-64 flex-col items-center justify-center gap-5 py-8 text-center">
            <div className="relative flex size-16 items-center justify-center rounded-2xl bg-accent-soft">
              <Loader2 className="size-7 animate-spin text-accent" />
              <Sparkles className="absolute -right-2 -top-2 size-5 text-accent-deep" />
            </div>
            <div>
              <p className="font-medium text-foreground">Creating your video</p>
              <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                {PROGRESS_MESSAGES[progressIndex]}
              </p>
            </div>
            <div className="h-1.5 w-64 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-accent transition-all duration-700"
                style={{ width: `${((progressIndex + 1) / PROGRESS_MESSAGES.length) * 100}%` }}
              />
            </div>
            <p className="text-xs text-muted-foreground">Rendering usually takes one to three minutes.</p>
          </div>
        ) : (
          <div className="space-y-4 pt-2">
            <div>
              <label className="mb-1.5 block text-sm font-medium" htmlFor="html-video-prompt">What should the video communicate?</label>
              <Textarea
                id="html-video-prompt"
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                placeholder="Animate the three most important ideas from the executive summary as a calm, editorial explainer."
                rows={5}
                autoFocus
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium" htmlFor="html-video-title">Title <span className="font-normal text-muted-foreground">(optional)</span></label>
              <Input id="html-video-title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Executive summary in motion" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1.5 block text-sm font-medium" htmlFor="html-video-ratio">Format</label>
                <select
                  id="html-video-ratio"
                  value={aspectRatio}
                  onChange={(event) => setAspectRatio(event.target.value as typeof aspectRatio)}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="landscape">Landscape · 16:9</option>
                  <option value="portrait">Portrait · 9:16</option>
                  <option value="square">Square · 1:1</option>
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium" htmlFor="html-video-duration">Duration</label>
                <select
                  id="html-video-duration"
                  value={duration}
                  onChange={(event) => setDuration(Number(event.target.value))}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value={5}>5 seconds</option>
                  <option value={8}>8 seconds</option>
                  <option value={12}>12 seconds</option>
                  <option value={15}>15 seconds</option>
                </select>
              </div>
            </div>
            {error && (
              <div className="rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                {error}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={close}>Cancel</Button>
              <Button onClick={generate} disabled={!prompt.trim()} className="gap-2">
                <Sparkles className="size-4" />
                Generate and insert
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
