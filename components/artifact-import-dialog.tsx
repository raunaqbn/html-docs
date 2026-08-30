'use client'

import { useState, useCallback, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { Upload, Loader2, ClipboardPaste, FileCode2, X, FileText, ImageIcon, FileAudio2, FileVideo2 } from 'lucide-react'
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
  getSignedPdfUploadUrl,
  getSignedDocumentFileUploadUrl,
  importDocument,
  importMediaAsNative,
  importPdfAsNative,
} from '@/lib/actions/documents'
import { openDocumentAfterAsync } from '@/lib/open-document'
import {
  buildClipboardImportHtml,
  extractRichPaste,
  fileToDataUrl,
  getClipboardImageFiles,
  looksLikeHtmlMarkup,
  readClipboardImportHtml,
  validateImageFiles,
  type ClipboardSource,
} from '@/lib/clipboard-import'
import { isOfficeFile, parseOfficeFile } from '@/lib/office-parser'
import { BulkImportPanel } from '@/components/bulk-import-panel'
import {
  MAX_HTML_IMPORT_BYTES,
  formatBytes,
  readBulkImportFiles,
  runBulkImport,
  type BulkImportFile,
  type BulkImportMode,
  type BulkImportProgress,
  type BulkImportResult,
  type ReadBulkFilesResult,
} from '@/lib/bulk-import'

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
type ArtifactFormat = 'html' | 'markdown' | 'text' | 'pdf' | 'audio' | 'video' | 'docx' | 'xlsx' | 'pptx' | 'image'

const TEXT_FILE_PATTERN = /\.(html?|md|markdown|txt|csv|tsv|json|ya?ml|xml|svg|css|jsx?|tsx?)$/i

function detectTextFormat(value: string, fileName = ''): ArtifactFormat {
  if (/\.md(?:own)?$/i.test(fileName)) return 'markdown'
  if (looksLikeHtmlMarkup(value) || /<svg\b[^>]*>/i.test(value)) return 'html'
  if (
    /^\s{0,3}#{1,6}\s+/m.test(value) ||
    /\[[^\]]+\]\([^)]+\)/.test(value) ||
    /(^|\s)(\*\*|__)[^\n]+\2/.test(value) ||
    /^\s*[-*+]\s+/m.test(value)
  ) return 'markdown'
  return 'text'
}

function formatLabel(format: ArtifactFormat | null): string {
  switch (format) {
    case 'html': return 'HTML'
    case 'markdown': return 'Markdown'
    case 'text': return 'plain text'
    case 'pdf': return 'PDF'
    case 'audio': return 'audio'
    case 'video': return 'video'
    case 'docx': return 'Word document'
    case 'xlsx': return 'Excel workbook'
    case 'pptx': return 'PowerPoint deck'
    case 'image': return 'image'
    default: return 'artifact'
  }
}

function fileStem(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '')
}

function isPdfFile(file: File): boolean {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
}

function nativeMediaFormat(file: File): 'audio' | 'video' | null {
  if (file.type.startsWith('audio/') || /\.(mp3|m4a|wav|aac|ogg)$/i.test(file.name)) return 'audio'
  if (file.type.startsWith('video/') || /\.(mp4|m4v|mov|webm)$/i.test(file.name)) return 'video'
  return null
}

function isImageFile(file: File): boolean {
  return file.type.startsWith('image/') || /\.(png|jpe?g|gif|webp|avif|svg)$/i.test(file.name)
}

