'use client'

import { useState, useCallback, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { Upload, FileCode2, Loader2, X, ClipboardPaste, Link2, FileText, Presentation, FileIcon, FileAudio2, FileVideo2 } from 'lucide-react'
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
  importFromLink,
  importDocument,
  importPdfDocument,
  importPdfAsNative,
  getSignedPdfUploadUrl,
  getSignedDocumentFileUploadUrl,
  importMediaAsNative,
  type DocumentSourceFormat,
} from '@/lib/actions/documents'
import {
  buildClipboardImportHtml,
  getClipboardImageFiles,
  looksLikeHtmlMarkup,
  readClipboardImportHtml,
} from '@/lib/clipboard-import'
import { openDocumentAfterAsync } from '@/lib/open-document'
import { BulkImportPanel } from '@/components/bulk-import-panel'
import {
  MAX_HTML_IMPORT_BYTES,
  bulkFileStem,
  formatBytes,
  readBulkImportFiles,
  runBulkImport,
  type BulkImportFile,
  type BulkImportMode,
  type BulkImportProgress,
  type BulkImportResult,
  type ReadBulkFilesResult,
} from '@/lib/bulk-import'

interface ImportDialogProps {
  onImport: () => void
  open?: boolean
  onOpenChange?: (open: boolean) => void
  prefillHtml?: string
  /** Hide the default trigger button (use with controlled open/onOpenChange) */
  hideTrigger?: boolean
  /**
   * Drive-style behavior — when true, the new doc opens in a new tab
   * after import and the calling surface (dashboard) stays put. Default
   * false preserves the landing-page flow where an anon user is taken
   * straight into the editor in the same tab.
   */
  openInNewTab?: boolean
  initialMode?: ImportMode
  folderId?: string | null
  workspaceId?: string | null
}

type ImportMode = 'link' | 'upload' | 'paste'
type DetectedLinkType = 'google-doc' | 'google-slides' | 'web-page'

