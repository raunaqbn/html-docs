'use client'

import { useState, useCallback, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { Upload, FileCode2, Loader2, X, ClipboardPaste, Link2, Globe, FileText, Presentation } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  getGoogleDocTitle,
  getGoogleSlidesTitle,
  importDocument,
  importGoogleDoc,
  importGoogleSlides,
} from '@/lib/actions/documents'

interface ImportDialogProps {
  onImport: () => void
  open?: boolean
  onOpenChange?: (open: boolean) => void
  prefillHtml?: string
  /** Hide the default trigger button (use with controlled open/onOpenChange) */
  hideTrigger?: boolean
}

type ImportMode = 'upload' | 'paste' | 'url' | 'google-doc' | 'google-slides'

const GOOGLE_DOC_IMPORT_STEPS = [
  'Checking sharing permissions and exporting the Google Doc.',
  'Cleaning the document structure while preserving text, links, tables, and images.',
  'Redesigning the document with AI. This can take 2-3 minutes for longer docs.',
  'Importing the generated HTML into editable regions.',
  'Finishing setup and preparing the editor.',
]
const GOOGLE_SLIDES_IMPORT_STEPS = [
  'Checking sharing permissions and exporting the Google Slides deck.',
  'Extracting the slide text and preserving the deck sequence.',
  'Redesigning the deck with AI. This can take 2-5 minutes for longer decks.',
  'Importing the generated HTML into editable regions.',
  'Finishing setup and preparing the editor.',
]

function isGoogleDocsUrl(value: string): boolean {
  try {
    const parsed = new URL(value)
    return parsed.hostname === 'docs.google.com' && /^\/document\/d\/[^/]+/.test(parsed.pathname)
  } catch {
    return false
  }
}

function isGoogleSlidesUrl(value: string): boolean {
  try {
    const parsed = new URL(value)
    return parsed.hostname === 'docs.google.com' && /^\/presentation\/d\/[^/]+/.test(parsed.pathname)
  } catch {
    return false
  }
}

function isGoogleImportMode(mode: ImportMode): mode is 'google-doc' | 'google-slides' {
  return mode === 'google-doc' || mode === 'google-slides'
}

