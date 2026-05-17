'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { FileText, Loader2, Paperclip, Sparkles, X, SkipForward, ArrowRight, RotateCcw } from 'lucide-react'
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
import {
  generateDocumentWithAi,
  analyzePromptForQuestions,
  refineGeneratePrompt,
} from '@/lib/actions/documents'
import type { GenerateAppendixFile, RefineQuestion } from '@/lib/types'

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

type RefinePhase =
  | 'idle'
  | 'analyzing'
  | 'asking'
  | 'refining'
  | 'review'

interface QAEntry {
  question: string
  answer: string
  skipped: boolean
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

  // Refine chat state
  const [refinePhase, setRefinePhase] = useState<RefinePhase>('idle')
  const [questions, setQuestions] = useState<RefineQuestion[]>([])
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0)
  const [qaHistory, setQaHistory] = useState<QAEntry[]>([])
  const [currentAnswer, setCurrentAnswer] = useState('')
  const [refinedPrompt, setRefinedPrompt] = useState<string | null>(null)
  const [originalPrompt, setOriginalPrompt] = useState('')
  const answerInputRef = useRef<HTMLInputElement | null>(null)
  const chatEndRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!isLoading) return
    setProgressStep(0)
    const interval = window.setInterval(() => {
      setProgressStep((step) => Math.min(step + 1, GENERATION_STEPS.length - 1))
    }, 18_000)
    return () => window.clearInterval(interval)
  }, [isLoading])

  useEffect(() => {
    if (refinePhase === 'asking') {
      answerInputRef.current?.focus()
    }
  }, [refinePhase, currentQuestionIndex])

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [qaHistory, refinePhase, currentQuestionIndex])

  const resetRefineState = () => {
    setRefinePhase('idle')
    setQuestions([])
    setCurrentQuestionIndex(0)
    setQaHistory([])
    setCurrentAnswer('')
    setRefinedPrompt(null)
    setOriginalPrompt('')
  }

  const handleClose = () => {
    onOpenChange(false)
    setTitle('')
    setPrompt('')
    setAppendix([])
    setError('')
    setProgressStep(0)
    resetRefineState()
  }

  const handleStartRefine = async () => {
    if (!prompt.trim() || isLoading) return
    setError('')
    setOriginalPrompt(prompt)
    setRefinePhase('analyzing')
    try {
      const result = await analyzePromptForQuestions({
        prompt: prompt.trim(),
        title: title.trim() || undefined,
      })
      if (result.length === 0) {
        // Brief is already detailed — skip to direct refinement
        setRefinePhase('refining')
        const refined = await refineGeneratePrompt({
          prompt: prompt.trim(),
          title: title.trim() || undefined,
        })
        setRefinedPrompt(refined)
        setRefinePhase('review')
      } else {
        setQuestions(result)
        setCurrentQuestionIndex(0)
        setRefinePhase('asking')
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to analyze prompt.')
      setRefinePhase('idle')
    }
  }

  const submitAnswer = () => {
    const answer = currentAnswer.trim()
    if (!answer) return
    const q = questions[currentQuestionIndex]
    const entry: QAEntry = { question: q.question, answer, skipped: false }
    const updatedHistory = [...qaHistory, entry]
    setQaHistory(updatedHistory)
    setCurrentAnswer('')
    advanceOrFinish(updatedHistory)
  }

  const skipQuestion = () => {
    const q = questions[currentQuestionIndex]
    const entry: QAEntry = { question: q.question, answer: '', skipped: true }
    const updatedHistory = [...qaHistory, entry]
    setQaHistory(updatedHistory)
    setCurrentAnswer('')
    advanceOrFinish(updatedHistory)
  }

  const advanceOrFinish = async (history: QAEntry[]) => {
    const nextIndex = currentQuestionIndex + 1
    if (nextIndex < questions.length) {
      setCurrentQuestionIndex(nextIndex)
    } else {
      // All questions answered/skipped — generate refined prompt
      setRefinePhase('refining')
      try {
        const answers = history
          .filter((e) => !e.skipped)
          .map((e) => ({ question: e.question, answer: e.answer }))
        const refined = await refineGeneratePrompt({
          prompt: originalPrompt.trim(),
          title: title.trim() || undefined,
          answers,
        })
        setRefinedPrompt(refined)
        setRefinePhase('review')
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to refine prompt.')
        setRefinePhase('idle')
      }
    }
  }

  const acceptRefinement = () => {
    if (refinedPrompt) {
      setPrompt(refinedPrompt)
    }
    resetRefineState()
  }

  const dismissRefinement = () => {
    setPrompt(originalPrompt)
    resetRefineState()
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
    resetRefineState()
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

  const isInRefineFlow = refinePhase !== 'idle'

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
                disabled={isLoading || isInRefineFlow}
                className="bg-muted/50 border-0 focus-visible:ring-1 focus-visible:ring-accent"
              />
            </div>

            {/* Brief */}
            <div className="space-y-2">
              <label htmlFor="ai-prompt" className="text-sm font-medium">
                Brief
              </label>
              <Textarea
                id="ai-prompt"
                placeholder="Describe the document you want. The more specific you are about sections, audience, and tone, the closer the draft will land."
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                disabled={isLoading || isInRefineFlow}
                className="h-[180px] max-h-[200px] bg-muted/50 border-0 focus-visible:ring-1 focus-visible:ring-accent text-sm resize-none overflow-auto"
              />
              {!isInRefineFlow && !isLoading && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleStartRefine}
                    disabled={!prompt.trim()}
                    className="flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full border border-border text-muted-foreground hover:text-accent hover:border-accent/50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Sparkles className="size-3" />
                    Refine with AI
                  </button>
                  <span className="text-[10px] text-muted-foreground">
                    Answer a few quick questions to improve your brief
                  </span>
                </div>
              )}
            </div>

            {/* Refine chat flow */}
            {isInRefineFlow && (
              <div className="space-y-3">
                <div className="flex items-center gap-2 mb-1">
                  <Sparkles className="size-3.5 text-accent" />
                  <span className="text-xs font-medium text-accent">Refining your brief</span>
                  {refinePhase !== 'review' && (
                    <button
                      type="button"
                      onClick={dismissRefinement}
                      className="ml-auto text-[10px] text-muted-foreground hover:text-foreground transition-colors"
                    >
                      Cancel
                    </button>
                  )}
                </div>

                <div className="space-y-2.5">
                  {/* Completed Q&A entries */}
                  {qaHistory.map((entry, i) => (
                    <div key={i} className="space-y-1.5">
                      <div className="flex items-start gap-2">
                        <div className="size-5 shrink-0 rounded-full bg-accent/10 flex items-center justify-center mt-0.5">
                          <Sparkles className="size-2.5 text-accent" />
                        </div>
                        <p className="text-sm text-foreground">{entry.question}</p>
                      </div>
                      <div className="ml-7">
                        {entry.skipped ? (
                          <span className="text-xs text-muted-foreground italic">Skipped</span>
                        ) : (
                          <p className="text-sm text-muted-foreground">{entry.answer}</p>
                        )}
                      </div>
                    </div>
                  ))}

                  {/* Current question */}
                  {refinePhase === 'asking' && questions[currentQuestionIndex] && (
                    <div className="space-y-2">
                      <div className="flex items-start gap-2">
                        <div className="size-5 shrink-0 rounded-full bg-accent/10 flex items-center justify-center mt-0.5">
                          <Sparkles className="size-2.5 text-accent" />
                        </div>
                        <p className="text-sm text-foreground">
                          {questions[currentQuestionIndex].question}
                        </p>
                      </div>
                      <div className="ml-7 flex items-center gap-2">
                        <Input
                          ref={answerInputRef}
                          value={currentAnswer}
                          onChange={(e) => setCurrentAnswer(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && currentAnswer.trim()) {
                              e.preventDefault()
                              submitAnswer()
                            }
                          }}
                          placeholder="Type your answer..."
                          className="h-8 text-sm bg-muted/50 border-0 focus-visible:ring-1 focus-visible:ring-accent flex-1"
                        />
                        <button
                          type="button"
                          onClick={submitAnswer}
                          disabled={!currentAnswer.trim()}
                          className="size-8 shrink-0 flex items-center justify-center rounded-md bg-foreground text-background hover:bg-foreground/90 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                          aria-label="Submit answer"
                        >
                          <ArrowRight className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={skipQuestion}
                          className="flex items-center gap-1 text-xs px-2 py-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors shrink-0"
                        >
                          <SkipForward className="size-3" />
                          Skip
                        </button>
                      </div>
                      <div className="ml-7">
                        <span className="text-[10px] text-muted-foreground">
                          Question {currentQuestionIndex + 1} of {questions.length}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Loading states */}
                  {refinePhase === 'analyzing' && (
                    <div className="flex items-center gap-2 py-2">
                      <Loader2 className="size-4 animate-spin text-accent" />
                      <span className="text-sm text-muted-foreground">Analyzing your brief...</span>
                    </div>
                  )}

                  {refinePhase === 'refining' && (
                    <div className="flex items-center gap-2 py-2">
                      <Loader2 className="size-4 animate-spin text-accent" />
                      <span className="text-sm text-muted-foreground">Writing a refined brief...</span>
                    </div>
                  )}

                  {/* Refined prompt review */}
                  {refinePhase === 'review' && refinedPrompt && (
                    <div className="space-y-3">
                      <div className="rounded-lg border-l-4 border-l-accent bg-accent/5 p-3">
                        <p className="text-xs font-medium text-accent mb-2 flex items-center gap-1.5">
                          <Sparkles className="size-3" />
                          Refined brief
                        </p>
                        <p className="text-sm text-foreground whitespace-pre-wrap leading-relaxed">
                          {refinedPrompt}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={acceptRefinement}
                          className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md bg-foreground text-background hover:bg-foreground/90 transition-colors font-medium"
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
                        <button
                          type="button"
                          onClick={() => {
                            resetRefineState()
                            handleStartRefine()
                          }}
                          className="flex items-center gap-1 text-xs px-2 py-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors ml-auto"
                        >
                          <RotateCcw className="size-3" />
                          Try again
                        </button>
                      </div>
                    </div>
                  )}

                  <div ref={chatEndRef} />
                </div>
              </div>
            )}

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
              disabled={!title.trim() || !prompt.trim() || isLoading || (isInRefineFlow && refinePhase !== 'review')}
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
