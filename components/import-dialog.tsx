'use client'

import { useState, useCallback } from 'react'
import { Upload, FileCode2, Loader2, X, ClipboardPaste } from 'lucide-react'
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
import { importDocument } from '@/lib/actions/documents'

interface ImportDialogProps {
  onImport: () => void
}

type ImportMode = 'upload' | 'paste'

export function ImportDialog({ onImport }: ImportDialogProps) {
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<ImportMode>('upload')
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
      setMode('upload')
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
    <Dialog open={open} onOpenChange={(isOpen) => {
      setOpen(isOpen)
      if (!isOpen) {
        setTitle('')
        setHtmlContent('')
        setFileName('')
        setMode('upload')
      }
    }}>
      <DialogTrigger asChild>
        <button className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-accent text-accent-foreground hover:bg-accent/90 transition-colors text-sm font-medium">
          <Upload className="size-4" />
          Import HTML
        </button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl border-0 shadow-2xl max-h-[90vh] overflow-hidden flex flex-col">
        <DialogHeader className="pb-4">
          <p className="eyebrow mb-1">New Document</p>
          <DialogTitle className="font-serif text-2xl">Import HTML Document</DialogTitle>
          <DialogDescription className="text-muted-foreground">
            Upload an HTML file or paste HTML code directly from Claude or other sources.
          </DialogDescription>
        </DialogHeader>
        
        <div className="space-y-5 py-2 flex-1 overflow-y-auto">
          {/* Mode Toggle */}
          <div className="flex gap-2 p-1 bg-muted rounded-lg">
            <button
              onClick={() => { setMode('upload'); handleReset() }}
              className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-md text-sm font-medium transition-all ${
                mode === 'upload' 
                  ? 'bg-background shadow-sm text-foreground' 
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Upload className="size-4" />
              Upload File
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
              Paste HTML
            </button>
          </div>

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
