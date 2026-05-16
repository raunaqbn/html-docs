'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { formatDistanceToNow } from 'date-fns'
import {
  Download,
  FileText,
  Loader2,
  Paperclip,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import {
  addAppendixFile,
  deleteAppendixFile,
  getAppendixFiles,
} from '@/lib/actions/appendix'
import type { AppendixFile } from '@/lib/types'

interface AppendixPanelProps {
  documentId: string
  canEdit: boolean
  onClose: () => void
}

const MAX_APPENDIX_FILE_BYTES = 1_000_000
const TEXT_FILE_EXTENSIONS = [
  '.txt', '.md', '.markdown', '.html', '.htm', '.csv', '.tsv', '.json',
  '.yml', '.yaml', '.xml', '.log', '.rtf',
]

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

export function AppendixPanel({ documentId, canEdit, onClose }: AppendixPanelProps) {
  const [files, setFiles] = useState<AppendixFile[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isUploading, setIsUploading] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const fetchFiles = useCallback(async () => {
    setIsLoading(true)
    const data = await getAppendixFiles(documentId)
    setFiles(data)
    setIsLoading(false)
  }, [documentId])

  useEffect(() => {
    fetchFiles()
  }, [fetchFiles])

  const handleFilesSelected = async (selected: FileList | null) => {
    if (!selected || selected.length === 0) return
    setIsUploading(true)
    try {
      const added: AppendixFile[] = []
      const rejected: string[] = []
      for (const file of Array.from(selected)) {
        if (file.size > MAX_APPENDIX_FILE_BYTES) {
          rejected.push(`${file.name} (over ${formatBytes(MAX_APPENDIX_FILE_BYTES)})`)
          continue
        }
        if (!isLikelyTextFile(file)) {
          rejected.push(`${file.name} (text-based files only)`)
          continue
        }
        let content: string
        try {
          content = await file.text()
        } catch {
          rejected.push(`${file.name} (could not read)`)
          continue
        }
        const result = await addAppendixFile(documentId, {
          name: file.name,
          mimeType: file.type || undefined,
          content,
        })
        if (result.ok) {
          added.push(result.file)
        } else {
          rejected.push(`${file.name} (${result.error})`)
        }
      }
      if (added.length > 0) {
        setFiles((prev) => [...prev, ...added])
        toast.success(added.length === 1 ? 'File added' : `${added.length} files added`)
      }
      if (rejected.length > 0) {
        toast.error(`Skipped: ${rejected.join(', ')}`)
      }
    } finally {
      setIsUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const handleDelete = async (fileId: string) => {
    const result = await deleteAppendixFile(documentId, fileId)
    if (!result.ok) {
      toast.error(result.error ?? "Couldn't delete file")
      return
    }
    setFiles((prev) => prev.filter((f) => f.id !== fileId))
    toast.success('File removed')
  }

  const handleDownload = (file: AppendixFile) => {
    const blob = new Blob([file.content], {
      type: file.mime_type || 'text/plain;charset=utf-8',
    })
    const url = URL.createObjectURL(blob)
    const link = window.document.createElement('a')
    link.href = url
    link.download = file.name
    window.document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b px-4 py-3">
        <div className="flex items-center gap-2">
          <Paperclip className="size-5" />
          <h2 className="font-semibold">Appendix</h2>
        </div>
        <Button variant="ghost" size="icon-sm" onClick={onClose}>
          <X className="size-4" />
        </Button>
      </div>

      {canEdit && (
        <div className="border-b p-4 space-y-2">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".txt,.md,.markdown,.html,.htm,.csv,.tsv,.json,.yml,.yaml,.xml,.log,.rtf,text/*,application/json,application/xml"
            onChange={(e) => handleFilesSelected(e.target.files)}
            disabled={isUploading}
            className="hidden"
          />
          <Button
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
            className="w-full"
          >
            {isUploading ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Uploading...
              </>
            ) : (
              <>
                <Upload className="size-4" />
                Add files
              </>
            )}
          </Button>
          <p className="text-xs text-muted-foreground leading-snug">
            Text-based files only (txt, md, html, csv, json, etc.). Max 1MB each.
          </p>
        </div>
      )}

      <ScrollArea className="flex-1">
        <div className="space-y-2 p-4">
          {isLoading ? (
            <p className="text-center text-sm text-muted-foreground py-8">
              Loading appendix…
            </p>
          ) : files.length === 0 ? (
            <p className="text-center text-sm text-muted-foreground py-8">
              {canEdit
                ? 'No appendix files yet. Add reference material to keep alongside this document.'
                : 'No appendix files for this document.'}
            </p>
          ) : (
            files.map((file) => (
              <div
                key={file.id}
                className="group rounded-lg border bg-card p-3 space-y-2"
              >
                <div className="flex items-start gap-2">
                  <FileText className="size-4 mt-0.5 shrink-0 text-muted-foreground" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate" title={file.name}>
                      {file.name}
                    </p>
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <span>{formatBytes(file.size_bytes)}</span>
                      <span aria-hidden>·</span>
                      <span>
                        {formatDistanceToNow(new Date(file.created_at), {
                          addSuffix: true,
                        })}
                      </span>
                    </div>
                    {file.source === 'generation' && (
                      <div className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-medium text-accent">
                        <Sparkles className="size-3" />
                        Used to generate
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => handleDownload(file)}
                      title="Download"
                    >
                      <Download className="size-4" />
                    </Button>
                    {canEdit && (
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            className="text-destructive"
                            title="Remove"
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Remove appendix file?</AlertDialogTitle>
                            <AlertDialogDescription>
                              Remove <span className="font-medium">{file.name}</span> from this document&apos;s appendix? This cannot be undone.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction
                              onClick={() => handleDelete(file.id)}
                              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                            >
                              Remove
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </ScrollArea>
    </div>
  )
}
