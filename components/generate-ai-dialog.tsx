'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  ArrowLeft,
  ArrowRight,
  Code,
  FileText,
  Film,
  Loader2,
  Paperclip,
  RotateCcw,
  SkipForward,
  Sparkles,
  X,
} from 'lucide-react'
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
  importDocument,
} from '@/lib/actions/documents'
import { openDocumentAfterAsync } from '@/lib/open-document'
import type { GenerateAppendixFile, RefineQuestion } from '@/lib/types'
import { generateAndInsertHtmlVideo } from '@/lib/actions/html-video-action'

/* ------------------------------------------------------------------ */
/*  Types & constants                                                  */
/* ------------------------------------------------------------------ */

interface GenerateAiDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onGenerated: () => void
  openInNewTab?: boolean
  folderId?: string | null
  workspaceId?: string | null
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

type ModalStep = 'form' | 'analyzing' | 'asking' | 'refining' | 'review'
type DialogTab = 'generate' | 'paste'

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

/* ------------------------------------------------------------------ */
/*  Main dialog                                                        */
/* ------------------------------------------------------------------ */

export function GenerateAiDialog({
  open,
  onOpenChange,
  onGenerated,
  openInNewTab,
  folderId,
  workspaceId,
}: GenerateAiDialogProps) {
  const router = useRouter()
  const [title, setTitle] = useState('')
  const [prompt, setPrompt] = useState('')
  const [appendix, setAppendix] = useState<AppendixUpload[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')
  const [includeVideo, setIncludeVideo] = useState(false)
  const [videoPrompt, setVideoPrompt] = useState('')
  const [showLoadingScreen, setShowLoadingScreen] = useState(false)
  const [progressStep, setProgressStep] = useState(0)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  // Tab state
  const [tab, setTab] = useState<DialogTab>('generate')

  // Paste state
  const [pasteHtml, setPasteHtml] = useState('')
  const [pasteTitle, setPasteTitle] = useState('')
  const [pasteLoading, setPasteLoading] = useState(false)
  const [pasteError, setPasteError] = useState('')

  // Multi-step refine state
  const [step, setStep] = useState<ModalStep>('form')
  const [questions, setQuestions] = useState<RefineQuestion[]>([])
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0)
  const [qaHistory, setQaHistory] = useState<QAEntry[]>([])
  const [currentAnswer, setCurrentAnswer] = useState('')
  const [refinedPrompt, setRefinedPrompt] = useState<string | null>(null)
  const [originalPrompt, setOriginalPrompt] = useState('')
  const [refineError, setRefineError] = useState('')
  const answerRef = useRef<HTMLTextAreaElement | null>(null)

  useEffect(() => {
    if (!isLoading) return
    setProgressStep(0)
    const interval = window.setInterval(() => {
      setProgressStep((s) => Math.min(s + 1, GENERATION_STEPS.length - 1))
    }, 18_000)
    return () => window.clearInterval(interval)
  }, [isLoading])

  useEffect(() => {
    if (step === 'asking') {
      setTimeout(() => answerRef.current?.focus(), 50)
    }
  }, [step, currentQuestionIndex])

  const resetRefine = () => {
    setStep('form')
    setQuestions([])
    setCurrentQuestionIndex(0)
    setQaHistory([])
    setCurrentAnswer('')
    setRefinedPrompt(null)
    setOriginalPrompt('')
    setRefineError('')
  }

  const handleClose = () => {
    onOpenChange(false)
    setTitle('')
    setPrompt('')
    setAppendix([])
    setError('')
    setIncludeVideo(false)
    setVideoPrompt('')
    setProgressStep(0)
    setTab('generate')
    setPasteHtml('')
    setPasteTitle('')
    setPasteLoading(false)
    setPasteError('')
    resetRefine()
  }

  /* ---- Refine flow ---- */

  const startRefine = async () => {
    if (!prompt.trim() || isLoading) return
    setRefineError('')
    setOriginalPrompt(prompt)
    setStep('analyzing')
    try {
      const result = await analyzePromptForQuestions({
        prompt: prompt.trim(),
        title: title.trim() || undefined,
      })
      if (result.length === 0) {
        setStep('refining')
        const refined = await refineGeneratePrompt({
          prompt: prompt.trim(),
          title: title.trim() || undefined,
        })
        setRefinedPrompt(refined)
        setStep('review')
      } else {
        setQuestions(result)
        setCurrentQuestionIndex(0)
        setQaHistory([])
        setStep('asking')
      }
    } catch (e) {
      setRefineError(e instanceof Error ? e.message : 'Failed to analyze prompt.')
      setStep('form')
    }
  }

  const submitAnswer = () => {
    const answer = currentAnswer.trim()
    if (!answer) return
    const q = questions[currentQuestionIndex]
    const updated = [...qaHistory, { question: q.question, answer, skipped: false }]
    setQaHistory(updated)
    setCurrentAnswer('')
    advanceOrFinish(updated)
  }

  const skipQuestion = () => {
    const q = questions[currentQuestionIndex]
    const updated = [...qaHistory, { question: q.question, answer: '', skipped: true }]
    setQaHistory(updated)
    setCurrentAnswer('')
    advanceOrFinish(updated)
  }

  const advanceOrFinish = async (history: QAEntry[]) => {
    const next = currentQuestionIndex + 1
    if (next < questions.length) {
      setCurrentQuestionIndex(next)
    } else {
      setStep('refining')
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
        setStep('review')
      } catch (e) {
        setRefineError(e instanceof Error ? e.message : 'Failed to refine prompt.')
        setStep('form')
      }
    }
  }

  const acceptRefinement = () => {
    if (refinedPrompt) setPrompt(refinedPrompt)
    resetRefine()
  }

  const dismissRefinement = () => {
    setPrompt(originalPrompt)
    resetRefine()
  }

  const retryRefine = () => {
    const savedPrompt = originalPrompt
    resetRefine()
    setPrompt(savedPrompt)
    setOriginalPrompt(savedPrompt)
    setTimeout(() => startRefine(), 0)
  }

  /* ---- File handling ---- */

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

  /* ---- Generate ---- */

  const handleSubmit = async () => {
    if (!title.trim() || !prompt.trim() || isLoading) return
    setIsLoading(true)
    setError('')
    resetRefine()
    try {
      const payload = appendix.map(({ name, mimeType, content }) => ({
        name,
        mimeType,
        content,
      }))
      const document = await generateDocumentWithAi(prompt, title, payload, undefined, folderId, workspaceId)
      if (includeVideo) {
        setProgressStep(GENERATION_STEPS.length - 1)
        await generateAndInsertHtmlVideo({
          documentId: document.id,
          prompt: videoPrompt.trim() || `Create a concise 8-second motion-graphic summary of the most important ideas in this document. Match its editorial visual style.`,
          title: `${title.trim()} — video summary`,
          aspectRatio: 'landscape',
          durationSeconds: 8,
          quality: 'standard',
        })
      }
      setShowLoadingScreen(true)
      handleClose()
      onGenerated()
      setTimeout(() => {
        const opened = openDocumentAfterAsync(router, `/documents/${document.id}`, openInNewTab)
        if (opened === 'new-tab') setShowLoadingScreen(false)
      }, 500)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to generate document.')
      setIsLoading(false)
    }
  }

  /* ---- Paste submit ---- */

  const handlePasteSubmit = async () => {
    if (!pasteHtml.trim() || pasteLoading) return
    setPasteLoading(true)
    setPasteError('')
    try {
      const document = await importDocument(
        pasteHtml,
        pasteTitle.trim() || undefined,
        'paste',
        folderId,
        workspaceId,
      )
      setShowLoadingScreen(true)
      handleClose()
      onGenerated()
      setTimeout(() => {
        const opened = openDocumentAfterAsync(router, `/documents/${document.id}`, openInNewTab)
        if (opened === 'new-tab') setShowLoadingScreen(false)
      }, 500)
    } catch (e) {
      setPasteError(e instanceof Error ? e.message : 'Failed to create document.')
      setPasteLoading(false)
    }
  }

  /* ---- Render ---- */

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

          {/* ============ STEP: FORM ============ */}
          {step === 'form' && (
            <>
              <DialogHeader className="pb-2">
                <p className="eyebrow mb-1">New Document</p>
                <DialogTitle className="font-serif text-2xl">
                  {tab === 'generate' ? 'Generate with AI' : 'Paste HTML'}
                </DialogTitle>
                <DialogDescription className="text-muted-foreground">
                  {tab === 'generate'
                    ? 'Describe what you want and AI will draft a polished HTML page you can edit.'
                    : 'Paste your own HTML and create an editable document from it.'}
                </DialogDescription>
              </DialogHeader>

              {/* Tab switcher */}
              <div
                className="flex rounded-lg p-0.5 mb-1"
                style={{ background: 'var(--muted)' }}
              >
                <button
                  type="button"
                  onClick={() => setTab('generate')}
                  className="flex-1 flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] font-medium transition-all"
                  style={{
                    background: tab === 'generate' ? 'var(--background)' : 'transparent',
                    color: tab === 'generate' ? 'var(--foreground)' : 'var(--muted-foreground)',
                    boxShadow: tab === 'generate' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                  }}
                >
                  <Sparkles className="size-3.5" />
                  Generate
                </button>
                <button
                  type="button"
                  onClick={() => setTab('paste')}
                  className="flex-1 flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] font-medium transition-all"
                  style={{
                    background: tab === 'paste' ? 'var(--background)' : 'transparent',
                    color: tab === 'paste' ? 'var(--foreground)' : 'var(--muted-foreground)',
                    boxShadow: tab === 'paste' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                  }}
                >
                  <Code className="size-3.5" />
                  Paste HTML
                </button>
              </div>

              {/* ---- GENERATE TAB ---- */}
              {tab === 'generate' && (
                <>
                  <div className="space-y-4 py-2 flex-1 overflow-y-auto">
                {isLoading && (
                  <div className="rounded-xl border bg-background p-4" style={{ borderColor: 'var(--border)' }}>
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

                <div className="space-y-1.5">
                  <label htmlFor="ai-title" className="text-[13px] font-medium">Title</label>
                  <Input
                    id="ai-title"
                    placeholder="Q3 contractor onboarding guide"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    disabled={isLoading}
                    className="h-[34px] bg-muted/50 border-0 focus-visible:ring-1 focus-visible:ring-citron-signal text-sm"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="ai-prompt" className="text-[13px] font-medium">Brief</label>
                  <div className="relative">
                    <Textarea
                      id="ai-prompt"
                      placeholder="A two-page onboarding guide for new contractors. Friendly but professional tone. Include a welcome section, first-week checklist, and key contacts."
                      value={prompt}
                      onChange={(e) => setPrompt(e.target.value)}
                      disabled={isLoading}
                      className="min-h-[96px] bg-muted/50 border-0 focus-visible:ring-1 focus-visible:ring-citron-signal text-[13px] leading-relaxed resize-y overflow-auto pr-20"
                    />
                    {!isLoading && (
                      <button
                        type="button"
                        onClick={startRefine}
                        disabled={!prompt.trim()}
                        title="Use AI to expand and sharpen your brief"
                        className="absolute bottom-2 right-2 flex items-center gap-1 text-[11px] px-2 py-1 rounded-full bg-background border border-border text-muted-foreground hover:text-accent hover:border-accent/50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Sparkles className="size-3" />
                        Refine
                      </button>
                    )}
                  </div>
                </div>

                {/* Sources */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[13px] font-medium">
                      Sources <span className="font-normal text-muted-foreground">(optional)</span>
                    </label>
                    <span className="text-[11px] text-muted-foreground">{appendix.length} / {MAX_APPENDIX_FILES}</span>
                  </div>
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
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-border px-3 py-2.5 text-[13px] text-muted-foreground hover:text-foreground hover:border-accent/50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Paperclip className="size-3.5" />
                    Attach files
                  </button>
                  <p className="text-[11px] text-muted-foreground">
                    PDF, DOCX, TXT, MD &middot; 25 MB max each
                  </p>
                  {appendix.length > 0 && (
                    <ul className="space-y-1.5">
                      {appendix.map((file) => (
                        <li key={file.id} className="flex items-center gap-2 rounded-md border border-border bg-muted/30 px-2.5 py-1.5">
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

                <div className="rounded-xl border border-border bg-muted/20 p-3">
                  <label className="flex cursor-pointer items-start gap-3">
                    <input
                      type="checkbox"
                      checked={includeVideo}
                      onChange={(event) => setIncludeVideo(event.target.checked)}
                      disabled={isLoading}
                      className="mt-1 size-4 rounded border-border accent-[var(--accent)]"
                    />
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5 text-[13px] font-medium">
                        <Film className="size-3.5 text-accent" />
                        Include an HTML-generated video
                      </span>
                      <span className="mt-0.5 block text-[11px] leading-relaxed text-muted-foreground">
                        AI authors deterministic HTML motion, renders it to MP4, and embeds it at the end of the document.
                      </span>
                    </span>
                  </label>
                  {includeVideo && (
                    <Textarea
                      value={videoPrompt}
                      onChange={(event) => setVideoPrompt(event.target.value)}
                      disabled={isLoading}
                      placeholder="Optional: describe what the video should emphasize or how it should feel."
                      className="mt-3 min-h-[70px] bg-background text-xs"
                    />
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t" style={{ borderColor: 'var(--border)' }}>
                {error && <p className="mr-auto max-w-[320px] text-xs text-destructive">{error}</p>}
                <Button variant="ghost" onClick={handleClose} disabled={isLoading}>Cancel</Button>
                <button
                  onClick={handleSubmit}
                  disabled={!title.trim() || !prompt.trim() || isLoading}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg bg-foreground text-background hover:bg-foreground/90 transition-colors text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isLoading ? (
                    <><Loader2 className="size-4 animate-spin" />Generating...</>
                  ) : (
                    <><Sparkles className="size-4" />Generate</>
                  )}
                </button>
              </div>
                </>
              )}

              {/* ---- PASTE TAB ---- */}
              {tab === 'paste' && (
                <>
                  <div className="space-y-4 py-2 flex-1 overflow-y-auto">
                    <div className="space-y-1.5">
                      <label htmlFor="paste-title" className="text-[13px] font-medium">
                        Title <span className="font-normal text-muted-foreground">(optional)</span>
                      </label>
                      <Input
                        id="paste-title"
                        placeholder="My landing page"
                        value={pasteTitle}
                        onChange={(e) => setPasteTitle(e.target.value)}
                        disabled={pasteLoading}
                        className="h-[34px] bg-muted/50 border-0 focus-visible:ring-1 focus-visible:ring-citron-signal text-sm"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="paste-html" className="text-[13px] font-medium">HTML</label>
                      <textarea
                        id="paste-html"
                        placeholder="Paste your HTML here..."
                        value={pasteHtml}
                        onChange={(e) => setPasteHtml(e.target.value)}
                        disabled={pasteLoading}
                        className="w-full min-h-[220px] rounded-lg bg-muted/50 border-0 px-3 py-2.5 text-[13px] leading-relaxed resize-y overflow-auto outline-none ring-0 focus-visible:ring-1 focus-visible:ring-citron-signal"
                        style={{ fontFamily: "'SF Mono', 'Fira Code', 'Fira Mono', Menlo, Consolas, monospace" }}
                      />
                      {pasteHtml.trim() && (
                        <p className="text-[11px] text-muted-foreground">
                          {new Blob([pasteHtml]).size > 1024
                            ? `${(new Blob([pasteHtml]).size / 1024).toFixed(1)} KB`
                            : `${new Blob([pasteHtml]).size} B`}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-3 pt-4 border-t" style={{ borderColor: 'var(--border)' }}>
                    {pasteError && <p className="mr-auto max-w-[320px] text-xs text-destructive">{pasteError}</p>}
                    <Button variant="ghost" onClick={handleClose} disabled={pasteLoading}>Cancel</Button>
                    <button
                      onClick={handlePasteSubmit}
                      disabled={!pasteHtml.trim() || pasteLoading}
                      className="flex items-center gap-2 px-4 py-2 rounded-lg bg-foreground text-background hover:bg-foreground/90 transition-colors text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {pasteLoading ? (
                        <><Loader2 className="size-4 animate-spin" />Creating...</>
                      ) : (
                        <><Code className="size-4" />Create</>
                      )}
                    </button>
                  </div>
                </>
              )}
            </>
          )}

          {/* ============ STEP: ANALYZING ============ */}
          {step === 'analyzing' && (
            <div className="flex flex-col items-center justify-center py-16 gap-5">
              <div className="size-14 rounded-full bg-accent/10 flex items-center justify-center">
                <Loader2 className="size-6 animate-spin text-accent" />
              </div>
              <div className="text-center space-y-1.5">
                <p className="text-lg font-serif">Analyzing your brief</p>
                <p className="text-sm text-muted-foreground">
                  Looking for ways to make your prompt more specific...
                </p>
              </div>
            </div>
          )}

          {/* ============ STEP: ASKING ============ */}
          {step === 'asking' && questions[currentQuestionIndex] && (
            <>
              {/* Header with back + progress */}
              <div className="flex items-center gap-3 pb-4">
                <button
                  type="button"
                  onClick={dismissRefinement}
                  className="size-8 shrink-0 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                  aria-label="Back to form"
                >
                  <ArrowLeft className="size-4" />
                </button>
                <div className="flex-1">
                  <div className="flex items-center gap-1.5">
                    <Sparkles className="size-3.5 text-accent" />
                    <span className="text-xs font-medium text-accent">Refining your brief</span>
                  </div>
                </div>
                <span className="text-xs text-muted-foreground">
                  {currentQuestionIndex + 1} / {questions.length}
                </span>
              </div>

              <div className="flex-1 overflow-y-auto">
                {/* Progress bar */}
                <div className="h-1 rounded-full bg-muted mb-8">
                  <div
                    className="h-1 rounded-full bg-accent transition-all duration-300"
                    style={{ width: `${((currentQuestionIndex + 1) / questions.length) * 100}%` }}
                  />
                </div>

                {/* Question */}
                <div className="space-y-6">
                  <h2 className="text-xl font-serif leading-snug">
                    {questions[currentQuestionIndex].question}
                  </h2>

                  <Textarea
                    ref={answerRef}
                    value={currentAnswer}
                    onChange={(e) => setCurrentAnswer(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey && currentAnswer.trim()) {
                        e.preventDefault()
                        submitAnswer()
                      }
                    }}
                    placeholder="Type your answer..."
                    className="min-h-[100px] text-sm bg-muted/30 border border-border focus-visible:ring-1 focus-visible:ring-citron-signal resize-none rounded-xl px-4 py-3"
                  />
                </div>

                {/* Previous answers */}
                {qaHistory.length > 0 && (
                  <div className="mt-8 pt-5 border-t space-y-2.5" style={{ borderColor: 'var(--border)' }}>
                    <p className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider">
                      Previous answers
                    </p>
                    {qaHistory.map((entry, i) => (
                      <div key={i} className="text-xs text-muted-foreground">
                        <span className="font-medium text-foreground/70">{i + 1}.</span>{' '}
                        {entry.skipped ? (
                          <span className="italic">Skipped</span>
                        ) : (
                          <span>{entry.answer}</span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="flex items-center justify-between pt-4 border-t" style={{ borderColor: 'var(--border)' }}>
                <button
                  type="button"
                  onClick={skipQuestion}
                  className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
                >
                  <SkipForward className="size-3.5" />
                  Not sure, skip
                </button>
                <button
                  type="button"
                  onClick={submitAnswer}
                  disabled={!currentAnswer.trim()}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg bg-foreground text-background hover:bg-foreground/90 transition-colors text-sm font-medium disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {currentQuestionIndex < questions.length - 1 ? 'Next' : 'Finish'}
                  <ArrowRight className="size-4" />
                </button>
              </div>
            </>
          )}

          {/* ============ STEP: REFINING ============ */}
          {step === 'refining' && (
            <div className="flex flex-col items-center justify-center py-16 gap-5">
              <div className="size-14 rounded-full bg-accent/10 flex items-center justify-center">
                <Loader2 className="size-6 animate-spin text-accent" />
              </div>
              <div className="text-center space-y-1.5">
                <p className="text-lg font-serif">Writing your refined brief</p>
                <p className="text-sm text-muted-foreground">
                  Incorporating your answers into a stronger prompt...
                </p>
              </div>
            </div>
          )}

          {/* ============ STEP: REVIEW ============ */}
          {step === 'review' && refinedPrompt && (
            <>
              <div className="pb-4">
                <div className="flex items-center gap-1.5 mb-1">
                  <Sparkles className="size-3.5 text-accent" />
                  <span className="text-xs font-medium text-accent">Refinement complete</span>
                </div>
                <DialogTitle className="font-serif text-xl">Here&apos;s your refined brief</DialogTitle>
                <DialogDescription className="text-muted-foreground text-sm mt-1">
                  Compare the two versions and choose which to use.
                </DialogDescription>
              </div>

              <div className="flex-1 overflow-y-auto space-y-4">
                {/* Refined */}
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-accent uppercase tracking-wider flex items-center gap-1">
                    <Sparkles className="size-2.5" />
                    Refined
                  </p>
                  <div className="rounded-xl border-2 border-accent/30 bg-accent/5 p-4">
                    <p className="text-sm text-foreground whitespace-pre-wrap leading-relaxed">
                      {refinedPrompt}
                    </p>
                  </div>
                </div>

                {/* Original */}
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                    Original
                  </p>
                  <div className="rounded-xl border bg-muted/20 p-4" style={{ borderColor: 'var(--border)' }}>
                    <p className="text-sm text-muted-foreground whitespace-pre-wrap leading-relaxed">
                      {originalPrompt}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-4 border-t" style={{ borderColor: 'var(--border)' }}>
                <button
                  type="button"
                  onClick={retryRefine}
                  className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
                >
                  <RotateCcw className="size-3.5" />
                  Try again
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={dismissRefinement}
                    className="px-4 py-2 rounded-lg border border-border text-sm text-muted-foreground hover:text-foreground hover:border-foreground/30 transition-colors"
                  >
                    Keep original
                  </button>
                  <button
                    type="button"
                    onClick={acceptRefinement}
                    className="flex items-center gap-2 px-4 py-2 rounded-lg bg-foreground text-background hover:bg-foreground/90 transition-colors text-sm font-medium"
                  >
                    <Sparkles className="size-4" />
                    Use refined brief
                  </button>
                </div>
              </div>
            </>
          )}

          {/* Refine error (shown in non-form steps) */}
          {step !== 'form' && refineError && (
            <div className="pt-3">
              <p className="text-xs text-destructive text-center">{refineError}</p>
            </div>
          )}

        </DialogContent>
      </Dialog>

      {/* Post-generation loading screen */}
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
