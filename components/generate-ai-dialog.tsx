'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { FileText, Loader2, Paperclip, Sparkles, X } from 'lucide-react'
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
import type { GenerateAppendixFile } from '@/lib/types'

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

const GENERATION_STEPS = [
  'Reading your brief and picking a document pattern.',
  'Drafting structure, sections, and supporting copy.',
  'Polishing typography and layout for an editorial look.',
  'Importing the generated HTML into editable regions.',
  'Finishing setup and preparing the editor.',
]

const EXAMPLE_PROMPTS: Array<{ label: string; prompt: string }> = [
  {
    label: 'Launch plan',
    prompt:
      'A one-page launch plan for a new mobile app called Loop. Include goals, target users, key milestones, risks, and a 90-day timeline.',
  },
  {
    label: 'Project brief',
    prompt:
      'A project brief for redesigning our marketing site. Include problem, objectives, scope, success metrics, stakeholders, and rough timeline.',
  },
  {
    label: 'Meeting agenda',
    prompt:
      'A meeting agenda for a 60-minute Q3 planning kickoff. Include attendees, objectives, time-boxed agenda items, pre-reads, and decisions to make.',
  },
]

const MAX_APPENDIX_FILES = 10
const MAX_APPENDIX_FILE_BYTES = 1_000_000 // 1MB per file
const TEXT_FILE_EXTENSIONS = [
  '.txt', '.md', '.markdown', '.html', '.htm', '.csv', '.tsv', '.json',
  '.yml', '.yaml', '.xml', '.log', '.rtf',
]

type AppendixUpload = GenerateAppendixFile & { id: string; size: number }

function isLikelyTextFile(file: File): boolean {
  if (file.type.startsWith('text/')) return true
  if (file.type === 'application/json') return true
  if (file.type === 'application/xml') return true
  const name = file.name.toLowerCase()
  return TEXT_FILE_EXTENSIONS.some((ext) => name.endsWith(ext))
}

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
      if (!isLikelyTextFile(file)) {
        rejected.push(`${file.name} (only text-based files: txt, md, html, csv, json, etc.)`)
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
      } catch (e) {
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
    try {
      const payload = appendix.map(({ name, mimeType, content }) => ({
        name,
        mimeType,
        content,
      }))
      const document = await generateDocumentWithAi(prompt, title, payload)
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

            <div className="space-y-2">
              <label htmlFor="ai-prompt" className="text-sm font-medium">
                Brief
              </label>
              <Textarea
                id="ai-prompt"
                placeholder="Describe the document you want. The more specific you are about sections, audience, and tone, the closer the draft will land."
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                disabled={isLoading}
                className="h-[180px] max-h-[200px] bg-muted/50 border-0 focus-visible:ring-1 focus-visible:ring-accent text-sm resize-none overflow-auto"
              />
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-xs text-muted-foreground">Try:</span>
                {EXAMPLE_PROMPTS.map((example) => (
                  <button
                    key={example.label}
                    type="button"
                    onClick={() => setPrompt(example.prompt)}
                    disabled={isLoading}
                    className="text-xs px-2.5 py-1 rounded-full border border-border text-muted-foreground hover:text-foreground hover:border-accent/50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {example.label}
                  </button>
                ))}
              </div>
            </div>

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
                Attach text-based files (txt, md, html, csv, json) for the AI to use as context.
                Max {MAX_APPENDIX_FILES} files, 1MB each.
              </p>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".txt,.md,.markdown,.html,.htm,.csv,.tsv,.json,.yml,.yaml,.xml,.log,.rtf,text/*,application/json,application/xml"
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
