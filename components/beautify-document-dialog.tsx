'use client'

import { type ChangeEvent, useEffect, useState } from 'react'
import { Loader2, RotateCcw, Wand2 } from 'lucide-react'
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

interface BeautifyDocumentDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onTransform: (template: BeautifyTemplateId, instructions: string) => Promise<void>
  isTransforming: boolean
}

export function BeautifyDocumentDialog({
  open,
  onOpenChange,
  onTransform,
  isTransforming,
}: BeautifyDocumentDialogProps) {
  const [template, setTemplate] = useState<BeautifyTemplateId>('auto')
  const [instructions, setInstructions] = useState('')
  const selectedTemplate = getBeautifyTemplate(template)

  useEffect(() => {
    if (!open) {
      setTemplate('auto')
      setInstructions('')
    }
  }, [open])

  return (
    <Dialog open={open} onOpenChange={(next: boolean) => {
      if (!isTransforming) onOpenChange(next)
    }}>
      <DialogContent className="sm:max-w-4xl">
        <DialogHeader>
          <div className="mb-1 flex size-10 items-center justify-center rounded-full bg-accent-soft text-accent">
            <Wand2 className="size-5" />
          </div>
          <DialogTitle>Beautify with AI</DialogTitle>
          <DialogDescription>
            Transform this document into a polished editable HTML layout. The current
            version is saved first, so you can restore it from Version History or
            from a private rollback copy in your library.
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
              disabled={isTransforming}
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
              disabled={isTransforming}
              rows={4}
              placeholder="Optional: make it feel like a board memo, use a quieter palette, turn it into slides, preserve the table structure..."
            />
          </div>

          <div className="flex gap-3 rounded-md border bg-muted/50 p-3 text-sm text-muted-foreground">
            <RotateCcw className="mt-0.5 size-4 shrink-0 text-accent" />
            <div className="space-y-1">
              <p>
                Rollback is automatic: the pre-transform document is saved to
                Version History before the AI call runs. If that snapshot cannot
                be saved, we create a private rollback copy instead.
              </p>
              <p>
                Existing comment anchors may not line up after the layout changes.
              </p>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isTransforming}
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={() => onTransform(template, instructions)}
            disabled={isTransforming}
          >
            {isTransforming ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Beautifying...
              </>
            ) : (
              <>
                <Wand2 className="size-4" />
                Transform document
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
