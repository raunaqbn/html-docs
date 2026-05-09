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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { importDocument } from '@/lib/actions/documents'

interface ImportDialogProps {
  onImport: () => void
}

export function ImportDialog({ onImport }: ImportDialogProps) {
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [htmlContent, setHtmlContent] = useState('')
  const [pastedHtml, setPastedHtml] = useState('')
  const [isDragging, setIsDragging] = useState(false)
  const [fileName, setFileName] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [activeTab, setActiveTab] = useState<'upload' | 'paste'>('upload')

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
    const contentToImport = activeTab === 'upload' ? htmlContent : pastedHtml
    if (!contentToImport) return
    
    setIsLoading(true)
    try {
      await importDocument(contentToImport, title || undefined)
      setOpen(false)
      setTitle('')
      setHtmlContent('')
      setPastedHtml('')
      setFileName('')
      setActiveTab('upload')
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

  const hasContent = activeTab === 'upload' ? !!htmlContent : !!pastedHtml.trim()

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button className="flex items-center gap-2 px-4 py-2 rounded-lg bg-accent text-accent-foreground hover:bg-accent/90 transition-colors text-sm font-medium">
          <Upload className="size-4" />
          Import HTML
        </button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl border-0 shadow-2xl">
        <DialogHeader className="pb-2">
          <p className="eyebrow mb-1">New Document</p>
          <DialogTitle className="font-serif text-xl">Import HTML Document</DialogTitle>
          <DialogDescription className="text-muted-foreground text-sm">
            Upload a file or paste HTML directly from Claude or other sources.
          </DialogDescription>
        </DialogHeader>
        
        <div className="space-y-4 py-2">
          {/* Title input */}
          <div className="space-y-1.5">
            <label htmlFor="title" className="text-sm font-medium">
              Document Title
            </label>
            <Input
              id="title"
              placeholder="Enter a title for your document"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="bg-muted/50 border-0 focus-visible:ring-1 focus-visible:ring-accent h-9"
            />
          </div>

          {/* Tabs for upload vs paste */}
          <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as 'upload' | 'paste')}>
            <TabsList className="w-full grid grid-cols-2 h-9">
              <TabsTrigger value="upload" className="text-xs gap-1.5">
                <FileCode2 className="size-3.5" />
                Upload File
              </TabsTrigger>
              <TabsTrigger value="paste" className="text-xs gap-1.5">
                <ClipboardPaste className="size-3.5" />
                Paste HTML
              </TabsTrigger>
            </TabsList>

            <TabsContent value="upload" className="mt-3">
              {!htmlContent ? (
                <div
                  className={`relative flex min-h-[140px] cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed transition-all ${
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
                  <div className="size-11 rounded-full bg-muted flex items-center justify-center mb-3">
                    <FileCode2 className="size-5 text-muted-foreground" />
                  </div>
                  <p className="text-sm font-medium">
                    Drop your HTML file here
                  </p>
                  <p className="text-xs text-muted-foreground">
                    or click to browse
                  </p>
                </div>
              ) : (
                <div className="flex items-center justify-between rounded-xl bg-muted p-3">
                  <div className="flex items-center gap-3">
                    <div className="size-10 rounded-lg bg-accent/10 flex items-center justify-center">
                      <FileCode2 className="size-5 text-accent" />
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
            </TabsContent>

            <TabsContent value="paste" className="mt-3">
              <Textarea
                placeholder="Paste your HTML code here...

For example, copy the HTML output from Claude and paste it directly."
                value={pastedHtml}
                onChange={(e) => setPastedHtml(e.target.value)}
                className="min-h-[140px] bg-muted/50 border-0 focus-visible:ring-1 focus-visible:ring-accent font-mono text-xs resize-none"
              />
              {pastedHtml && (
                <p className="text-xs text-muted-foreground mt-2">
                  {(pastedHtml.length / 1024).toFixed(1)} KB of HTML content
                </p>
              )}
            </TabsContent>
          </Tabs>
        </div>
        
        {/* Footer */}
        <div className="flex items-center justify-end gap-3 pt-3 border-t" style={{ borderColor: 'var(--border)' }}>
          <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <button
            onClick={handleSubmit} 
            disabled={!hasContent || isLoading}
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