function escapeAttribute(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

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
  const [nativeFile, setNativeFile] = useState<File | null>(null)
  const [detectedFormat, setDetectedFormat] = useState<ArtifactFormat | null>(null)
  const [fileName, setFileName] = useState('')
  const [isDragging, setIsDragging] = useState(false)
  const [isParsing, setIsParsing] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')
  const [richSource, setRichSource] = useState<ClipboardSource | null>(null)
  // Multi-file selections take the bulk branch (lib/bulk-import.ts) instead of
  // the single-artifact state above.
  const [bulkFiles, setBulkFiles] = useState<BulkImportFile[]>([])
  const [bulkSkipped, setBulkSkipped] = useState<ReadBulkFilesResult['skipped']>([])
  const [bulkMode, setBulkMode] = useState<BulkImportMode | null>(null)
  const [folderName, setFolderName] = useState('')
  const [bulkProgress, setBulkProgress] = useState<BulkImportProgress | null>(null)
  const [bulkResult, setBulkResult] = useState<BulkImportResult | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const isBulk = bulkFiles.length > 1

  const resetBulk = useCallback(() => {
    setBulkFiles([])
    setBulkSkipped([])
    setBulkMode(null)
    setFolderName('')
    setBulkProgress(null)
    setBulkResult(null)
  }, [])

  const handleClose = () => {
    onOpenChange(false)
    setTitle('')
    setHtmlContent('')
    setNativeFile(null)
    setDetectedFormat(null)
    setFileName('')
    setError('')
    setIsLoading(false)
    setIsParsing(false)
    setMode('paste')
    setIsDragging(false)
    setRichSource(null)
    resetBulk()
  }

  const clearSource = useCallback(() => {
    setHtmlContent('')
    setNativeFile(null)
    setDetectedFormat(null)
    setFileName('')
    setError('')
    setRichSource(null)
    resetBulk()
    if (fileInputRef.current) fileInputRef.current.value = ''
  }, [resetBulk])

  const handleFileSelected = useCallback(async (file: File) => {
    clearSource()
    setFileName(file.name)
    setIsParsing(true)
    if (!title) setTitle(fileStem(file.name))

    try {
      if (isPdfFile(file)) {
        setNativeFile(file)
        setDetectedFormat('pdf')
        return
      }

      const mediaFormat = nativeMediaFormat(file)
      if (mediaFormat) {
        setNativeFile(file)
        setDetectedFormat(mediaFormat)
        return
      }

      if (isOfficeFile(file)) {
        const parsed = await parseOfficeFile(file)
        setHtmlContent(parsed.content)
        setDetectedFormat(parsed.format)
        return
      }

      if (isImageFile(file)) {
        validateImageFiles([file])
        const source = await fileToDataUrl(file)
        setHtmlContent(`<figure><img src="${source}" alt="${escapeAttribute(file.name)}"></figure>`)
        setDetectedFormat('image')
        return
      }

      const isTextFile = TEXT_FILE_PATTERN.test(file.name) || file.type.startsWith('text/')
      if (!isTextFile) {
        throw new Error('This file type is not supported yet. Try HTML, Markdown, PDF, MP3, MP4, Word, Excel, PowerPoint, or an image.')
      }
      // The content travels to importDocument as a server-action argument, so
      // it has to fit the request body budget. Catch it here with a readable
      // message rather than at the edge.
      if (file.size > MAX_HTML_IMPORT_BYTES) {
        throw new Error(
          `${file.name} is ${formatBytes(file.size)} — the limit for a single document is ${formatBytes(MAX_HTML_IMPORT_BYTES)}.`,
        )
      }

      const content = await file.text()
      setHtmlContent(content)
      setDetectedFormat(detectTextFormat(content, file.name))
    } catch (err) {
      setFileName('')
      setError(err instanceof Error ? err.message : 'Could not read that file.')
    } finally {
      setIsParsing(false)
    }
  }, [clearSource, title])

  /**
   * Route a selection: one file keeps the single-artifact flow (which handles
   * PDFs, Office files, and images); two or more switch to the bulk branch,
   * where the user chooses tabs or a folder.
   */
  const handleFilesSelected = useCallback(async (files: File[]) => {
    if (files.length === 0) return
    if (files.length === 1) {
      await handleFileSelected(files[0])
      return
    }

    clearSource()
    setIsParsing(true)
    try {
      const result = await readBulkImportFiles(files)
      if (result.files.length === 0) {
        setBulkSkipped(result.skipped)
        setError('None of those files can be imported together. Try HTML or Markdown files.')
        return
      }
      // Everything but one file was skipped — fall back to the single-artifact
      // flow so PDF/Office/image handling still applies.
      if (result.files.length === 1 && result.skipped.length > 0) {
        const only = files.find((file) => file.name === result.files[0].fileName)
        if (only) {
          await handleFileSelected(only)
          setBulkSkipped(result.skipped)
          return
        }
      }
      setBulkFiles(result.files)
      setBulkSkipped(result.skipped)
      setBulkMode('tabs')
      setFolderName('')
      if (!title) setTitle(fileStem(result.files[0].fileName))
    } finally {
      setIsParsing(false)
    }
  }, [clearSource, handleFileSelected, title])

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(false)
    void handleFilesSelected(Array.from(e.dataTransfer.files))
  }, [handleFilesSelected])

  const handleFileInput = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    void handleFilesSelected(Array.from(e.target.files ?? []))
  }, [handleFilesSelected])

  const handlePaste = async () => {
    try {
      const content = await readClipboardImportHtml()
      if (content) {
        setHtmlContent(content)
        setDetectedFormat(detectTextFormat(content))
      }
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
      setDetectedFormat('html')
      setRichSource(richResult.source)
      return
    }

    // Fall back to image handling
    const imageFiles = getClipboardImageFiles(e.clipboardData)
    if (imageFiles.length === 0) {
      setRichSource(null)
      const pastedText = e.clipboardData.getData('text') || ''
      window.setTimeout(() => setDetectedFormat(detectTextFormat(pastedText)), 0)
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
      setDetectedFormat('image')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not import pasted image.')
    }
  }

  /** Leave the dialog and open whatever the bulk run produced. */
  const openBulkResult = (result: BulkImportResult) => {
    if (result.documentId) localStorage.setItem('pendingClaimDocId', result.documentId)
    handleClose()
    onImport()
    setTimeout(() => {
      openDocumentAfterAsync(router, result.href, openInNewTab)
    }, 300)
  }

  const handleBulkSubmit = async () => {
    if (!bulkMode) {
      setError('Choose whether these files become tabs or separate documents.')
      return
    }
    if (bulkMode === 'folder' && !folderName.trim()) {
      setError('Name the folder these documents will go in.')
      return
    }

    setIsLoading(true)
    setError('')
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
        setError(
          `Imported ${result.imported} of ${bulkFiles.length}. Failed: ${result.failed.join(', ')}.`,
        )
        setIsLoading(false)
        return
      }
      openBulkResult(result)
    } catch (err) {
      console.error('Failed to bulk import:', err)
      setBulkProgress(null)
      setError(err instanceof Error ? err.message : 'Failed to import those files.')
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
    if (!htmlContent && !nativeFile) return
    setIsLoading(true)
    setError('')
    try {
      let document
      if (nativeFile) {
        if (isPdfFile(nativeFile)) {
          const upload = await getSignedPdfUploadUrl(nativeFile.name)
          if (!upload.ok) throw new Error(upload.error)
          const response = await fetch(upload.signedUrl, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/pdf' },
            body: nativeFile,
          })
          if (!response.ok) throw new Error('The PDF upload failed. Please try again.')
          const result = await importPdfAsNative(
            { storagePath: upload.path, title: title.trim() || undefined },
            folderId,
            workspaceId,
          )
          if (!result.ok) throw new Error(result.error)
          document = result.document
        } else {
          const upload = await getSignedDocumentFileUploadUrl(
            nativeFile.name,
            nativeFile.type,
            nativeFile.size,
          )
          if (!upload.ok) throw new Error(upload.error)
          const response = await fetch(upload.signedUrl, {
            method: 'PUT',
            headers: { 'Content-Type': nativeFile.type || 'application/octet-stream' },
            body: nativeFile,
          })
          if (!response.ok) throw new Error('The media upload failed. Please try again.')
          const result = await importMediaAsNative({
            storagePath: upload.path,
            storageBucket: upload.bucket,
            title: title.trim() || undefined,
            fileName: nativeFile.name,
            mimeType: nativeFile.type,
            sizeBytes: nativeFile.size,
          }, folderId, workspaceId)
          if (!result.ok) throw new Error(result.error)
          document = result.document
        }
      } else {
        const format = detectedFormat ?? detectTextFormat(htmlContent, fileName)
        const source = format === 'text' ? 'paste' : mode
        document = await importDocument(
          htmlContent,
          title || undefined,
          source,
          folderId,
          workspaceId,
          format === 'markdown' ? 'markdown' : 'html',
        )
      }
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
          <p className="eyebrow mb-1">New document</p>
          <DialogTitle className="font-serif text-2xl">Import artifact</DialogTitle>
          <DialogDescription className="text-muted-foreground">
            Upload a file or paste content. We detect the format and import it appropriately.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-1 flex-1 overflow-y-auto">
          {/* Mode toggle */}
          <div className="grid grid-cols-2 gap-1 p-1 bg-muted rounded-lg">
            <button
              onClick={() => {
                if (mode !== 'paste') clearSource()
                setMode('paste')
              }}
              className={`flex items-center justify-center gap-2 py-2 px-3 rounded-md text-sm font-medium transition-all ${
                mode === 'paste'
                  ? 'bg-background shadow-sm text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <ClipboardPaste className="size-4" />
              <span>Paste</span>
            </button>
            <button
              onClick={() => {
                if (mode !== 'upload') clearSource()
                setMode('upload')
              }}
              className={`flex items-center justify-center gap-2 py-2 px-3 rounded-md text-sm font-medium transition-all ${
                mode === 'upload'
                  ? 'bg-background shadow-sm text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Upload className="size-4" />
              <span>Upload</span>
            </button>
          </div>

          {/* Title — in folder mode the folder name titles the group instead,
              and each document takes its own file name. */}
          {!(isBulk && bulkMode === 'folder') && (
            <div className="space-y-1.5">
              <label htmlFor="artifact-title" className="text-sm font-medium">
                {isBulk ? 'Document title' : 'Page Title'}{' '}
                <span className="text-muted-foreground font-normal">(optional)</span>
              </label>
              <Input
                id="artifact-title"
                placeholder={isBulk ? 'Title for the tabbed document' : 'Artifact title'}
                value={title}
                disabled={isLoading}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
          )}

          {/* Paste mode */}
          {mode === 'paste' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label htmlFor="artifact-html" className="text-sm font-medium">
                  Artifact content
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
                placeholder={'Paste HTML, Markdown, plain text, rich document content, or an image…'}
                value={htmlContent}
                onChange={(e) => {
                  setHtmlContent(e.target.value)
                  setDetectedFormat(detectTextFormat(e.target.value))
                }}
                onPaste={handleTextareaPaste}
                className="h-[180px] max-h-[180px] bg-muted/50 border-0 focus-visible:ring-1 focus-visible:ring-citron-signal font-mono text-sm resize-none overflow-auto"
              />
              {htmlContent && (
                <div className="flex items-center justify-between">
                  <p className="text-xs text-muted-foreground">
                    {(htmlContent.length / 1024).toFixed(1)} KB &middot; detected as {formatLabel(detectedFormat ?? detectTextFormat(htmlContent))}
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
                          setDetectedFormat('text')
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
              <label className="text-sm font-medium">
                {isBulk ? 'Artifact files' : 'Artifact file'}
              </label>
              {isBulk ? (
                <BulkImportPanel
                  files={bulkFiles}
                  skipped={bulkSkipped}
                  mode={bulkMode}
                  onModeChange={setBulkMode}
                  folderName={folderName}
                  onFolderNameChange={setFolderName}
                  progress={bulkProgress}
                  onClear={clearSource}
                  disabled={isLoading}
                />
              ) : fileName ? (
                <div className="flex items-center gap-3 rounded-lg border bg-muted/50 px-4 py-3">
                  {detectedFormat === 'image' ? (
                    <ImageIcon className="size-5 shrink-0 text-accent" />
                  ) : detectedFormat === 'audio' ? (
                    <FileAudio2 className="size-5 shrink-0 text-accent" />
                  ) : detectedFormat === 'video' ? (
                    <FileVideo2 className="size-5 shrink-0 text-accent" />
                  ) : detectedFormat === 'pdf' ? (
                    <FileText className="size-5 shrink-0 text-accent" />
                  ) : (
                    <FileCode2 className="size-5 shrink-0 text-accent" />
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{fileName}</p>
                    <p className="text-xs text-muted-foreground">
                      {isParsing ? 'Detecting format…' : `Detected as ${formatLabel(detectedFormat)}`}
                    </p>
                  </div>
                  <button
                    onClick={clearSource}
                    disabled={isParsing || isLoading}
                    aria-label="Remove selected file"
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
                    Drop artifacts here or click to browse
                  </p>
                  <p className="text-center text-xs text-muted-foreground">
                    HTML, Markdown, PDF, MP3, MP4, Word, Excel, PowerPoint, or image
                  </p>
                  <p className="text-center text-xs text-muted-foreground">
                    Drop several HTML files to import them as tabs or a folder
                  </p>
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept=".html,.htm,.md,.markdown,.txt,.csv,.tsv,.json,.yaml,.yml,.xml,.svg,.css,.js,.jsx,.ts,.tsx,.pdf,.mp3,.m4a,.wav,.aac,.ogg,.mp4,.m4v,.mov,.webm,.docx,.xlsx,.pptx,image/*,audio/*,video/*"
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
            disabled={
              bulkResult
                ? false
                : isBulk
                  ? !bulkMode || isLoading || isParsing
                  : (!htmlContent && !nativeFile) || isLoading || isParsing
            }
            className="gap-2"
          >
            {isLoading ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                {isBulk
                  ? `Importing ${bulkProgress ? `${Math.min(bulkProgress.completed + 1, bulkProgress.total)}/${bulkProgress.total}` : ''}…`
                  : detectedFormat === 'pdf'
                    ? 'Importing PDF…'
                    : detectedFormat === 'audio' || detectedFormat === 'video'
                      ? 'Uploading media…'
                    : 'Importing…'}
              </>
            ) : bulkResult ? (
              bulkResult.documentId ? 'Open document' : 'Open folder'
            ) : isBulk ? (
              bulkMode === 'folder'
                ? `Import ${bulkFiles.length} documents`
                : `Import ${bulkFiles.length} tabs`
            ) : (
              'Import artifact'
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
