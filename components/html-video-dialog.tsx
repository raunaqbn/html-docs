'use client'

import { useState } from 'react'
import { Clipboard, Film } from 'lucide-react'
import { toast } from 'sonner'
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
}

export function HtmlVideoDialog({
  open,
  onOpenChange,
  documentId,
  documentTitle,
  afterRegionKey,
}: HtmlVideoDialogProps) {
  const [prompt, setPrompt] = useState('')
  const [title, setTitle] = useState('')
  const [aspectRatio, setAspectRatio] = useState<'landscape' | 'portrait' | 'square'>('landscape')
  const [duration, setDuration] = useState(8)
  const [error, setError] = useState('')

  const copyForLocalAgent = async () => {
    if (!prompt.trim()) return
    setError('')
    const instruction = [
      'Use the html-docs skill to generate and insert a deterministic HTML video into my document.',
      `Document ID: ${documentId}`,
      `Document title: ${documentTitle}`,
      `Video brief: ${prompt.trim()}`,
      `Title: ${title.trim() || 'Choose an appropriate title'}`,
      `Format: ${aspectRatio}`,
      `Duration: ${duration} seconds`,
      `Insert after region: ${afterRegionKey || 'the final editable region'}`,
      'Run composition authoring, validation, Chromium capture, and FFmpeg locally in this Codex or Claude Code session. Then upload through the HTML Docs local-video API and insert the result. Do not ask HTML Docs or Vercel to render the media.',
    ].join('\n')
    try {
      await navigator.clipboard.writeText(instruction)
      toast.success('Copied instructions for Codex or Claude Code')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not copy the local-agent instructions.')
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl border-0 shadow-2xl">
        <DialogHeader>
          <div className="mb-2 flex size-10 items-center justify-center rounded-xl bg-accent-soft text-accent-deep">
            <Film className="size-5" />
          </div>
          <DialogTitle className="font-serif text-2xl">Generate an HTML video locally</DialogTitle>
          <DialogDescription>
            Codex or Claude Code will create and render this video on your computer, then upload only the finished MP4 and insert it into “{documentTitle}”.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 pt-2">
          <div className="rounded-lg border border-accent/25 bg-accent-soft/50 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
            Requires the HTML Docs skill and an authenticated HTML Docs API key in your local agent. Video rendering does not run on Vercel.
          </div>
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
                <option value={30}>30 seconds</option>
                <option value={60}>1 minute</option>
                <option value={180}>3 minutes</option>
              </select>
            </div>
          </div>
          {error && (
            <div className="rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {error}
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button onClick={copyForLocalAgent} disabled={!prompt.trim()} className="gap-2">
              <Clipboard className="size-4" />
              Copy for Codex or Claude
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