export function ImportDialog({ onImport, open: controlledOpen, onOpenChange, prefillHtml, hideTrigger }: ImportDialogProps) {
  const router = useRouter()
  const [internalOpen, setInternalOpen] = useState(false)
  const [mode, setMode] = useState<ImportMode>('url')
  const [title, setTitle] = useState('')
  const [htmlContent, setHtmlContent] = useState('')
  const [url, setUrl] = useState('')
  const [isDragging, setIsDragging] = useState(false)
  const [fileName, setFileName] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [isFetchingUrl, setIsFetchingUrl] = useState(false)
  const [isFetchingGoogleTitle, setIsFetchingGoogleTitle] = useState(false)
  const [urlError, setUrlError] = useState('')
  const [submitError, setSubmitError] = useState('')
  const [titleTouched, setTitleTouched] = useState(false)
  const [googleProgressStep, setGoogleProgressStep] = useState(0)
  const [showLoadingScreen, setShowLoadingScreen] = useState(false)

  // Use controlled or internal state
  const isOpen = controlledOpen !== undefined ? controlledOpen : internalOpen
  const setIsOpen = onOpenChange || setInternalOpen

  // Handle prefilled HTML
  useEffect(() => {
    if (prefillHtml && isOpen) {
      setMode('paste')
      setHtmlContent(prefillHtml)
    }
  }, [prefillHtml, isOpen])

  useEffect(() => {
    const canFetchTitle =
      (mode === 'google-doc' && isGoogleDocsUrl(url)) ||
      (mode === 'google-slides' && isGoogleSlidesUrl(url))
    if (!canFetchTitle || !isOpen || titleTouched) return

    let canceled = false
    const timeout = window.setTimeout(async () => {
      setIsFetchingGoogleTitle(true)
      const result = mode === 'google-doc'
        ? await getGoogleDocTitle(url)
        : await getGoogleSlidesTitle(url)
      if (!canceled && result.ok) {
        setTitle((currentTitle) => currentTitle || result.title)
      }
      if (!canceled) {
        setIsFetchingGoogleTitle(false)
      }
    }, 600)

    return () => {
      canceled = true
      window.clearTimeout(timeout)
    }
  }, [mode, isOpen, url, titleTouched])

  useEffect(() => {
    if (!isLoading || !isGoogleImportMode(mode)) return

    setGoogleProgressStep(0)
    const steps = mode === 'google-doc' ? GOOGLE_DOC_IMPORT_STEPS : GOOGLE_SLIDES_IMPORT_STEPS
    const interval = window.setInterval(() => {
      setGoogleProgressStep((step) => Math.min(step + 1, steps.length - 1))
    }, 18_000)

    return () => window.clearInterval(interval)
  }, [isLoading, mode])

  const handleFileRead = useCallback((file: File) => {
    const reader = new FileReader()
    reader.onload = (e) => {
      const content = e.target?.result as string
      setHtmlContent(content)
      setFileName(file.name)
      if (!title) {
        setTitle(file.name.replace(/\.html?$/i, ''))
      }
    }
    reader.readAsText(file)
  }, [title])

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(false)
    
    const file = e.dataTransfer.files[0]
    if (file && (file.type === 'text/html' || file.name.endsWith('.html') || file.name.endsWith('.htm'))) {
      handleFileRead(file)
    }
  }, [handleFileRead])

  const handleFileInput = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      handleFileRead(file)
    }
  }, [handleFileRead])

  const handleFetchUrl = async () => {
    if (!url) return

    setIsFetchingUrl(true)
    setUrlError('')

    try {
      const response = await fetch(`/api/fetch-url?url=${encodeURIComponent(url)}`)
      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || 'Failed to fetch URL')
      }

      setHtmlContent(data.html)

      // Try to extract title from URL or HTML
      if (!title) {
        const urlTitle = new URL(url).hostname.replace('www.', '')
        setTitle(urlTitle)
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : ''
      setUrlError(msg || 'Unable to fetch this URL. Try copying the HTML directly.')
      console.error('Failed to fetch URL:', error)
    } finally {
      setIsFetchingUrl(false)
    }
  }

  const handleSubmit = async () => {
    if (mode === 'google-doc' && !isGoogleDocsUrl(url)) {
      setSubmitError('Paste a Google Docs link in the format docs.google.com/document/d/{id}/...')
      return
    }
    if (mode === 'google-slides' && !isGoogleSlidesUrl(url)) {
      setSubmitError('Paste a Google Slides link in the format docs.google.com/presentation/d/{id}/...')
      return
    }
    if (!isGoogleImportMode(mode) && !htmlContent) return
    
    setIsLoading(true)
    setSubmitError('')
    try {
      const document = isGoogleImportMode(mode)
        ? await (mode === 'google-doc'
            ? importGoogleDoc(url, title || undefined)
            : importGoogleSlides(url, title || undefined)
          ).then((result) => {
            if (!result.ok) throw new Error(result.error)
            return result.document
          })
        : await importDocument(htmlContent, title || undefined, mode)
      // Remember the doc so we can claim it after the user signs in.
      localStorage.setItem('pendingClaimDocId', document.id)
      // Show loading screen before redirect
      setShowLoadingScreen(true)
      handleClose()
      onImport()
      // Give a moment for the loading screen to be visible before redirect
      setTimeout(() => {
        router.push(`/documents/${document.id}`)
      }, 500)
    } catch (error) {
      console.error('Failed to import document:', error)
      setSubmitError(error instanceof Error ? error.message : 'Failed to import document.')
      setIsLoading(false)
    }
  }

  const handleReset = () => {
    setHtmlContent('')
    setFileName('')
    setUrl('')
    setUrlError('')
    setSubmitError('')
    setTitleTouched(false)
    setIsFetchingGoogleTitle(false)
    setGoogleProgressStep(0)
  }

  const handleClose = () => {
    setIsOpen(false)
    setTitle('')
    setHtmlContent('')
    setFileName('')
    setUrl('')
    setUrlError('')
    setSubmitError('')
    setTitleTouched(false)
    setIsFetchingGoogleTitle(false)
    setGoogleProgressStep(0)
    setMode('url')
  }

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText()
      if (text) {
        setHtmlContent(text)
      }
    } catch {
      // Clipboard API not available, user can paste manually
    }
  }

  return (
    <>
    <Dialog open={isOpen} onOpenChange={(open) => {
      if (!open) {
        handleClose()
      } else {
        setIsOpen(true)
      }
    }}>
      {!hideTrigger && (
        <DialogTrigger asChild>
          <button className="flex items-center gap-2 px-4 py-2 rounded-full bg-accent text-accent-foreground hover:bg-accent-deep transition-colors text-sm font-medium">
            <Upload className="size-4" />
            Import
          </button>
        </DialogTrigger>
      )}
      <DialogContent className="sm:max-w-xl border-0 shadow-2xl max-h-[90vh] overflow-hidden flex flex-col">
        <DialogHeader className="pb-4">
          <p className="eyebrow mb-1">New Document</p>
          <DialogTitle className="font-serif text-2xl">Import HTML Document</DialogTitle>
          <DialogDescription className="text-muted-foreground">
            Upload an HTML file, paste code, import from a URL, or convert a shared Google Doc or Slides deck.
          </DialogDescription>
        </DialogHeader>
        
        <div className="space-y-5 py-2 flex-1 overflow-y-auto">
          {/* Mode Toggle */}
          <div className="flex gap-1 p-1 bg-muted rounded-lg">
            <button
              onClick={() => { setMode('url'); handleReset() }}
              className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-md text-sm font-medium transition-all ${
                mode === 'url'
                  ? 'bg-background shadow-sm text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Globe className="size-4" />
              <span className="hidden md:inline">URL</span>
            </button>
            <button
              onClick={() => { setMode('google-doc'); handleReset() }}
              className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-md text-sm font-medium transition-all ${
                mode === 'google-doc'
                  ? 'bg-background shadow-sm text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <FileText className="size-4" />
              <span className="hidden md:inline">Google Doc</span>
            </button>
            <button
              onClick={() => { setMode('google-slides'); handleReset() }}
              className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-md text-sm font-medium transition-all ${
                mode === 'google-slides'
                  ? 'bg-background shadow-sm text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Presentation className="size-4" />
              <span className="hidden md:inline">Slides</span>
            </button>
            <button
              onClick={() => { setMode('upload'); handleReset() }}
              className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-md text-sm font-medium transition-all ${
                mode === 'upload'
                  ? 'bg-background shadow-sm text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Upload className="size-4" />
              <span className="hidden md:inline">Upload</span>
            </button>
            <button
              onClick={() => { setMode('paste'); handleReset() }}
              className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-md text-sm font-medium transition-all ${
                mode === 'paste'
                  ? 'bg-background shadow-sm text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <ClipboardPaste className="size-4" />
              <span className="hidden md:inline">Paste</span>
            </button>
          </div>

          {/* Title input */}
          <div className="space-y-2">
            <label htmlFor="title" className="text-sm font-medium">
              Page Title
            </label>
            <Input
              id="title"
              placeholder="Enter a title for your page"
              value={title}
              onChange={(e) => {
                setTitleTouched(true)
                setTitle(e.target.value)
              }}
              className="bg-muted/50 border-0 focus-visible:ring-1 focus-visible:ring-accent"
            />
            {isGoogleImportMode(mode) && isFetchingGoogleTitle && !title && (
              <p className="text-xs text-muted-foreground">
                Reading title from {mode === 'google-doc' ? 'Google Docs' : 'Google Slides'}...
              </p>
            )}
          </div>
          
          {/* Upload Mode */}
          {mode === 'upload' && (
            <>
              {!htmlContent ? (
                <div
                  className={`relative flex min-h-[180px] cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed transition-all ${
                    isDragging 
                      ? 'border-accent bg-accent/5' 
                      : 'border-muted-foreground/20 hover:border-accent/50 hover:bg-muted/50'
                  }`}
                  onDragOver={(e) => {
                    e.preventDefault()
                    setIsDragging(true)
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  onClick={() => document.getElementById('file-upload')?.click()}
                >
                  <input
                    id="file-upload"
                    type="file"
                    accept=".html,.htm,text/html"
                    className="hidden"
                    onChange={handleFileInput}
                  />
                  <div className="size-14 rounded-full bg-muted flex items-center justify-center mb-4">
                    <FileCode2 className="size-7 text-muted-foreground" />
                  </div>
                  <p className="text-sm font-medium mb-1">
                    Drop your HTML file here
                  </p>
                  <p className="text-xs text-muted-foreground">
                    or click to browse your files
                  </p>
                </div>
              ) : (
                <div className="flex items-center justify-between rounded-xl bg-muted p-4">
                  <div className="flex items-center gap-4">
                    <div className="size-12 rounded-lg bg-accent/10 flex items-center justify-center">
                      <FileCode2 className="size-6 text-accent" />
                    </div>
                    <div>
                      <p className="text-sm font-medium">{fileName}</p>
                      <p className="text-xs text-muted-foreground">
                        {(htmlContent.length / 1024).toFixed(1)} KB
                      </p>
                    </div>
                  </div>
                  <button 
                    onClick={handleReset}
                    className="size-8 rounded-lg hover:bg-background flex items-center justify-center transition-colors"
                  >
                    <X className="size-4 text-muted-foreground" />
                  </button>
                </div>
              )}
            </>
          )}

          {/* Paste Mode */}
          {mode === 'paste' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label htmlFor="html-paste" className="text-sm font-medium">
                  HTML Code
                </label>
                <button
                  onClick={handlePaste}
                  className="flex items-center gap-1.5 text-xs text-accent hover:text-accent/80 transition-colors"
                >
                  <ClipboardPaste className="size-3" />
                  Paste from clipboard
                </button>
              </div>
              <Textarea
                id="html-paste"
                placeholder="Paste your HTML code here...

Example:
<!DOCTYPE html>
<html>
  <head>
    <title>My Document</title>
  </head>
  <body>
    <h1>Hello World</h1>
    <p>Your content here...</p>
  </body>
</html>"
                value={htmlContent}
                onChange={(e) => setHtmlContent(e.target.value)}
                className="h-[200px] max-h-[200px] bg-muted/50 border-0 focus-visible:ring-1 focus-visible:ring-accent font-mono text-sm resize-none overflow-auto"
              />
              {htmlContent && (
                <p className="text-xs text-muted-foreground">
                  {(htmlContent.length / 1024).toFixed(1)} KB of HTML
                </p>
              )}
            </div>
          )}

          {/* URL Mode */}
          {mode === 'url' && (
            <div className="space-y-4">
              <div className="space-y-2">
                <label htmlFor="url-input" className="text-sm font-medium">
                  Website URL
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Link2 className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                    <Input
                      id="url-input"
                      type="url"
                      placeholder="https://example.com/page.html"
                      value={url}
                      onChange={(e) => {
                        setUrl(e.target.value)
                        setUrlError('')
                      }}
                      className="pl-10 bg-muted/50 border-0 focus-visible:ring-1 focus-visible:ring-accent"
                    />
                  </div>
                  <Button
                    onClick={handleFetchUrl}
                    disabled={!url || isFetchingUrl}
                    className="bg-accent text-accent-foreground hover:bg-accent/90"
                  >
                    {isFetchingUrl ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      'Fetch'
                    )}
                  </Button>
                </div>
                {urlError && (
                  <p className="text-xs text-destructive">{urlError}</p>
                )}
              </div>

              {htmlContent && (
                <div className="flex items-center justify-between rounded-xl bg-muted p-4">
                  <div className="flex items-center gap-4">
                    <div className="size-12 rounded-lg bg-accent/10 flex items-center justify-center">
                      <Globe className="size-6 text-accent" />
                    </div>
                    <div>
                      <p className="text-sm font-medium truncate max-w-[200px]">{url}</p>
                      <p className="text-xs text-muted-foreground">
                        {(htmlContent.length / 1024).toFixed(1)} KB fetched
                      </p>
                    </div>
                  </div>
                  <button 
                    onClick={handleReset}
                    className="size-8 rounded-lg hover:bg-background flex items-center justify-center transition-colors"
                  >
                    <X className="size-4 text-muted-foreground" />
                  </button>
                </div>
              )}

              {!htmlContent && (
                <p className="text-xs text-muted-foreground">
                  Note: Some websites may block fetching due to CORS restrictions. If this happens, try copying the HTML directly.
                </p>
              )}
            </div>
          )}

          {/* Google Doc / Slides Mode */}
          {isGoogleImportMode(mode) && (
            <div className="space-y-4">
              {isLoading && (
                <div className="rounded-xl border bg-background p-4" style={{ borderColor: 'var(--border)' }}>
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 size-9 shrink-0 rounded-full bg-accent/10 flex items-center justify-center">
                      <Loader2 className="size-5 animate-spin text-accent" />
                    </div>
                    <div className="min-w-0 space-y-2">
                      <div>
                        <p className="text-sm font-medium">
                          Converting {mode === 'google-doc' ? 'Google Doc' : 'Google Slides'}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          AI conversion can take 2-5 minutes.
                        </p>
                      </div>
                      <p className="text-sm text-foreground">
                        {(mode === 'google-doc' ? GOOGLE_DOC_IMPORT_STEPS : GOOGLE_SLIDES_IMPORT_STEPS)[googleProgressStep]}
                      </p>
                    </div>
                  </div>
                </div>
              )}
              <div className="flex items-start gap-3 rounded-xl border bg-accent/5 p-4 text-sm text-foreground/80" style={{ borderColor: 'var(--border)' }}>
                <span className="mt-0.5 text-base leading-none" aria-hidden="true">💡</span>
                <p className="leading-relaxed">
                  <span className="font-medium text-foreground">Tip:</span>{' '}
                  In {mode === 'google-doc' ? 'Google Docs' : 'Google Slides'}, click Share &gt; General access &gt; Anyone with link &gt; Viewer, then paste the link.
                </p>
              </div>
              <div className="space-y-2">
                <label htmlFor="google-workspace-input" className="text-sm font-medium">
                  {mode === 'google-doc' ? 'Google Docs Link' : 'Google Slides Link'}
                </label>
                <div className="relative">
                  {mode === 'google-doc' ? (
                    <FileText className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                  ) : (
                    <Presentation className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                  )}
                  <Input
                    id="google-workspace-input"
                    type="url"
                    placeholder={mode === 'google-doc'
                      ? 'https://docs.google.com/document/d/...'
                      : 'https://docs.google.com/presentation/d/...'}
                    value={url}
                    onChange={(e) => {
                      setUrl(e.target.value)
                      setSubmitError('')
                      setTitleTouched(false)
                    }}
                    disabled={isLoading}
                    className="pl-10 bg-muted/50 border-0 focus-visible:ring-1 focus-visible:ring-accent"
                  />
                </div>
                {mode === 'google-doc' && url && !isGoogleDocsUrl(url) && (
                  <p className="text-xs text-destructive">
                    Paste a Google Docs link in the format docs.google.com/document/d/{'{id}'}/...
                  </p>
                )}
                {mode === 'google-slides' && url && !isGoogleSlidesUrl(url) && (
                  <p className="text-xs text-destructive">
                    Paste a Google Slides link in the format docs.google.com/presentation/d/{'{id}'}/...
                  </p>
                )}
                <p className="text-xs text-muted-foreground">
                  The {mode === 'google-doc' ? 'document' : 'deck'} will be converted into a polished editable page.
                </p>
              </div>
            </div>
          )}
        </div>
        
        {/* Footer */}
        <div className="flex items-center justify-end gap-3 pt-4 border-t" style={{ borderColor: 'var(--border)' }}>
          {submitError && (
            <p className="mr-auto max-w-[320px] text-xs text-destructive">{submitError}</p>
          )}
          <Button variant="ghost" onClick={handleClose}>
            Cancel
          </Button>
          <button
            onClick={handleSubmit} 
            disabled={isGoogleImportMode(mode) ? !url || isLoading : !htmlContent || isLoading}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-foreground text-background hover:bg-foreground/90 transition-colors text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isLoading ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                {isGoogleImportMode(mode) ? 'Converting...' : 'Importing...'}
              </>
            ) : (
              isGoogleImportMode(mode) ? 'Convert' : 'Import Document'
            )}
          </button>
        </div>
      </DialogContent>
    </Dialog>

    {/* Loading Screen */}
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
