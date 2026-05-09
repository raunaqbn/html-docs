'use client'

import { useState, useCallback } from 'react'
import { Upload, FileCode2, Loader2, X } from 'lucide-react'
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
import { importDocument } from '@/lib/actions/documents'

interface ImportDialogProps {
  onImport: () => void
}

export function ImportDialog({ onImport }: ImportDialogProps) {
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [htmlContent, setHtmlContent] = useState('')
  const [isDragging, setIsDragging] = useState(false)
  const [fileName, setFileName] = useState('')
  const [isLoading, setIsLoading] = useState(false)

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

  const handleSubmit = async () => {
    if (!htmlContent) return
    
    setIsLoading(true)
    try {
      await importDocument(htmlContent, title || undefined)
      setOpen(false)
      setTitle('')
      setHtmlContent('')
      setFileName('')
      onImport()
    } catch (error) {
      console.error('Failed to import document:', error)
    } finally {
      setIsLoading(false)
    }
  }

  const handleReset = () => {
    setHtmlContent('')
    setFileName('')
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-accent text-accent-foreground hover:bg-accent/90 transition-colors text-sm font-medium">
          <Upload className="size-4" />
          Import HTML
        </button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl border-0 shadow-2xl">
        <DialogHeader className="pb-4">
          <p className="eyebrow mb-1">New Document</p>
          <DialogTitle className="font-serif text-2xl">Import HTML Document</DialogTitle>
          <DialogDescription className="text-muted-foreground">
            Upload an HTML file to create a new editable document with collaborative features.
          </DialogDescription>
        </DialogHeader>
        
        <div className="space-y-5 py-2">
          {/* Title input */}
          <div className="space-y-2">
            <label htmlFor="title" className="text-sm font-medium">
              Document Title
            </label>
            <Input
              id="title"
              placeholder="Enter a title for your document"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="bg-muted/50 border-0 focus-visible:ring-1 focus-visible:ring-accent"
            />
          </div>
          
          {/* File upload */}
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
        </div>
        
        {/* Footer */}
        <div className="flex items-center justify-end gap-3 pt-4 border-t" style={{ borderColor: 'var(--border)' }}>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <button
            onClick={handleSubmit} 
            disabled={!htmlContent || isLoading}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-foreground text-background hover:bg-foreground/90 transition-colors text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isLoading ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Importing...
              </>
            ) : (
              'Import Document'
            )}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
