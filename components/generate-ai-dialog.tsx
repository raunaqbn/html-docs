'use client'

import { useState } from 'react'
import { Loader2, Sparkles } from 'lucide-react'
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
import { generateDocumentWithAi } from '@/lib/actions/documents'

interface GenerateAiDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onGenerated: () => void
  /**
   * Open the generated document in a new tab instead of redirecting the
   * current one. Matches ImportDialog's openInNewTab so the dashboard can
   * stay put while editing happens elsewhere.
   */
  openInNewTab?: boolean
}

export function GenerateAiDialog({
  open,
  onOpenChange,
  onGenerated,
  openInNewTab,
}: GenerateAiDialogProps) {
  const [title, setTitle] = useState('')
  const [prompt, setPrompt] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')
  const [showLoadingScreen, setShowLoadingScreen] = useState(false)

  const handleClose = () => {
    onOpenChange(false)
    setTitle('')
    setPrompt('')
    setError('')
  }

  const handleSubmit = async () => {
    if (!prompt.trim() || isLoading) return
    setIsLoading(true)
    setError('')
    try {
      const document = await generateDocumentWithAi(prompt, title || undefined)
      setShowLoadingScreen(true)
      handleClose()
      onGenerated()
      setTimeout(() => {
        if (openInNewTab) {
          window.open(`/documents/${document.id}`, '_blank', 'noopener')
          setShowLoadingScreen(false)
        } else {
          window.location.href = `/documents/${document.id}`
        }
      }, 500)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to generate document.')
      setIsLoading(false)
    }
  }

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(o) => {
          if (!o) handleClose()
          else onOpenChange(true)
        }}
      >
        <DialogContent className="sm:max-w-xl border-0 shadow-2xl max-h-[90vh] overflow-hidden flex flex-col">
          <DialogHeader className="pb-4">
            <p className="eyebrow mb-1">New Document</p>
            <DialogTitle className="font-serif text-2xl">Generate with AI</DialogTitle>
            <DialogDescription className="text-muted-foreground">
              Describe what you want and the AI will draft a polished HTML document you can edit.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-5 py-2 flex-1 overflow-y-auto">
            <div className="space-y-2">
              <label htmlFor="ai-title" className="text-sm font-medium">
                Page Title
              </label>
              <Input
                id="ai-title"
                placeholder="Enter a title for your page"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={isLoading}
                className="bg-muted/50 border-0 focus-visible:ring-1 focus-visible:ring-accent"
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="ai-prompt" className="text-sm font-medium">
                Brief
              </label>
              <Textarea
                id="ai-prompt"
                placeholder="Describe the document. For example: A one-page launch plan for a new mobile app, with goals, milestones, risks, and a 90-day timeline."
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                disabled={isLoading}
                className="h-[200px] max-h-[200px] bg-muted/50 border-0 focus-visible:ring-1 focus-visible:ring-accent text-sm resize-none overflow-auto"
              />
              <p className="text-xs text-muted-foreground">
                Generation can take 1-3 minutes. The output is a fully editable HTML document.
              </p>
            </div>
          </div>

          <div
            className="flex items-center justify-end gap-3 pt-4 border-t"
            style={{ borderColor: 'var(--border)' }}
          >
            {error && (
              <p className="mr-auto max-w-[320px] text-xs text-destructive">{error}</p>
            )}
            <Button variant="ghost" onClick={handleClose} disabled={isLoading}>
              Cancel
            </Button>
            <button
              onClick={handleSubmit}
              disabled={!prompt.trim() || isLoading}
              className="flex items-center gap-2 px-4 py-2 rounded-lg bg-foreground text-background hover:bg-foreground/90 transition-colors text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isLoading ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Generating...
                </>
              ) : (
                <>
                  <Sparkles className="size-4" />
                  Generate
                </>
              )}
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {showLoadingScreen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[100] flex items-center justify-center">
          <div className="bg-background rounded-2xl shadow-2xl p-8 flex flex-col items-center gap-6 max-w-sm mx-4">
            <div className="relative size-16">
              <div className="absolute inset-0 rounded-full border-4 border-border"></div>
              <div className="absolute inset-0 rounded-full border-4 border-transparent border-t-accent border-r-accent animate-spin"></div>
            </div>
            <div className="text-center space-y-2">
              <h2 className="text-lg font-semibold">Spinning up your HTML Doc</h2>
              <p className="text-sm text-muted-foreground">Setting everything up for you...</p>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
