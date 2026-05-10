'use client'

import { useEffect, useState, useCallback } from 'react'
import { FileX2, FileText, Trash2, ChevronRight, Upload, Sparkles, MessageSquare, Users, Clock, Eye, Copy, Check, ArrowRight, LogOut } from 'lucide-react'
import { formatDistanceToNow } from 'date-fns'
import Link from 'next/link'
import { ImportDialog } from '@/components/import-dialog'
import { getDocuments, deleteDocument } from '@/lib/actions/documents'
import { useAuth } from '@/lib/auth-context'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import type { Document } from '@/lib/types'

// Example prompt for users to copy
const EXAMPLE_PROMPT = `Generate a complete HTML document for [your topic]. Use inline CSS only, no external dependencies. Make it self-contained and ready to render.`

// Sample document ID - you can create a sample document and use its ID here
const SAMPLE_DOCUMENT_ID = 'sample'

export default function HomePage() {
  const { user, signOut, loading: authLoading } = useAuth()
  const [documents, setDocuments] = useState<Document[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; title: string } | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [copiedPrompt, setCopiedPrompt] = useState(false)
  const [showImportDialog, setShowImportDialog] = useState(false)
  const [prefillHtml, setPrefillHtml] = useState('')
  const [showPasteToast, setShowPasteToast] = useState(false)

  const loadDocuments = useCallback(async () => {
    if (!user) {
      setDocuments([])
      setIsLoading(false)
      return
    }
    setIsLoading(true)
    try {
      const docs = await getDocuments()
      setDocuments(docs)
    } catch (error) {
      console.error('Failed to load documents:', error)
    } finally {
      setIsLoading(false)
    }
  }, [user])

  useEffect(() => {
    if (!authLoading) {
      loadDocuments()
    }
  }, [loadDocuments, authLoading])

  // Paste-to-import detection
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const text = e.clipboardData?.getData('text') || ''
      // Check if it looks like HTML
      if (
        text.includes('<!DOCTYPE') ||
        text.includes('<html') ||
        (text.includes('<') && text.includes('>') && (
          text.includes('<div') ||
          text.includes('<p>') ||
          text.includes('<h1') ||
          text.includes('<head') ||
          text.includes('<body')
        ))
      ) {
        e.preventDefault()
        setPrefillHtml(text)
        setShowImportDialog(true)
        setShowPasteToast(true)
        setTimeout(() => setShowPasteToast(false), 3000)
      }
    }

    document.addEventListener('paste', handlePaste)
    return () => document.removeEventListener('paste', handlePaste)
  }, [])

  const handleDeleteClick = (e: React.MouseEvent, doc: Document) => {
    e.preventDefault()
    e.stopPropagation()
    setDeleteTarget({ id: doc.id, title: doc.title })
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    setIsDeleting(true)
    try {
      await deleteDocument(deleteTarget.id)
      loadDocuments()
    } finally {
      setIsDeleting(false)
      setDeleteTarget(null)
    }
  }

  const handleCopyPrompt = async () => {
    await navigator.clipboard.writeText(EXAMPLE_PROMPT)
    setCopiedPrompt(true)
    setTimeout(() => setCopiedPrompt(false), 2000)
  }

  const handleImportComplete = () => {
    setPrefillHtml('')
    loadDocuments()
  }

  return (
    <main className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto max-w-6xl px-8 py-4 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2">
            <FileText className="size-6 text-accent" />
            <span className="font-serif font-semibold text-lg">HTML Editor</span>
          </Link>
          
          {/* Auth buttons */}
          {user ? (
            <Popover>
              <PopoverTrigger asChild>
                <button className="flex items-center gap-2 px-3 py-1.5 rounded-lg hover:bg-muted transition-colors">
                  <div className="size-8 rounded-full bg-accent flex items-center justify-center text-white text-sm font-medium">
                    {user.email?.[0].toUpperCase() || 'U'}
                  </div>
                  <span className="text-sm font-medium hidden sm:inline max-w-[150px] truncate">{user.email}</span>
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-56 p-2">
                <div className="px-2 py-1.5 mb-1">
                  <p className="text-sm font-medium truncate">{user.email}</p>
                </div>
                <hr className="my-1" style={{ borderColor: 'var(--border)' }} />
                <button
                  onClick={() => signOut()}
                  className="w-full flex items-center gap-2 px-2 py-1.5 text-sm text-destructive hover:bg-destructive/10 rounded transition-colors"
                >
                  <LogOut className="size-4" />
                  Sign out
                </button>
              </PopoverContent>
            </Popover>
          ) : (
            <div className="flex items-center gap-3">
              <Link
                href="/auth/login"
                className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
              >
                Sign in
              </Link>
              <Link
                href="/auth/sign-up"
                className="px-4 py-2 rounded-lg bg-accent text-accent-foreground text-sm font-medium hover:bg-accent/90 transition-colors"
              >
                Create account
              </Link>
            </div>
          )}
        </div>
      </header>

      {/* Paste Toast */}
      {showPasteToast && (
        <div className="fixed top-4 right-4 z-50 bg-card border border-border shadow-lg rounded-lg px-4 py-3 flex items-center gap-3 animate-in slide-in-from-top-2">
          <div className="size-8 rounded-full bg-accent/10 flex items-center justify-center">
            <Sparkles className="size-4 text-accent" />
          </div>
          <p className="text-sm">Looks like HTML — ready to import?</p>
        </div>
      )}

      {/* Hero Section */}
      <section className="border-b" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto max-w-6xl px-8 py-16 md:py-24">
          <div className="grid md:grid-cols-2 gap-12 items-center">
            {/* Left: Copy */}
            <div>
              <p className="eyebrow mb-4">AI-GENERATED DOCS, MADE COLLABORATIVE</p>
              <h1 className="font-serif text-4xl md:text-5xl font-semibold tracking-tight leading-[1.1] mb-6">
                Edit HTML from Claude like a Google Doc.
              </h1>
              <p className="text-lg text-muted-foreground mb-8 max-w-lg">
                Paste any HTML from Claude, ChatGPT, or Gemini. Edit, comment, and collaborate with your team in real time — no code, no setup.
              </p>
              <div className="flex flex-wrap gap-3">
                <ImportDialog 
                  onImport={handleImportComplete} 
                  open={showImportDialog}
                  onOpenChange={setShowImportDialog}
                  prefillHtml={prefillHtml}
                />
                {documents.length > 0 && (
                  <Link
                    href={`/documents/${documents[0].id}`}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-lg border border-border hover:bg-muted transition-colors text-sm font-medium"
                  >
                    See an example
                    <ArrowRight className="size-4" />
                  </Link>
                )}
              </div>
            </div>

            {/* Right: Illustration */}
            <div className="relative hidden md:block">
              <div className="relative bg-card rounded-xl border shadow-lg overflow-hidden" style={{ borderColor: 'var(--border)' }}>
                {/* Mock Claude Chat */}
                <div className="p-4 border-b bg-muted/30" style={{ borderColor: 'var(--border)' }}>
                  <div className="flex items-center gap-2 mb-3">
                    <div className="size-6 rounded-full bg-[#d97757]" />
                    <span className="text-xs font-medium text-muted-foreground">Claude</span>
                  </div>
                  <div className="bg-muted rounded-lg p-3">
                    <code className="text-xs text-muted-foreground font-mono">
                      {"<html><head>..."}<span className="animate-pulse">|</span>
                    </code>
                  </div>
                </div>
                
                {/* Arrow */}
                <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-10">
                  <div className="size-10 rounded-full bg-accent text-accent-foreground flex items-center justify-center shadow-lg">
                    <ArrowRight className="size-5" />
                  </div>
                </div>
                
                {/* Mock Editor */}
                <div className="p-4 bg-white">
                  <div className="flex items-center gap-2 mb-3">
                    <FileText className="size-4 text-accent" />
                    <span className="text-xs font-medium">My Document</span>
                  </div>
                  <div className="space-y-2">
                    <div className="h-4 bg-foreground/80 rounded w-3/4" />
                    <div className="h-3 bg-muted-foreground/30 rounded w-full" />
                    <div className="h-3 bg-muted-foreground/30 rounded w-5/6" />
                  </div>
                  {/* Collaboration cursors */}
                  <div className="mt-4 flex items-center gap-2">
                    <div className="flex -space-x-2">
                      <div className="size-6 rounded-full bg-blue-500 border-2 border-white flex items-center justify-center text-[10px] text-white font-medium">A</div>
                      <div className="size-6 rounded-full bg-green-500 border-2 border-white flex items-center justify-center text-[10px] text-white font-medium">B</div>
                    </div>
                    <span className="text-[10px] text-muted-foreground">2 collaborators</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="border-b" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto max-w-6xl px-8 py-16">
          <div className="grid md:grid-cols-3 gap-8 md:gap-12">
            {/* Step 1 */}
            <div>
              <div className="flex items-center gap-3 mb-4">
                <div className="size-8 rounded-full bg-accent/10 flex items-center justify-center text-sm font-semibold text-accent">
                  1
                </div>
                <h3 className="font-serif text-lg font-semibold">Generate HTML with any AI</h3>
              </div>
              <p className="text-muted-foreground text-sm leading-relaxed mb-4">
                Ask Claude, ChatGPT, or Gemini to make a webpage, report, resume, landing page, or anything else.
              </p>
              <button
                onClick={handleCopyPrompt}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-muted hover:bg-muted/80 transition-colors text-xs font-medium"
              >
                {copiedPrompt ? (
                  <>
                    <Check className="size-3 text-green-600" />
                    Copied!
                  </>
                ) : (
                  <>
                    <Copy className="size-3" />
                    Copy example prompt
                  </>
                )}
              </button>
            </div>

            {/* Step 2 */}
            <div>
              <div className="flex items-center gap-3 mb-4">
                <div className="size-8 rounded-full bg-accent/10 flex items-center justify-center text-sm font-semibold text-accent">
                  2
                </div>
                <h3 className="font-serif text-lg font-semibold">Import to this editor</h3>
              </div>
              <p className="text-muted-foreground text-sm leading-relaxed">
                Click Import HTML and paste your code, or upload an .html file. Your document is ready in seconds.
              </p>
            </div>

            {/* Step 3 */}
            <div>
              <div className="flex items-center gap-3 mb-4">
                <div className="size-8 rounded-full bg-accent/10 flex items-center justify-center text-sm font-semibold text-accent">
                  3
                </div>
                <h3 className="font-serif text-lg font-semibold">Edit and collaborate</h3>
              </div>
              <p className="text-muted-foreground text-sm leading-relaxed">
                Make changes, leave comments, share a link. Everyone sees updates live — just like Google Docs.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Reassurance Row */}
      <section className="border-b" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto max-w-6xl px-8 py-6">
          <div className="flex flex-wrap items-center justify-center gap-6 md:gap-12 text-sm text-muted-foreground">
            <div className="flex items-center gap-2">
              <Users className="size-4 text-accent" />
              <span>Real-time multiplayer cursors</span>
            </div>
            <div className="flex items-center gap-2">
              <MessageSquare className="size-4 text-accent" />
              <span>Comments and version history</span>
            </div>
            <div className="flex items-center gap-2">
              <Eye className="size-4 text-accent" />
              <span>No account required to view</span>
            </div>
          </div>
        </div>
      </section>

      {/* Document Library */}
      <section className="mx-auto max-w-6xl px-8 py-12">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="font-serif text-xl font-semibold tracking-tight">Your Documents</h2>
          </div>
          {documents.length > 0 && (
            <ImportDialog onImport={loadDocuments} />
          )}
        </div>

        {isLoading ? (
          <div className="space-y-2">
            {[1, 2, 3].map((i) => (
              <div 
                key={i} 
                className="h-16 animate-pulse rounded-lg bg-muted" 
              />
            ))}
          </div>
        ) : documents.length === 0 ? (
          <div className="card-editorial flex flex-col items-center justify-center py-16">
            <div className="size-14 rounded-full bg-muted flex items-center justify-center mb-4">
              <FileX2 className="size-7 text-muted-foreground" />
            </div>
            <p className="text-muted-foreground text-center max-w-sm">
              Your imported documents will appear here. Try importing an HTML file to see how it works.
            </p>
          </div>
        ) : (
          <div className="rounded-xl border overflow-hidden" style={{ borderColor: 'var(--border)' }}>
            {documents.map((doc, index) => (
              <Link 
                key={doc.id}
                href={`/documents/${doc.id}`}
                className={`group flex items-center gap-4 px-5 py-4 bg-card hover:bg-muted/50 transition-colors ${
                  index !== documents.length - 1 ? 'border-b' : ''
                }`}
                style={{ borderColor: 'var(--border)' }}
              >
                {/* Icon */}
                <div className="size-10 shrink-0 rounded-lg bg-accent/10 flex items-center justify-center">
                  <FileText className="size-5 text-accent" />
                </div>
                
                {/* Content */}
                <div className="flex-1 min-w-0">
                  <h3 className="font-medium text-foreground group-hover:text-accent transition-colors truncate">
                    {doc.title}
                  </h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Updated {formatDistanceToNow(new Date(doc.updated_at), { addSuffix: true })}
                  </p>
                </div>
                
                {/* Actions */}
                <div className="flex items-center gap-2">
                  <button
                    onClick={(e) => handleDeleteClick(e, doc)}
                    className="size-8 rounded-lg flex items-center justify-center opacity-0 group-hover:opacity-100 hover:bg-destructive/10 transition-all"
                    title="Delete document"
                  >
                    <Trash2 className="size-4 text-destructive" />
                  </button>
                  <ChevronRight className="size-4 text-muted-foreground group-hover:text-accent transition-colors" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete document?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete <span className="font-medium text-foreground">{deleteTarget?.title}</span> and all its comments, suggestions, and version history. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDelete}
              disabled={isDeleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isDeleting ? 'Deleting...' : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  )
}
