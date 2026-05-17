'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronDown, FileText, Loader2, Paperclip, Sparkles, X } from 'lucide-react'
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
import { generateDocumentWithAi, refineGeneratePrompt } from '@/lib/actions/documents'
import type { GenerateAppendixFile, GenerateAiOptions } from '@/lib/types'

interface GenerateAiDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onGenerated: () => void
  openInNewTab?: boolean
}

const GENERATION_STEPS = [
  'Reading your brief and picking a document pattern.',
  'Drafting structure, sections, and supporting copy.',
  'Polishing typography and layout for an editorial look.',
  'Importing the generated HTML into editable regions.',
  'Finishing setup and preparing the editor.',
]

const MAX_APPENDIX_FILES = 10
const MAX_APPENDIX_FILE_BYTES = 1_000_000
type AppendixUpload = GenerateAppendixFile & { id: string; size: number }

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function GenerateAiDialog({
  open,
  onOpenChange,
  onGenerated,
  openInNewTab,
}: GenerateAiDialogProps) {
  const router = useRouter()
  const [title, setTitle] = useState('')
  const [prompt, setPrompt] = useState('')
  const [appendix, setAppendix] = useState<AppendixUpload[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')
  const [showLoadingScreen, setShowLoadingScreen] = useState(false)
  const [progressStep, setProgressStep] = useState(0)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  // Structured hint fields
  const [documentType, setDocumentType] = useState('')
  const [designInspiration, setDesignInspiration] = useState('')
  const [structure, setStructure] = useState('')
  const [audience, setAudience] = useState('')
  const [showDetails, setShowDetails] = useState(false)

  // Refine prompt state
  const [isRefining, setIsRefining] = useState(false)
  const [refinedPrompt, setRefinedPrompt] = useState<string | null>(null)
  const [originalPrompt, setOriginalPrompt] = useState('')

  useEffect(() => {
    if (!isLoading) return
    setProgressStep(0)
    const interval = window.setInterval(() => {
      setProgressStep((step) => Math.min(step + 1, GENERATION_STEPS.length - 1))
    }, 18_000)
    return () => window.clearInterval(interval)
  }, [isLoading])

  const handleClose = () => {
    onOpenChange(false)
    setTitle('')
    setPrompt('')
    setAppendix([])
    setError('')
    setProgressStep(0)
    setDocumentType('')
    setDesignInspiration('')
    setStructure('')
    setAudience('')
    setShowDetails(false)
    setRefinedPrompt(null)
    setOriginalPrompt('')
  }

  const getOptions = (): GenerateAiOptions | undefined => {
    const opts: GenerateAiOptions = {}
    if (documentType.trim()) opts.documentType = documentType.trim()
    if (designInspiration.trim()) opts.designInspiration = designInspiration.trim()
    if (structure.trim()) opts.structure = structure.trim()
    if (audience.trim()) opts.audience = audience.trim()
    return Object.keys(opts).length > 0 ? opts : undefined
  }

  const handleRefine = async () => {
    if (!prompt.trim() || isRefining || isLoading) return
    setIsRefining(true)
    setError('')
    try {
      const refined = await refineGeneratePrompt({
        prompt: prompt.trim(),
        title: title.trim() || undefined,
        options: getOptions(),
      })
      setOriginalPrompt(prompt)
      setRefinedPrompt(refined)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to refine prompt.')
    } finally {
      setIsRefining(false)
    }
  }

  const acceptRefinement = () => {
    if (refinedPrompt) {
      setPrompt(refinedPrompt)
      setRefinedPrompt(null)
      setOriginalPrompt('')
    }
  }

  const dismissRefinement = () => {
    setPrompt(originalPrompt)
    setRefinedPrompt(null)
    setOriginalPrompt('')
  }

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return
    setError('')
    const incoming: AppendixUpload[] = []
    const rejected: string[] = []
    for (const file of Array.from(files)) {
      if (appendix.length + incoming.length >= MAX_APPENDIX_FILES) {
        rejected.push(`${file.name} (max ${MAX_APPENDIX_FILES} files)`)
        continue
      }
      if (file.size > MAX_APPENDIX_FILE_BYTES) {
        rejected.push(`${file.name} (over ${formatBytes(MAX_APPENDIX_FILE_BYTES)})`)
        continue
      }
      try {
        const content = await file.text()
        incoming.push({
          id: `${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(36).slice(2, 8)}`,
          name: file.name,
          mimeType: file.type || undefined,
          content,
          size: file.size,
        })
      } catch {
        rejected.push(`${file.name} (could not read)`)
      }
    }
    if (incoming.length > 0) setAppendix((prev) => [...prev, ...incoming])
    if (rejected.length > 0) setError(`Skipped: ${rejected.join(', ')}`)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const removeAppendix = (id: string) => {
    setAppendix((prev) => prev.filter((f) => f.id !== id))
  }

  const handleSubmit = async () => {
    if (!title.trim() || !prompt.trim() || isLoading) return
    setIsLoading(true)
    setError('')
    setRefinedPrompt(null)
    try {
      const payload = appendix.map(({ name, mimeType, content }) => ({
        name,
        mimeType,
        content,
      }))
      const document = await generateDocumentWithAi(prompt, title, payload, getOptions())
      setShowLoadingScreen(true)
      handleClose()
      onGenerated()
      setTimeout(() => {
        if (openInNewTab) {
          window.open(`/documents/${document.id}`, '_blank', 'noopener')
          setShowLoadingScreen(false)
        } else {
          router.push(`/documents/${document.id}`)
        }
      }, 500)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to generate document.')
      setIsLoading(false)
    }
  }

  const hasAnyDetail = documentType || designInspiration || structure || audience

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
              Describe what you want and let AI create the first draft as a polished HTML page that you can edit.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-5 py-2 flex-1 overflow-y-auto">
            {isLoading && (
              <div
                className="rounded-xl border bg-background p-4"
                style={{ borderColor: 'var(--border)' }}
              >
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 size-9 shrink-0 rounded-full bg-accent/10 flex items-center justify-center">
                    <Loader2 className="size-5 animate-spin text-accent" />
                  </div>
                  <div className="min-w-0 space-y-2">
                    <div>
                      <p className="text-sm font-medium">Drafting your document</p>
                      <p className="text-xs text-muted-foreground">
                        Generation can take 1-3 minutes. You can leave this open.
                      </p>
                    </div>
                    <p className="text-sm text-foreground">{GENERATION_STEPS[progressStep]}</p>
                  </div>
                </div>
              </div>
            )}

            {/* Title */}
            <div className="space-y-2">
              <label htmlFor="ai-title" className="text-sm font-medium">
                Title
              </label>
              <Input
                id="ai-title"
                placeholder="Give your document a title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={isLoading}
                className="bg-muted/50 border-0 focus-visible:ring-1 focus-visible:ring-accent"
              />
            </div>

            {/* Brief */}
            <div className="space-y-2">
              <label htmlFor="ai-prompt" className="text-sm font-medium">
                Brief
              </label>
              <div className="relative">
                {refinedPrompt !== null ? (
                  <div className="space-y-2">
                    <div className="rounded-lg border-l-4 border-l-accent bg-accent/5 p-3">
                      <p className="text-xs font-medium text-accent mb-2 flex items-center gap-1.5">
                        <Sparkles className="size-3" />
                        AI-suggested refinement
                      </p>
                      <p className="text-sm text-foreground whitespace-pre-wrap leading-relaxed">
                        {refinedPrompt}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={acceptRefinement}
                        className="text-xs px-3 py-1.5 rounded-md bg-foreground text-background hover:bg-foreground/90 transition-colors font-medium"
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        onClick={dismissRefinement}
                        className="text-xs px-3 py-1.5 rounded-md border border-border text-muted-foreground hover:text-foreground hover:border-foreground/30 transition-colors"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                ) : (
                  <Textarea
                    id="ai-prompt"
                    placeholder="Describe the document you want. The more specific you are about sections, audience, and tone, the closer the draft will land."
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    disabled={isLoading}
                    className="h-[180px] max-h-[200px] bg-muted/50 border-0 focus-visible:ring-1 focus-visible:ring-accent text-sm resize-none overflow-auto"
                  />
                )}
              </div>
              {refinedPrompt === null && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleRefine}
                    disabled={!prompt.trim() || isRefining || isLoading}
                    className="flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full border border-border text-muted-foreground hover:text-accent hover:border-accent/50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {isRefining ? (
                      <>
                        <Loader2 className="size-3 animate-spin" />
                        Refining...
                      </>
                    ) : (
                      <>
                        <Sparkles className="size-3" />
                        Refine with AI
                      </>
                    )}
                  </button>
                  <span className="text-[10px] text-muted-foreground">
                    Get AI feedback on your brief before generating
                  </span>
                </div>
              )}
            </div>

            {/* Structured details */}
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => setShowDetails(!showDetails)}
                className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
              >
                <ChevronDown
                  className={`size-4 transition-transform ${showDetails ? '' : '-rotate-90'}`}
                />
                Help AI understand your doc
                {hasAnyDetail && !showDetails && (
                  <span className="ml-1 size-1.5 rounded-full bg-accent inline-block" />
                )}
              </button>

              {showDetails && (
                <div className="space-y-3 pl-1">
                  <div className="space-y-1.5">
                    <label htmlFor="ai-doc-type" className="text-xs font-medium text-muted-foreground">
                      Document type
                    </label>
                    <Input
                      id="ai-doc-type"
                      placeholder="e.g. Strategy doc, launch plan, RFC, project brief..."
                      value={documentType}
                      onChange={(e) => setDocumentType(e.target.value)}
                      disabled={isLoading}
                      className="h-8 text-sm bg-muted/50 border-0 focus-visible:ring-1 focus-visible:ring-accent"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="ai-design" className="text-xs font-medium text-muted-foreground">
                      Design inspiration
                    </label>
                    <Input
                      id="ai-design"
                      placeholder="e.g. Stripe docs, Linear changelog, Apple keynote style..."
                      value={designInspiration}
                      onChange={(e) => setDesignInspiration(e.target.value)}
                      disabled={isLoading}
                      className="h-8 text-sm bg-muted/50 border-0 focus-visible:ring-1 focus-visible:ring-accent"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="ai-structure" className="text-xs font-medium text-muted-foreground">
                      Structure / template
                    </label>
                    <Input
                      id="ai-structure"
                      placeholder="e.g. Amazon 6-pager, DACI framework, standard RFC..."
                      value={structure}
                      onChange={(e) => setStructure(e.target.value)}
                      disabled={isLoading}
                      className="h-8 text-sm bg-muted/50 border-0 focus-visible:ring-1 focus-visible:ring-accent"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="ai-audience" className="text-xs font-medium text-muted-foreground">
                      Audience
                    </label>
                    <Input
                      id="ai-audience"
                      placeholder="e.g. Engineering leadership, marketing team, board of directors..."
                      value={audience}
                      onChange={(e) => setAudience(e.target.value)}
                      disabled={isLoading}
                      className="h-8 text-sm bg-muted/50 border-0 focus-visible:ring-1 focus-visible:ring-accent"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Appendix */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-sm font-medium">
                  Appendix <span className="font-normal text-muted-foreground">(optional)</span>
                </label>
                <span className="text-xs text-muted-foreground">
                  {appendix.length}/{MAX_APPENDIX_FILES}
                </span>
              </div>
              <p className="text-xs text-muted-foreground leading-snug">
                Attach files to use as context. Max {MAX_APPENDIX_FILES} files, 1MB each.
              </p>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="*/*"
                onChange={(e) => handleFilesSelected(e.target.files)}
                disabled={isLoading || appendix.length >= MAX_APPENDIX_FILES}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isLoading || appendix.length >= MAX_APPENDIX_FILES}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-muted/30 px-3 py-3 text-sm text-muted-foreground hover:text-foreground hover:border-accent/50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Paperclip className="size-4" />
                {appendix.length === 0 ? 'Attach files' : 'Attach more files'}
              </button>
              {appendix.length > 0 && (
                <ul className="space-y-1.5">
                  {appendix.map((file) => (
                    <li
                      key={file.id}
                      className="flex items-center gap-2 rounded-md border border-border bg-muted/30 px-2.5 py-1.5"
                    >
                      <FileText className="size-4 shrink-0 text-muted-foreground" />
                      <div className="flex-1 min-w-0">
                        <div className="truncate text-xs font-medium">{file.name}</div>
                        <div className="text-[10px] text-muted-foreground">{formatBytes(file.size)}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeAppendix(file.id)}
                        disabled={isLoading}
                        className="rounded p-1 text-muted-foreground hover:text-foreground hover:bg-muted disabled:opacity-50"
                        aria-label={`Remove ${file.name}`}
                      >
                        <X className="size-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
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
              disabled={!title.trim() || !prompt.trim() || isLoading}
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