function looksLikeMarkdown(value: string): boolean {
  return (
    /^\s{0,3}#{1,6}\s+/m.test(value) ||
    /^\s*[-*+]\s+/m.test(value) ||
    /^\s*\d+\.\s+/m.test(value) ||
    /```|\[[^\]]+\]\([^)]+\)|(?:\*\*|__)[^\n]+(?:\*\*|__)/.test(value)
  )
}

function getMediaType(file: File): 'audio' | 'video' | null {
  if (file.type.startsWith('audio/') || /\.(mp3|m4a|wav|aac|ogg)$/i.test(file.name)) return 'audio'
  if (file.type.startsWith('video/') || /\.(mp4|m4v|mov|webm)$/i.test(file.name)) return 'video'
  return null
}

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
const WEB_PAGE_IMPORT_STEPS = [
  'Detected web page link.',
  'Fetching the page HTML.',
  'Importing the page into editable regions.',
  'Finishing setup and preparing the editor.',
]
const PDF_IMPORT_STEPS = [
  'Reading the PDF and extracting its text.',
  'Pulling out figures and images.',
  'Redesigning the document with AI. This can take 1-3 minutes.',
  'Importing the generated HTML into editable regions.',
  'Finishing setup and preparing the editor.',
]
const PDF_NATIVE_IMPORT_STEPS = [
  'Uploading your PDF...',
  'Extracting text for search and chat...',
  'Setting up your document...',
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

function detectLinkType(value: string): DetectedLinkType | null {
  if (isGoogleDocsUrl(value)) return 'google-doc'
  if (isGoogleSlidesUrl(value)) return 'google-slides'
  try {
    const parsed = new URL(value)
    return ['http:', 'https:'].includes(parsed.protocol) ? 'web-page' : null
  } catch {
    return null
  }
}

function getDetectedLinkLabel(type: DetectedLinkType | null): string {
  switch (type) {
    case 'google-doc':
      return 'Google Doc'
    case 'google-slides':
      return 'Google Slides'
    case 'web-page':
      return 'web page'
    default:
      return 'link'
  }
}

function getLinkImportSteps(type: DetectedLinkType | null): string[] {
  switch (type) {
    case 'google-doc':
      return GOOGLE_DOC_IMPORT_STEPS
    case 'google-slides':
      return GOOGLE_SLIDES_IMPORT_STEPS
    default:
      return WEB_PAGE_IMPORT_STEPS
  }
}

export function ImportDialog({
  onImport,
  open: controlledOpen,
  onOpenChange,
  prefillHtml,
  hideTrigger,
  openInNewTab,
  initialMode = 'paste',
  folderId,
  workspaceId,
}: ImportDialogProps) {
  const router = useRouter()
  const [internalOpen, setInternalOpen] = useState(false)
  const [mode, setMode] = useState<ImportMode>(initialMode)
  const [title, setTitle] = useState('')
  const [htmlContent, setHtmlContent] = useState('')
  const [sourceFormat, setSourceFormat] = useState<DocumentSourceFormat>('html')
  const [pdfFile, setPdfFile] = useState<File | null>(null)
  const [mediaFile, setMediaFile] = useState<File | null>(null)
  const [pdfImportMode, setPdfImportMode] = useState<'keep' | 'convert' | null>(null)
  const [url, setUrl] = useState('')
  const [isDragging, setIsDragging] = useState(false)
  const [fileName, setFileName] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [abortController, setAbortController] = useState<AbortController | null>(null)
  const [isFetchingGoogleTitle, setIsFetchingGoogleTitle] = useState(false)
  const [urlError, setUrlError] = useState('')
  const [submitError, setSubmitError] = useState('')
  const [titleTouched, setTitleTouched] = useState(false)
  const [googleProgressStep, setGoogleProgressStep] = useState(0)
  const [showLoadingScreen, setShowLoadingScreen] = useState(false)
  // Multi-file selections take the bulk branch (lib/bulk-import.ts): the files
  // become tabs of one document, or documents in a new folder.
  const [bulkFiles, setBulkFiles] = useState<BulkImportFile[]>([])
  const [bulkSkipped, setBulkSkipped] = useState<ReadBulkFilesResult['skipped']>([])
  const [bulkMode, setBulkMode] = useState<BulkImportMode | null>(null)
  const [folderName, setFolderName] = useState('')
  const [bulkProgress, setBulkProgress] = useState<BulkImportProgress | null>(null)
  const [bulkResult, setBulkResult] = useState<BulkImportResult | null>(null)
  const detectedLinkType = mode === 'link' ? detectLinkType(url) : null

  const isBulk = bulkFiles.length > 1

  const resetBulk = useCallback(() => {
    setBulkFiles([])
    setBulkSkipped([])
    setBulkMode(null)
    setFolderName('')
    setBulkProgress(null)
    setBulkResult(null)
  }, [])

  // Use controlled or internal state
  const isOpen = controlledOpen !== undefined ? controlledOpen : internalOpen
  const setIsOpen = onOpenChange || setInternalOpen

  // Handle prefilled HTML
  useEffect(() => {
    if (prefillHtml && isOpen) {
      setMode('paste')
      setHtmlContent(prefillHtml)
      setSourceFormat('html')
    }
  }, [prefillHtml, isOpen])

  useEffect(() => {
    if (!isOpen || prefillHtml) return
    setMode(initialMode)
  }, [initialMode, isOpen, prefillHtml])

  useEffect(() => {
    const canFetchTitle = mode === 'link' && (isGoogleDocsUrl(url) || isGoogleSlidesUrl(url))
    if (!canFetchTitle || !isOpen || titleTouched) return

    let canceled = false
    const timeout = window.setTimeout(async () => {
      setIsFetchingGoogleTitle(true)
      const result = isGoogleDocsUrl(url)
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
    // The progress steps run for the two slow, AI-backed imports: a Google
    // link and a PDF upload. A plain HTML upload/paste is instant.
    const steps = pdfFile
      ? (pdfImportMode === 'keep' ? PDF_NATIVE_IMPORT_STEPS : PDF_IMPORT_STEPS)
      : mode === 'link'
        ? getLinkImportSteps(detectedLinkType)
        : null
    if (!isLoading || !steps) return

    setGoogleProgressStep(0)
    const interval = window.setInterval(() => {
      setGoogleProgressStep((step) => Math.min(step + 1, steps.length - 1))
    }, 18_000)

    return () => window.clearInterval(interval)
  }, [isLoading, mode, detectedLinkType, pdfFile])

  const isPdfFile = (file: File) =>
    file.type === 'application/pdf' || /\.pdf$/i.test(file.name)

  const handleFileSelected = useCallback((file: File) => {
    // PDFs go to the server as-is (parsed there); HTML files are read into
    // the textarea-backed htmlContent state like before.
    if (isPdfFile(file)) {
      setPdfFile(file)
      setMediaFile(null)
      setHtmlContent('')
      setSourceFormat('html')
      setFileName(file.name)
      if (!title) {
        setTitle(file.name.replace(/\.pdf$/i, ''))
      }
      return
    }
    if (getMediaType(file)) {
      setMediaFile(file)
      setPdfFile(null)
      setHtmlContent('')
      setSourceFormat('html')
      setFileName(file.name)
      if (!title) setTitle(file.name.replace(/\.[^.]+$/, ''))
      return
    }
    // Non-PDF files travel to importDocument as a server-action argument, so
    // they have to fit the request body budget. Catching it here gives a
    // readable message instead of an opaque failure at the edge.
    if (file.size > MAX_HTML_IMPORT_BYTES) {
      setSubmitError(
        `${file.name} is ${formatBytes(file.size)} — the limit for a single document is ${formatBytes(MAX_HTML_IMPORT_BYTES)}.`,
      )
      return
    }
    const reader = new FileReader()
    reader.onload = (e) => {
      const content = e.target?.result as string
      const markdown = /\.(?:md|markdown)$/i.test(file.name)
      setHtmlContent(content)
      setSourceFormat(markdown ? 'markdown' : 'html')
      setPdfFile(null)
      setMediaFile(null)
      setFileName(file.name)
      if (!title) {
        setTitle(file.name.replace(/\.(?:html?|md|markdown)$/i, ''))
      }
    }
    reader.readAsText(file)
  }, [title])

  const isSupportedImportFile = (file: File) =>
    file.type === 'text/html' ||
    file.type === 'text/markdown' ||
    file.type === 'text/x-markdown' ||
    file.type === 'application/pdf' ||
    file.type.startsWith('audio/') ||
    file.type.startsWith('video/') ||
    /\.(html?|md|markdown|pdf|mp3|m4a|wav|aac|ogg|mp4|m4v|mov|webm)$/i.test(file.name)

  /**
   * Route a selection: one file keeps the single-document flow (which also
   * handles PDFs); two or more switch to the bulk branch, where the user
   * picks tabs or a folder.
   */
  const handleFilesSelected = useCallback(async (files: File[]) => {
    const supported = files.filter(isSupportedImportFile)
    if (supported.length === 0) return
    if (supported.length === 1) {
      handleFileSelected(supported[0])
      return
    }

    handleReset()
    const result = await readBulkImportFiles(supported)
    if (result.files.length === 0) {
      setBulkSkipped(result.skipped)
      setSubmitError('None of those files can be imported together. Try HTML or Markdown files.')
      return
    }
    // Everything but one file was skipped — fall back to the single-document
    // flow so PDF handling still applies.
    if (result.files.length === 1 && result.skipped.length > 0) {
      const only = supported.find((file) => file.name === result.files[0].fileName)
      if (only) {
        handleFileSelected(only)
        setBulkSkipped(result.skipped)
        return
      }
    }
    setBulkFiles(result.files)
    setBulkSkipped(result.skipped)
    setBulkMode('tabs')
    setFolderName('')
    setTitle((current) => current || bulkFileStem(result.files[0].fileName))
  }, [handleFileSelected])

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(false)
    void handleFilesSelected(Array.from(e.dataTransfer.files))
  }, [handleFilesSelected])

  const handleFileInput = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    void handleFilesSelected(Array.from(e.target.files ?? []))
  }, [handleFilesSelected])

  /** Leave the dialog and open whatever the bulk run produced. */
  const openBulkResult = (result: BulkImportResult) => {
    if (result.documentId) localStorage.setItem('pendingClaimDocId', result.documentId)
    setShowLoadingScreen(true)
    handleClose()
    onImport()
    setTimeout(() => {
      const opened = openDocumentAfterAsync(router, result.href, openInNewTab)
      if (opened === 'new-tab') setShowLoadingScreen(false)
    }, 1200)
  }

  const handleBulkSubmit = async () => {
    if (!bulkMode) {
      setSubmitError('Choose whether these files become tabs or separate documents.')
      return
    }
    if (bulkMode === 'folder' && !folderName.trim()) {
      setSubmitError('Name the folder these documents will go in.')
      return
    }

    setIsLoading(true)
    setSubmitError('')
    setBulkResult(null)
    try {
      const result = await runBulkImport({
        files: bulkFiles,
        mode: bulkMode,
        folderName,
        documentTitle: title,
        folderId,
        workspaceId,
        onProgress: setBulkProgress,
      })
      setBulkProgress(null)
      // A partial run still produced documents — hold the dialog open, name
      // what failed, and let the user open what landed.
      if (result.failed.length > 0) {
        setBulkResult(result)
        setSubmitError(
          `Imported ${result.imported} of ${bulkFiles.length}. Failed: ${result.failed.join(', ')}.`,
        )
        setIsLoading(false)
        return
      }
      openBulkResult(result)
    } catch (error) {
      console.error('Failed to bulk import:', error)
      setBulkProgress(null)
      setSubmitError(error instanceof Error ? error.message : 'Failed to import those files.')
      setIsLoading(false)
    }
  }

  const handleSubmit = async () => {
    if (bulkResult) {
      openBulkResult(bulkResult)
      return
    }
    if (isBulk) {
      await handleBulkSubmit()
      return
    }
    if (mode === 'link' && !detectedLinkType) {
      setSubmitError('Paste a Google Doc, Google Slides, or web page link.')
      return
    }
    if (mode !== 'link' && !htmlContent && !pdfFile && !mediaFile) return

    setIsLoading(true)
    setSubmitError('')
    try {
      let document
      if (mediaFile) {
        const uploadResult = await getSignedDocumentFileUploadUrl(
          mediaFile.name,
          mediaFile.type,
          mediaFile.size,
        )
        if (!uploadResult.ok) throw new Error(uploadResult.error)
        const uploadResponse = await fetch(uploadResult.signedUrl, {
          method: 'PUT',
          headers: { 'Content-Type': mediaFile.type || 'application/octet-stream' },
          body: mediaFile,
        })
        if (!uploadResponse.ok) throw new Error('Media upload failed. Please try again.')
        const result = await importMediaAsNative({
          storagePath: uploadResult.path,
          storageBucket: uploadResult.bucket,
          title: title.trim() || undefined,
          fileName: mediaFile.name,
          mimeType: mediaFile.type,
          sizeBytes: mediaFile.size,
        }, folderId, workspaceId)
        if (!result.ok) throw new Error(result.error)
        document = result.document
      } else if (pdfFile) {
        // Upload PDF directly to Supabase Storage via a signed URL,
        // bypassing Vercel's ~4.5 MB serverless body-size limit.
        // Step 1: get a signed upload URL from the server
        const uploadResult = await getSignedPdfUploadUrl(pdfFile.name)
        if (!uploadResult.ok) throw new Error(uploadResult.error)

        // Step 2: upload the PDF directly from the browser to Supabase Storage
        const uploadResponse = await fetch(uploadResult.signedUrl, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/pdf' },
          body: pdfFile,
        })
        if (!uploadResponse.ok) {
          const detail = await uploadResponse.text().catch(() => '')
          throw new Error(`PDF upload failed (${uploadResponse.status}): ${detail || 'unknown error'}`)
        }

        if (pdfImportMode === 'keep') {
          // Native PDF — store the original and extract text only
          const result = await importPdfAsNative({ storagePath: uploadResult.path, title: title.trim() || undefined }, folderId, workspaceId)
          if (!result.ok) throw new Error(result.error)
          document = result.document
        } else {
          // Convert to HTML — existing AI vision pipeline
          const result = await importPdfDocument({ storagePath: uploadResult.path, title: title.trim() || undefined }, folderId, workspaceId)
          if (!result.ok) throw new Error(result.error)
          document = result.document
        }
      } else if (mode === 'link') {
        const result = await importFromLink(url, title || undefined, folderId, workspaceId)
        if (!result.ok) throw new Error(result.error)
        document = result.document
      } else {
        const format =
          sourceFormat === 'markdown' ||
          (mode === 'paste' && !looksLikeHtmlMarkup(htmlContent) && looksLikeMarkdown(htmlContent))
            ? 'markdown'
            : 'html'
        document = await importDocument(
          htmlContent,
          title || undefined,
          mode,
          folderId,
          workspaceId,
          format,
        )
      }
      // Remember the doc so we can claim it after the user signs in.
      localStorage.setItem('pendingClaimDocId', document.id)
      // Show loading screen before redirect
      setShowLoadingScreen(true)
      handleClose()
      onImport()
      // Give the loading screen a beat to register before we navigate —
      // 500ms flashed by too quickly to read. ~1.2s reads as an
      // intentional "spinning up" transition without feeling slow.
      setTimeout(() => {
        const opened = openDocumentAfterAsync(router, `/documents/${document.id}`, openInNewTab)
        // Keep the loading screen up when we navigate in-tab — it covers
        // the transition until the editor route takes over.
        if (opened === 'new-tab') setShowLoadingScreen(false)
      }, 1200)
    } catch (error) {
      console.error('Failed to import document:', error)
      setSubmitError(error instanceof Error ? error.message : 'Failed to import document.')
      setIsLoading(false)
    }
  }

  const handleReset = () => {
    setHtmlContent('')
    setSourceFormat('html')
    setPdfFile(null)
    setMediaFile(null)
    setPdfImportMode(null)
    setFileName('')
    setUrl('')
    setUrlError('')
    setSubmitError('')
    setTitleTouched(false)
    setIsFetchingGoogleTitle(false)
    setGoogleProgressStep(0)
    setTitle('')
    resetBulk()
  }

  const handleStartOver = () => {
    // Abort any in-flight import
    if (abortController) {
      abortController.abort()
      setAbortController(null)
    }
    setIsLoading(false)
    handleReset()
  }

  const handleClose = () => {
    setIsOpen(false)
    setTitle('')
    setHtmlContent('')
    setSourceFormat('html')
    setPdfFile(null)
    setMediaFile(null)
    setPdfImportMode(null)
    setFileName('')
    setUrl('')
    setUrlError('')
    setSubmitError('')
    setTitleTouched(false)
    setIsFetchingGoogleTitle(false)
    setGoogleProgressStep(0)
    setMode(initialMode)
    resetBulk()
  }

  const handlePaste = async () => {
    try {
      const content = await readClipboardImportHtml()
      if (content) {
        setHtmlContent(content)
        setSourceFormat(
          !looksLikeHtmlMarkup(content) && looksLikeMarkdown(content)
            ? 'markdown'
            : 'html',
        )
      }
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'Could not read clipboard.')
    }
  }

  const handleTextareaPaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const imageFiles = getClipboardImageFiles(e.clipboardData)
    if (imageFiles.length === 0) return

    e.preventDefault()
    e.stopPropagation()
    setSubmitError('')
    try {
      const text = e.clipboardData.getData('text') || ''
      const content = await buildClipboardImportHtml(text, imageFiles)
      setHtmlContent((current) => [current.trim(), content].filter(Boolean).join('\n'))
      setSourceFormat('html')
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'Could not import pasted image.')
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
            Go
          </button>
        </DialogTrigger>
      )}
      <DialogContent className="sm:max-w-xl border-0 shadow-2xl max-h-[90vh] overflow-hidden flex flex-col">
        <DialogHeader className="pb-4">
          <p className="eyebrow mb-1">New Document</p>
          <DialogTitle className="font-serif text-2xl">Import Document</DialogTitle>
          <DialogDescription className="text-muted-foreground">
            Paste a link, upload HTML, Markdown, PDF, MP3, or MP4, or paste document content.
          </DialogDescription>
        </DialogHeader>
        
        <div className="space-y-5 py-2 flex-1 overflow-y-auto">
          {/* Mode Toggle */}
          <div className="grid grid-cols-3 gap-1 p-1 bg-muted rounded-lg">
            <button
              onClick={() => { setMode('link'); handleReset() }}
              className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-md text-sm font-medium transition-all ${
                mode === 'link'
                  ? 'bg-background shadow-sm text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Link2 className="size-4" />
              <span>Link</span>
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
              <span>Upload</span>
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
              <span>Paste</span>
            </button>
          </div>

          {/* Title input — in folder mode the folder name titles the group
              instead, and each document takes its own file name. */}
          {!(isBulk && bulkMode === 'folder') && (
          <div className="space-y-2">
            <label htmlFor="title" className="text-sm font-medium">
              {isBulk ? 'Document Title' : 'Page Title'}
            </label>
            <Input
              id="title"
              placeholder={isBulk ? 'Title for the tabbed document' : 'Enter a title for your page'}
              value={title}
              onChange={(e) => {
                setTitleTouched(true)
                setTitle(e.target.value)
              }}
              className="bg-muted/50 border-0 focus-visible:ring-1 focus-visible:ring-citron-signal"
            />
            {mode === 'link' && isFetchingGoogleTitle && !title && (
              <p className="text-xs text-muted-foreground">
                Reading title from {isGoogleDocsUrl(url) ? 'Google Docs' : 'Google Slides'}...
              </p>
            )}
          </div>
          )}
          
          {/* Upload Mode */}
          {mode === 'upload' && (
            <>
              {isLoading && pdfFile && (
                <div className="rounded-xl border bg-background p-4" style={{ borderColor: 'var(--border)' }}>
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 size-9 shrink-0 rounded-full bg-accent/10 flex items-center justify-center">
                      <Loader2 className="size-5 animate-spin text-accent" />
                    </div>
                    <div className="min-w-0 space-y-2">
                      <div>
                        <p className="text-sm font-medium">
                          {pdfImportMode === 'keep' ? 'Importing PDF' : 'Converting PDF'}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {pdfImportMode === 'keep'
                            ? 'Uploading and extracting text for search and chat.'
                            : 'PDFs are redesigned with AI. This can take 1-3 minutes.'}
                        </p>
                      </div>
                      <p className="text-sm text-foreground">
                        {(pdfImportMode === 'keep' ? PDF_NATIVE_IMPORT_STEPS : PDF_IMPORT_STEPS)[googleProgressStep]}
                      </p>
                      <button
                        onClick={handleStartOver}
                        className="text-xs text-accent hover:text-accent/80 transition-colors underline underline-offset-2 mt-1"
                      >
                        Start over
                      </button>
                    </div>
                  </div>
                </div>
              )}
              {isBulk ? (
                <BulkImportPanel
                  files={bulkFiles}
                  skipped={bulkSkipped}
                  mode={bulkMode}
                  onModeChange={setBulkMode}
                  folderName={folderName}
                  onFolderNameChange={setFolderName}
                  progress={bulkProgress}
                  onClear={handleReset}
                  disabled={isLoading}
                />
              ) : !htmlContent && !pdfFile && !mediaFile ? (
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
                    multiple
                    accept=".html,.htm,.md,.markdown,.pdf,.mp3,.m4a,.wav,.aac,.ogg,.mp4,.m4v,.mov,.webm,text/html,text/markdown,application/pdf,audio/*,video/*"
                    className="hidden"
                    onChange={handleFileInput}
                  />
                  <div className="size-14 rounded-full bg-muted flex items-center justify-center mb-4">
                    <FileCode2 className="size-7 text-muted-foreground" />
                  </div>
                  <p className="text-sm font-medium mb-1">
                    Drop HTML, Markdown, PDF, MP3, or MP4 files here
                  </p>
                  <p className="text-xs text-muted-foreground">
                    or click to browse your files
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Pick several HTML files to import them as tabs or a folder
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between rounded-xl bg-muted p-4">
                    <div className="flex items-center gap-4">
                      <div className="size-12 rounded-lg bg-accent/10 flex items-center justify-center">
                        {pdfFile ? (
                          <FileText className="size-6 text-accent" />
                        ) : mediaFile && getMediaType(mediaFile) === 'audio' ? (
                          <FileAudio2 className="size-6 text-accent" />
                        ) : mediaFile ? (
                          <FileVideo2 className="size-6 text-accent" />
                        ) : (
                          <FileCode2 className="size-6 text-accent" />
                        )}
                      </div>
                      <div>
                        <p className="text-sm font-medium">{fileName}</p>
                        <p className="text-xs text-muted-foreground">
                          {pdfFile
                            ? pdfFile.size < 1024 * 1024
                              ? `${(pdfFile.size / 1024).toFixed(1)} KB`
                              : `${(pdfFile.size / 1024 / 1024).toFixed(1)} MB`
                            : mediaFile
                              ? mediaFile.size < 1024 * 1024
                                ? `${(mediaFile.size / 1024).toFixed(1)} KB`
                                : `${(mediaFile.size / 1024 / 1024).toFixed(1)} MB`
                            : `${(htmlContent.length / 1024).toFixed(1)} KB`}
                        </p>
                      </div>
                    </div>
                    {!isLoading && (
                      <button
                        onClick={handleReset}
                        className="size-8 rounded-lg hover:bg-background flex items-center justify-center transition-colors"
                      >
                        <X className="size-4 text-muted-foreground" />
                      </button>
                    )}
                  </div>
                  {pdfFile && (
                    <div className="space-y-2 mt-2">
                      <p className="text-xs font-medium text-foreground px-1">How do you want to import this PDF?</p>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setPdfImportMode('keep')}
                          className={`flex flex-col items-center gap-1.5 p-3 rounded-lg border text-center transition-all ${
                            pdfImportMode === 'keep'
                              ? 'border-accent bg-accent/5 ring-1 ring-citron-signal'
                              : 'border-border hover:border-accent/50 hover:bg-muted/50'
                          }`}
                        >
                          <FileIcon className="size-5 text-red-500" />
                          <span className="text-xs font-medium">Keep as PDF</span>
                          <span className="text-[10px] text-muted-foreground leading-tight">
                            View the original PDF. Select text, comment, and chat.
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPdfImportMode('convert')}
                          className={`flex flex-col items-center gap-1.5 p-3 rounded-lg border text-center transition-all ${
                            pdfImportMode === 'convert'
                              ? 'border-accent bg-accent/5 ring-1 ring-citron-signal'
                              : 'border-border hover:border-accent/50 hover:bg-muted/50'
                          }`}
                        >
                          <FileCode2 className="size-5 text-accent" />
                          <span className="text-xs font-medium">Convert to HTML</span>
                          <span className="text-[10px] text-muted-foreground leading-tight">
                            AI-redesigned editable page. Takes 1-3 min.
                          </span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {/* Paste Mode */}
          {mode === 'paste' && (
            <div className="space-y-3">
              <div className="flex items-start gap-3 rounded-xl border bg-accent/5 p-3 text-sm text-foreground/80" style={{ borderColor: 'var(--border)' }}>
                <span className="mt-0.5 text-base leading-none" aria-hidden="true">💡</span>
                <p className="leading-relaxed text-xs">
                  <span className="font-medium text-foreground">Tip:</span>{' '}
                  Open your Google Doc or web page, select all (Ctrl+A / Cmd+A), copy, and paste here. Formatting, images, and tables carry over.
                </p>
              </div>
              <div className="flex items-center justify-between">
                <label htmlFor="html-paste" className="text-sm font-medium">
                  Document Content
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
                placeholder="Paste document text, images, or HTML here...

Example:
Project Plan

Goals
- Launch the first draft
- Review with the team

Or paste screenshots and full HTML markup."
                value={htmlContent}
                  onChange={(e) => {
                    const value = e.target.value
                    setHtmlContent(value)
                    setSourceFormat(
                      !looksLikeHtmlMarkup(value) && looksLikeMarkdown(value)
                        ? 'markdown'
                        : 'html',
                    )
                  }}
                onPaste={handleTextareaPaste}
                className="h-[200px] max-h-[200px] bg-muted/50 border-0 focus-visible:ring-1 focus-visible:ring-citron-signal font-mono text-sm resize-none overflow-auto"
              />
              {htmlContent && (
                <p className="text-xs text-muted-foreground">
                  {(htmlContent.length / 1024).toFixed(1)} KB detected as {sourceFormat === 'markdown' ? 'Markdown' : looksLikeHtmlMarkup(htmlContent) ? 'HTML' : 'plain text'}
                </p>
              )}
            </div>
          )}

          {/* Link Mode */}
          {mode === 'link' && (
            <div className="space-y-4">
              {isLoading && (
                <div className="rounded-xl border bg-background p-4" style={{ borderColor: 'var(--border)' }}>
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 size-9 shrink-0 rounded-full bg-accent/10 flex items-center justify-center">
                      <Loader2 className="size-5 animate-spin text-accent" />
                    </div>
                    <div className="min-w-0 space-y-2 flex-1">
                      <div>
                        <p className="text-sm font-medium">
                          Processing {getDetectedLinkLabel(detectedLinkType)}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Detected {getDetectedLinkLabel(detectedLinkType)}. AI conversion can take 2-5 minutes for Google files.
                        </p>
                      </div>
                      <p className="text-sm text-foreground">
                        {getLinkImportSteps(detectedLinkType)[googleProgressStep]}
                      </p>
                      <button
                        onClick={handleStartOver}
                        className="text-xs text-accent hover:text-accent/80 transition-colors underline underline-offset-2 mt-1"
                      >
                        Start over with a different link
                      </button>
                    </div>
                  </div>
                </div>
              )}
              {!isLoading && (
                <div className="flex items-start gap-3 rounded-xl border bg-accent/5 p-4 text-sm text-foreground/80" style={{ borderColor: 'var(--border)' }}>
                  <span className="mt-0.5 text-base leading-none" aria-hidden="true">💡</span>
                  <p className="leading-relaxed">
                    <span className="font-medium text-foreground">Tip:</span>{' '}
                    {detectedLinkType === 'google-doc' || detectedLinkType === 'google-slides' ? (
                      <>In {detectedLinkType === 'google-doc' ? 'Google Docs' : 'Google Slides'}, click Share &gt; General access &gt; Anyone with link &gt; Viewer, then paste the link.</>
                    ) : (
                      <>Importing from Google Docs or Slides? Set sharing first — click Share &gt; General access &gt; Anyone with link &gt; Viewer before you paste the link, or the import can&apos;t read the file.</>
                    )}
                  </p>
                </div>
              )}
              <div className="space-y-2">
                <label htmlFor="link-input" className="text-sm font-medium">
                  Link
                </label>
                <div className="relative">
                  {detectedLinkType === 'google-doc' ? (
                    <FileText className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                  ) : detectedLinkType === 'google-slides' ? (
                    <Presentation className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                  ) : (
                    <Link2 className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                  )}
                  <Input
                    id="link-input"
                    type="url"
                    placeholder="Paste a Google Doc, Slides deck, or web page link"
                    value={url}
                    onChange={(e) => {
                      setUrl(e.target.value)
                      setUrlError('')
                      setSubmitError('')
                      setTitleTouched(false)
                    }}
                    className="pl-10 bg-muted/50 border-0 focus-visible:ring-1 focus-visible:ring-citron-signal"
                  />
                </div>
                {url && detectedLinkType && (
                  <p className="text-xs text-muted-foreground">
                    Detected {getDetectedLinkLabel(detectedLinkType)}.
                  </p>
                )}
                {url && !detectedLinkType && (
                  <p className="text-xs text-destructive">
                    Paste a Google Doc, Google Slides, or web page link.
                  </p>
                )}
                {urlError && (
                  <p className="text-xs text-destructive">{urlError}</p>
                )}
                <p className="text-xs text-muted-foreground">
                  Google files and pasted plain text are redesigned with AI. Web pages are imported directly into editable regions.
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
            disabled={
              bulkResult
                ? false
                : isBulk
                  ? !bulkMode || isLoading
                  : mode === 'link'
                    ? !url || isLoading
                    : mediaFile
                      ? isLoading
                    : pdfFile
                      ? (!pdfImportMode || isLoading)
                      : (!htmlContent || isLoading)
            }
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-foreground text-background hover:bg-foreground/90 transition-colors text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isLoading ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                {isBulk
                  ? `Importing ${bulkProgress ? `${Math.min(bulkProgress.completed + 1, bulkProgress.total)}/${bulkProgress.total}` : ''}...`
                  : mode === 'link'
                    ? 'Processing...'
                    : 'Importing...'}
              </>
            ) : bulkResult ? (
              bulkResult.documentId ? 'Open document' : 'Open folder'
            ) : (
              'Go'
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
