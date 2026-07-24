'use client'

import { useState, useTransition } from 'react'
import { Clipboard, ExternalLink, Film, Sparkles } from 'lucide-react'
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
import { createVideoProductionProjectAction } from '@/lib/actions/video-production'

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
  const [duration, setDuration] = useState(7)
  const [voiceProfile, setVoiceProfile] = useState<'warm-teacher' | 'precise-engineer' | 'gentle-guide' | 'energetic-coach'>('warm-teacher')
  const [error, setError] = useState('')
  const [project, setProject] = useState<{ compositionId: string; studioUrl: string; agentCommand: string } | null>(null)
  const [isPending, startTransition] = useTransition()

  const createProject = async () => {
    if (!prompt.trim()) return
    setError('')
    try {
      const result = await createVideoProductionProjectAction({
        documentId,
        prompt,
        title,
        aspectRatio,
        targetMinutes: duration,
        afterRegionKey,
        voiceProfile,
      })
      setProject(result)
      toast.success('Private video project created')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create the production project.')
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl border-0 shadow-2xl">
        <DialogHeader>
          <div className="mb-2 flex size-10 items-center justify-center rounded-xl bg-accent-soft text-accent-deep">
            <Film className="size-5" />
          </div>
          <DialogTitle className="font-serif text-2xl">Create an explanatory video</DialogTitle>
          <DialogDescription>
            Start a persistent private production project for “{documentTitle}”. Your local Codex or Claude session authors and renders it; HTML Docs keeps the storyboard, captions, versions, player, and review context.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 pt-2">
          <div className="rounded-lg border border-accent/25 bg-accent-soft/50 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
            Creating this project never publishes it. Provider keys and source files remain local; only explicit project versions and finished media are uploaded.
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
              <label className="mb-1.5 block text-sm font-medium" htmlFor="html-video-duration">Lesson depth</label>
              <select
                id="html-video-duration"
                value={duration}
                onChange={(event) => setDuration(Number(event.target.value))}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value={4}>Focused · about 4 minutes</option>
                <option value={7}>Detailed · about 7 minutes</option>
                <option value={10}>Deep · about 10 minutes</option>
                <option value={15}>Long-form · about 15 minutes</option>
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium" htmlFor="html-video-voice">Teaching voice</label>
            <select id="html-video-voice" value={voiceProfile} onChange={(event) => setVoiceProfile(event.target.value as typeof voiceProfile)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
              <option value="warm-teacher">Warm teacher · patient and conversational</option>
              <option value="precise-engineer">Precise engineer · measured and exact</option>
              <option value="gentle-guide">Gentle guide · soft and reassuring</option>
              <option value="energetic-coach">Energetic coach · upbeat, not promotional</option>
            </select>
          </div>
          {project && (
            <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3">
              <p className="text-sm font-medium text-emerald-800 dark:text-emerald-300">Private production project ready</p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                Open Guided Studio now, or let the HTML Docs skill pull the queued brief by project ID.
              </p>
              <code className="mt-2 block overflow-x-auto rounded-md bg-background/70 px-2 py-1.5 text-[11px]">{project.agentCommand}</code>
              <div className="mt-3 flex gap-2">
                <Button asChild size="sm"><a href={project.studioUrl}><ExternalLink className="mr-1.5 size-3.5" /> Open Studio</a></Button>
                <Button size="sm" variant="outline" onClick={async () => {
                  await navigator.clipboard.writeText(project.agentCommand)
                  toast.success('Agent command copied')
                }}><Clipboard className="mr-1.5 size-3.5" /> Copy command</Button>
              </div>
            </div>
          )}
          {error && (
            <div className="rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {error}
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>{project ? 'Done' : 'Cancel'}</Button>
            {!project && <Button onClick={() => startTransition(createProject)} disabled={!prompt.trim() || isPending} className="gap-2">
              <Sparkles className="size-4" />
              {isPending ? 'Creating…' : 'Create private project'}
            </Button>}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
