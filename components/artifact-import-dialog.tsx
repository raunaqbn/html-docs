'use client'

import { useState, useCallback, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { Upload, Loader2, ClipboardPaste, FileCode2, X } from 'lucide-react'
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
import { importDocument } from '@/lib/actions/documents'
import { openDocumentAfterAsync } from '@/lib/open-document'
import {
  buildClipboardImportHtml,
  extractRichPaste,
  getClipboardImageFiles,
  looksLikeHtmlMarkup,
  readClipboardImportHtml,
  type ClipboardSource,
} from '@/lib/clipboard-import'

interface ArtifactImportDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onImport: () => void
  /** Open the imported doc in a new tab (dashboard behavior) */
  openInNewTab?: boolean
  folderId?: string | null
  workspaceId?: string | null
}

type ArtifactMode = 'paste' | 'upload'

export function ArtifactImportDialog({
  open,
  onOpenChange,
  onImport,
  openInNewTab,
  folderId,
  workspaceId,
}: ArtifactImportDialogProps) {
  const router = useRouter()
  const [mode, setMode] = useState<ArtifactMode>('paste')
  const [title, setTitle] = useState('')
  const [htmlContent, setHtmlContent] = useState('')
  const [fileName, setFileName] = useState('')
  const [isDragging, setIsDragging] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')
  const [richSource, setRichSource] = useState<ClipboardSource | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleClose = () => {
    onOpenChange(false)
    setTitle('')
    setHtmlContent('')
    setFileName('')
    setError('')
    setIsLoading(false)
    setMode('paste')
    setIsDragging(false)
    setRichSource(null)
  }

  const handleFileSelected = useCallback((file: File) => {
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
    if (file && (file.type === 'text/html' || /\.html?$/i.test(file.name))) {
      handleFileSelected(file)
    }
  }, [handleFileSelected])

  const handleFileInput = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) handleFileSelected(file)
  }, [handleFileSelected])

  const handlePaste = async () => {
    try {
      const content = await readClipboardImportHtml()
      if (content) setHtmlContent(content)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read clipboard.')
    }
  }

  const handleTextareaPaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    // First, try to extract rich HTML (Google Docs, Notion, Word, etc.)
    const richResult = extractRichPaste(e.nativeEvent.clipboardData!)
    if (richResult.isRichContent) {
      e.preventDefault()
      e.stopPropagation()
      setError('')
      setHtmlContent(richResult.html)
      setRichSource(richResult.source)
      return
    }

    // Fall back to image handling
    const imageFiles = getClipboardImageFiles(e.clipboardData)
    if (imageFiles.length === 0) {
      setRichSource(null)
      return
    }
    e.preventDefault()
    e.stopPropagation()
    setError('')
    setRichSource(null)
    try {
      const text = e.clipboardData.getData('text') || ''
      const content = await buildClipboardImportHtml(text, imageFiles)
      setHtmlContent((current) => [current.trim(), content].filter(Boolean).join('\n'))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not import pasted image.')
    }
  }

  const handleSubmit = async () => {
    if (!htmlContent) return
    setIsLoading(true)
    setError('')
    try {
      const document = await importDocument(htmlContent, title || undefined, mode, folderId, workspaceId)
      localStorage.setItem('pendingClaimDocId', document.id)
      handleClose()
      onImport()
      setTimeout(() => {
        openDocumentAfterAsync(router, `/documents/${document.id}`, openInNewTab)
      }, 300)
    } catch (err) {
      console.error('Failed to import artifact:', err)
      setError(err instanceof Error ? err.message : 'Failed to import artifact.')
      setIsLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) handleClose(); else onOpenChange(true) }}>
      <DialogContent className="sm:max-w-lg border-0 shadow-2xl max-h-[90vh] overflow-hidden flex flex-col">
        <DialogHeader className="pb-3">
          <p className="eyebrow mb-1">Import Artifact</p>
          <DialogTitle className="font-serif text-2xl">Paste or upload HTML</DialogTitle>
          <DialogDescription className="text-muted-foreground">
            Grab the HTML from Claude, ChatGPT, or any AI tool and bring it here.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-1 flex-1 overflow-y-auto">
          {/* Mode toggle */}
          <div className="grid grid-cols-2 gap-1 p-1 bg-muted rounded-lg">
            <button
              onClick={() => setMode('paste')}
              className={`flex items-center justify-center gap-2 py-2 px-3 rounded-md text-sm font-medium transition-all ${
                mode === 'paste'
                  ? 'bg-background shadow-sm text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <ClipboardPaste className="size-4" />
              <span>Paste HTML</span>
            </button>
            <button
              onClick={() => setMode('upload')}
              className={`flex items-center justify-center gap-2 py-2 px-3 rounded-md text-sm font-medium transition-all ${
                mode === 'upload'
                  ? 'bg-background shadow-sm text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Upload className="size-4" />
              <span>Upload .html</span>
            </button>
          </div>

          {/* Title */}
          <div className="space-y-1.5">
            <label htmlFor="artifact-title" className="text-sm font-medium">
              Page Title <span className="text-muted-foreground font-normal">(optional)</span>
            </label>
            <Input
              id="artifact-title"
              placeholder="e.g. Claude analysis, ChatGPT report"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          {/* Paste mode */}
          {mode === 'paste' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label htmlFor="artifact-html" className="text-sm font-medium">
                  HTML Content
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
                id="artifact-html"
                placeholder={'Paste your artifact HTML here...\n\nIn Claude: click "Copy" on any artifact\nIn ChatGPT: click "Copy code" on the HTML block'}
                value={htmlContent}
                onChange={(e) => setHtmlContent(e.target.value)}
                onPaste={handleTextareaPaste}
                className="h-[180px] max-h-[180px] bg-muted/50 border-0 focus-visible:ring-1 focus-visible:ring-citron-signal font-mono text-sm resize-none overflow-auto"
              />
              {htmlContent && (
                <div className="flex items-center justify-between">
                  <p className="text-xs text-muted-foreground">
                    {(htmlContent.length / 1024).toFixed(1)} KB &middot; detected as {looksLikeHtmlMarkup(htmlContent) ? 'HTML' : 'plain text'}
                  </p>
                  {richSource && (
                    <div className="flex items-center gap-2 text-xs">
                      <span className="rounded-md bg-accent/10 px-2 py-0.5 font-medium text-accent">
                        {richSource === 'google-docs' ? 'Google Docs' : richSource === 'notion' ? 'Notion' : richSource === 'word' ? 'Word' : 'Rich content'}
                      </span>
                      <button
                        onClick={() => {
                          // Re-read as plain text by stripping tags
                          const tmp = document.createElement('div')
                          tmp.innerHTML = htmlContent
                          setHtmlContent(tmp.textContent || tmp.innerText || '')
                          setRichSource(null)
                        }}
                        className="text-muted-foreground hover:text-foreground underline underline-offset-2"
                      >
                        Use plain text
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Upload mode */}
          {mode === 'upload' && (
            <div className="space-y-2">
              <label className="text-sm font-medium">HTML File</label>
              {fileName ? (
                <div className="flex items-center gap-3 rounded-lg border bg-muted/50 px-4 py-3">
                  <FileCode2 className="size-5 text-accent shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{fileName}</p>
                    <p className="text-xs text-muted-foreground">
                      {(htmlContent.length / 1024).toFixed(1)} KB
                    </p>
                  </div>
                  <button
                    onClick={() => { setFileName(''); setHtmlContent('') }}
                    className="p-1 rounded hover:bg-muted transition-colors"
                  >
                    <X className="size-4 text-muted-foreground" />
                  </button>
                </div>
              ) : (
                <div
                  onDragOver={(e) => { e.preventDefault(); setIsDragging(true) }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-6 py-10 cursor-pointer transition-colors ${
                    isDragging
                      ? 'border-accent bg-accent/5'
                      : 'border-border hover:border-accent/50 hover:bg-muted/50'
                  }`}
                >
                  <Upload className="size-6 text-muted-foreground" />
                  <p className="text-sm text-muted-foreground">
                    Drop an <span className="font-medium text-foreground">.html</span> file here or click to browse
                  </p>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".html,.htm,text/html"
                    onChange={handleFileInput}
                    className="hidden"
                  />
                </div>
              )}
            </div>
          )}

          {error && (
            <p className="text-sm text-destructive">{error}</p>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-3 border-t" style={{ borderColor: 'var(--border)' }}>
          <Button variant="outline" onClick={handleClose}>
            Cancel
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={!htmlContent || isLoading}
            className="gap-2"
          >
            {isLoading ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Importing…
              </>
            ) : (
              'Import artifact'
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
