'use client'

import { type ChangeEvent, useEffect, useRef, useState } from 'react'
import { Check, Loader2, RotateCcw, Wand2, X, ArrowLeft } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import {
  BEAUTIFY_TEMPLATES,
  getBeautifyTemplate,
  type BeautifyTemplateId,
} from '@/lib/beautify-templates'
import { previewBeautify } from '@/lib/actions/documents'

interface BeautifyDocumentDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Called when the user accepts the preview and wants to apply it. */
  onTransform: (template: BeautifyTemplateId, instructions: string) => Promise<void>
  isTransforming: boolean
  documentId: string
}

type Phase = 'configure' | 'generating' | 'preview'

export function BeautifyDocumentDialog({
  open,
  onOpenChange,
  onTransform,
  isTransforming,
  documentId,
}: BeautifyDocumentDialogProps) {
  const [template, setTemplate] = useState<BeautifyTemplateId>('auto')
  const [instructions, setInstructions] = useState('')
  const [phase, setPhase] = useState<Phase>('configure')
  const [previewHtml, setPreviewHtml] = useState<string | null>(null)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const selectedTemplate = getBeautifyTemplate(template)
  const iframeRef = useRef<HTMLIFrameElement>(null)

  useEffect(() => {
    if (!open) {
      setTemplate('auto')
      setInstructions('')
      setPhase('configure')
      setPreviewHtml(null)
      setPreviewError(null)
    }
  }, [open])

  const handleGeneratePreview = async () => {
    setPhase('generating')
    setPreviewError(null)
    const result = await previewBeautify(documentId, template, instructions)
    if (!result.ok) {
      setPreviewError(result.error)
      setPhase('configure')
      return
    }
    setPreviewHtml(result.html)
    setPhase('preview')
  }

  const handleAccept = async () => {
    await onTransform(template, instructions)
  }

  const handleBack = () => {
    setPhase('configure')
    setPreviewHtml(null)
  }

  const busy = phase === 'generating' || isTransforming

  // Preview phase: full-screen overlay with the beautified HTML
  if (phase === 'preview' && previewHtml) {
    return (
      <div className="fixed inset-0 z-[9999] flex flex-col bg-background">
        {/* Header bar */}
        <div
          className="flex items-center justify-between border-b px-6 py-3 shrink-0"
          style={{ borderColor: 'var(--border)' }}
        >
          <div className="flex items-center gap-3">
            <button
              onClick={handleBack}
              disabled={isTransforming}
              className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm transition-colors hover:bg-muted/60 disabled:opacity-50"
              style={{ borderColor: 'var(--border)' }}
            >
              <ArrowLeft className="size-3.5" />
              Back
            </button>
            <div>
              <h2 className="text-sm font-semibold">Preview: Beautified Document</h2>
              <p className="text-xs text-muted-foreground">
                {selectedTemplate.label}
                {instructions ? ' · Custom instructions applied' : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isTransforming}
            >
              Cancel
            </Button>
            <Button
              onClick={handleAccept}
              disabled={isTransforming}
            >
              {isTransforming ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Applying…
                </>
              ) : (
                <>
                  <Check className="size-4" />
                  Apply to Document
                </>
              )}
            </Button>
          </div>
        </div>

        {/* Preview iframe — fills the rest of the screen */}
        <div className="flex-1 min-h-0 overflow-hidden bg-white">
          <iframe
            ref={iframeRef}
            title="Beautify Preview"
            className="w-full h-full border-0"
            srcDoc={`<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <style>
    body { margin: 0; }
  </style>
</head>
<body>${previewHtml}</body>
</html>`}
            sandbox="allow-same-origin allow-scripts"
          />
        </div>
      </div>
    )
  }

  // Configure phase: template picker + instructions
  return (
    <Dialog open={open} onOpenChange={(next: boolean) => {
      if (!busy) onOpenChange(next)
    }}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <div className="mb-1 flex size-10 items-center justify-center rounded-full bg-accent-soft text-accent">
            <Wand2 className="size-5" />
          </div>
          <DialogTitle>Beautify with AI</DialogTitle>
          <DialogDescription>
            Choose a template and optionally add instructions. You&apos;ll see a
            full preview before anything changes.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <label className="text-sm font-medium text-foreground">
              Template
            </label>
            <Select
              value={template}
              onValueChange={(value: string) => setTemplate(value as BeautifyTemplateId)}
              disabled={busy}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {BEAUTIFY_TEMPLATES.map((option) => (
                  <SelectItem key={option.id} value={option.id}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-sm text-muted-foreground">
              {selectedTemplate.description}
            </p>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium text-foreground">
              Extra instructions
            </label>
            <Textarea
              value={instructions}
              onChange={(event: ChangeEvent<HTMLTextAreaElement>) => setInstructions(event.target.value)}
              disabled={busy}
              rows={3}
              placeholder="Optional: make it feel like a board memo, use a quieter palette, turn it into slides…"
            />
          </div>

          {previewError && (
            <p className="text-sm text-destructive">{previewError}</p>
          )}

          <div className="flex gap-3 rounded-md border bg-muted/50 p-3 text-sm text-muted-foreground">
            <RotateCcw className="mt-0.5 size-4 shrink-0 text-accent" />
            <p>
              You&apos;ll preview the result before applying. The current document
              is saved to Version History first, so you can always roll back.
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={busy}
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={handleGeneratePreview}
            disabled={busy}
          >
            {phase === 'generating' ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Generating preview…
              </>
            ) : (
              <>
                <Wand2 className="size-4" />
                Generate Preview
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
