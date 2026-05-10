'use client'

import { useState, useCallback, useRef, useEffect } from 'react'
import { Download, History, MessageSquare, Star, FolderOpen, Clock, FileText, Menu, ArrowLeft, Share2, LogOut, User } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { ShadowDomViewer } from '@/components/shadow-dom-viewer'
import { Room } from '@/components/collaboration/room'
import { Avatars, CollaboratorsList } from '@/components/collaboration/presence'
import { Cursors, useCursorTracking } from '@/components/collaboration/cursors'
import { CommentPanel } from '@/components/comments/comment-panel'
import { getCommentCountsByRegion, createComment, getDocumentComments } from '@/lib/actions/comments'
import { ContextMenu } from '@/components/context-menu'
import { CommentInputDialog } from '@/components/comment-input-dialog'
import { SuggestionPanel } from '@/components/suggestions/suggestion-panel'
import { VersionPanel } from '@/components/versions/version-panel'
import { DocumentToolbar } from '@/components/document-toolbar'
import { getRenderedHtml } from '@/lib/actions/documents'
import { ShareDialog } from '@/components/share-dialog'
import { useAuth } from '@/lib/auth-context'
import { useCollaborativeRegions } from '@/hooks/use-collaborative-regions'
import type { DocumentWithRegions } from '@/lib/types'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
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

type PanelType = 'none' | 'comments' | 'suggestions' | 'versions'

interface DocumentViewerProps {
  document: DocumentWithRegions
  isShared?: boolean
}

function DocumentViewerContent({ document: initialDocument, isShared = false }: DocumentViewerProps) {
  const router = useRouter()
  const { user, signOut } = useAuth()
  const [document, setDocument] = useState(initialDocument)
  const [showShareDialog, setShowShareDialog] = useState(false)
  const [showSignInPrompt, setShowSignInPrompt] = useState(false)
  const [showUnsavedWarning, setShowUnsavedWarning] = useState(false)
  const [pendingNavigation, setPendingNavigation] = useState<string | null>(null)
  const [hasEdited, setHasEdited] = useState(false)
  const [activeRegion, setActiveRegion] = useState<string | null>(null)
  const [showRegionOutlines, setShowRegionOutlines] = useState(true)
  const [activePanel, setActivePanel] = useState<PanelType>('none')
  const [regionsWithComments, setRegionsWithComments] = useState<Set<string>>(new Set())
  const [commentHighlights, setCommentHighlights] = useState<{
    regionKey: string
    selectedText: string
    commentId: string
  }[]>([])
  const [activeCommentId, setActiveCommentId] = useState<string | null>(null)
  const [contextMenu, setContextMenu] = useState<{
    x: number
    y: number
    regionKey: string
    selectedText: string
  } | null>(null)
  const [commentDialog, setCommentDialog] = useState<{
    x: number
    y: number
    regionKey: string
    selectedText: string
  } | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  const fetchCommentData = useCallback(async () => {
    const [counts, allComments] = await Promise.all([
      getCommentCountsByRegion(document.id),
      getDocumentComments(document.id)
    ])
    setRegionsWithComments(new Set(Object.keys(counts).filter(key => counts[key] > 0)))
    
    // Extract highlights from comments that have selected text
    const highlights = allComments
      .filter(c => c.selected_text && !c.parent_id)
      .map(c => ({
        regionKey: c.region_key,
        selectedText: c.selected_text!,
        commentId: c.id
      }))
    setCommentHighlights(highlights)
  }, [document.id])

  useEffect(() => {
    fetchCommentData()
  }, [fetchCommentData])

  // Warn anonymous users before leaving with unsaved changes
  useEffect(() => {
    if (!user && hasEdited) {
      const handleBeforeUnload = (e: BeforeUnloadEvent) => {
        e.preventDefault()
        e.returnValue = ''
        return ''
      }
      window.addEventListener('beforeunload', handleBeforeUnload)
      return () => window.removeEventListener('beforeunload', handleBeforeUnload)
    }
  }, [user, hasEdited])

  // Handle navigation for anonymous users
  const handleNavigation = useCallback((href: string) => {
    if (!user && hasEdited) {
      setPendingNavigation(href)
      setShowUnsavedWarning(true)
    } else {
      router.push(href)
    }
  }, [user, hasEdited, router])

  const confirmNavigation = useCallback(() => {
    if (pendingNavigation) {
      router.push(pendingNavigation)
    }
    setShowUnsavedWarning(false)
    setPendingNavigation(null)
  }, [pendingNavigation, router])

  useCursorTracking(containerRef)

  const regionsMap = document.regions.reduce((acc, region) => {
    acc[region.region_key] = region.content
    return acc
  }, {} as Record<string, string>)

  // Handle remote changes from other collaborators
  const handleRemoteChange = useCallback((regionKey: string, content: string) => {
    setDocument((prev) => ({
      ...prev,
      regions: prev.regions.map((r) =>
        r.region_key === regionKey ? { ...r, content } : r
      ),
    }))
  }, [])

  // Use collaborative sync for real-time editing
  const { broadcastChange } = useCollaborativeRegions({
    regions: regionsMap,
    onRemoteChange: handleRemoteChange,
  })

  const handleRegionFocus = useCallback((regionKey: string | null) => {
    setActiveRegion(regionKey)
  }, [])

  const handleContextMenu = useCallback((e: {
    x: number
    y: number
    regionKey: string
    selectedText: string
  }) => {
    setContextMenu(e)
  }, [])

  const handleCommentSubmit = useCallback(async (content: string) => {
    if (!commentDialog) return
    
    await createComment(
      document.id,
      commentDialog.regionKey,
      content,
      undefined,
      commentDialog.selectedText
    )
    
    setCommentDialog(null)
    setActivePanel('comments')
    
    // Refresh comment data to update highlights
    await fetchCommentData()
  }, [commentDialog, document.id, fetchCommentData])

  const handleRegionChange = useCallback((regionKey: string, newContent: string) => {
    // Disable editing for shared documents
    if (isShared) return
    
    setHasEdited(true)
    setDocument((prev) => ({
      ...prev,
      regions: prev.regions.map((r) =>
        r.region_key === regionKey ? { ...r, content: newContent } : r
      ),
    }))
    
    // Broadcast the change to other collaborators
    broadcastChange(regionKey, newContent)
  }, [isShared, broadcastChange])

  const handleDownload = async () => {
    const html = await getRenderedHtml(document.id)
    if (!html) return

    const blob = new Blob([html], { type: 'text/html' })
    const url = URL.createObjectURL(blob)
    const a = window.document.createElement('a')
    a.href = url
    a.download = `${document.title}.html`
    window.document.body.appendChild(a)
    a.click()
    window.document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  const togglePanel = (panel: PanelType) => {
    setActivePanel((current) => {
      // Clear active comment when closing the comments panel
      if (current === 'comments' && panel === 'comments') {
        setActiveCommentId(null)
      }
      return current === panel ? 'none' : panel
    })
  }

  const handleVersionRestore = () => {
    router.refresh()
  }

  return (
    <div ref={containerRef} className="flex h-screen flex-col bg-background overflow-hidden">
      <Cursors />

      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          hasSelection={contextMenu.selectedText.length > 0}
          onClose={() => setContextMenu(null)}
          onComment={() => {
            setCommentDialog({
              x: contextMenu.x,
              y: contextMenu.y,
              regionKey: contextMenu.regionKey,
              selectedText: contextMenu.selectedText,
            })
            setContextMenu(null)
          }}
          onSuggestEdit={() => {
            setActivePanel('suggestions')
            setContextMenu(null)
          }}
        />
      )}

      {commentDialog && (
        <CommentInputDialog
          selectedText={commentDialog.selectedText}
          position={{ x: commentDialog.x, y: commentDialog.y }}
          onSubmit={handleCommentSubmit}
          onCancel={() => setCommentDialog(null)}
        />
      )}

      <ShareDialog
        open={showShareDialog}
        onOpenChange={setShowShareDialog}
        documentId={document.id}
        documentTitle={document.title}
      />

      {/* Unsaved changes warning for anonymous users */}
      <AlertDialog open={showUnsavedWarning} onOpenChange={setShowUnsavedWarning}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Document not saved</AlertDialogTitle>
            <AlertDialogDescription>
              You&apos;re not signed in, so this document won&apos;t be saved. Create an account to save your work and access it later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction 
              onClick={confirmNavigation}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Leave anyway
            </AlertDialogAction>
            <AlertDialogAction 
              onClick={() => {
                setShowUnsavedWarning(false)
                router.push('/auth/sign-up?redirect=' + encodeURIComponent('/documents/' + document.id))
              }}
            >
              Sign up to save
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Sign-in prompt for sharing */}
      <AlertDialog open={showSignInPrompt} onOpenChange={setShowSignInPrompt}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Sign in to share</AlertDialogTitle>
            <AlertDialogDescription>
              Create an account or sign in to share this document with others. Your document will be saved to your account.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction 
              onClick={() => {
                setShowSignInPrompt(false)
                router.push('/auth/login?redirect=' + encodeURIComponent('/documents/' + document.id))
              }}
            >
              Sign in
            </AlertDialogAction>
            <AlertDialogAction 
              onClick={() => {
                setShowSignInPrompt(false)
                router.push('/auth/sign-up?redirect=' + encodeURIComponent('/documents/' + document.id))
              }}
            >
              Create account
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Mobile-friendly Header */}
      <header className="bg-white shrink-0" style={{ borderBottom: '1px solid #e0e0e0' }}>
        {/* Top bar with title and actions */}
        <div className="flex items-center justify-between px-2 sm:px-4 py-2 gap-2">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            {/* Back/Document icon */}
            <button 
              onClick={() => handleNavigation('/')} 
              className="flex items-center justify-center shrink-0"
            >
              <div className="size-9 sm:size-10 rounded flex items-center justify-center bg-blue-50 hover:bg-blue-100 transition-colors">
                <FileText className="size-5 sm:size-6 text-blue-600" />
              </div>
            </button>
            
            {/* Title and menu bar */}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1 sm:gap-2">
                <h1 className="text-base sm:text-lg font-normal text-gray-800 truncate">{document.title}</h1>
                <button className="p-1 hover:bg-gray-100 rounded transition-colors shrink-0 hidden sm:block" title="Star">
                  <Star className="size-4 text-gray-500" />
                </button>
                <button className="p-1 hover:bg-gray-100 rounded transition-colors shrink-0 hidden sm:block" title="Move">
                  <FolderOpen className="size-4 text-gray-500" />
                </button>
              </div>
              {/* Menu bar - hidden on mobile */}
              <div className="hidden md:flex items-center gap-1 text-sm text-gray-600 -ml-1 mt-0.5">
                <MenuBarItem>File</MenuBarItem>
                <MenuBarItem>Edit</MenuBarItem>
                <MenuBarItem>View</MenuBarItem>
                <MenuBarItem>Insert</MenuBarItem>
                <MenuBarItem>Format</MenuBarItem>
                <MenuBarItem>Tools</MenuBarItem>
                <MenuBarItem>Help</MenuBarItem>
              </div>
            </div>
          </div>

          {/* Right side actions */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            {/* History - hidden on small mobile */}
            <button
              onClick={() => togglePanel('versions')}
              className={`p-2 rounded-full transition-colors hidden sm:block ${
                activePanel === 'versions' ? 'bg-blue-100' : 'hover:bg-gray-100'
              }`}
              title="Version history"
            >
              <Clock className="size-5 text-gray-600" />
            </button>

            {/* Comments */}
            <button
              onClick={() => togglePanel('comments')}
              className={`p-2 rounded-full transition-colors ${
                activePanel === 'comments' ? 'bg-blue-100' : 'hover:bg-gray-100'
              }`}
              title="Open comment history"
            >
              <MessageSquare className="size-5 text-gray-600" />
            </button>

            {/* Collaborators - hidden on mobile */}
            <div className="hidden sm:block">
              <Popover>
                <PopoverTrigger asChild>
                  <button className="flex items-center -space-x-2 px-2">
                    <Avatars />
                  </button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-64">
                  <CollaboratorsList />
                </PopoverContent>
              </Popover>
            </div>

            {/* Share button - visible for everyone, prompts sign-in if not authenticated */}
            <button
              onClick={() => {
                if (user) {
                  setShowShareDialog(true)
                } else {
                  setShowSignInPrompt(true)
                }
              }}
              className="flex items-center gap-1 sm:gap-2 px-3 sm:px-5 py-2 rounded-full bg-[#c2e7ff] hover:bg-[#a8d4f0] transition-colors text-sm font-medium text-gray-800"
            >
              <Share2 className="size-4" />
              <span className="hidden sm:inline">Share</span>
            </button>

            {/* Export button */}
            <button
              onClick={handleDownload}
              className="flex items-center gap-1 sm:gap-2 px-3 sm:px-4 py-2 rounded-full border border-gray-300 hover:bg-gray-50 transition-colors text-sm font-medium text-gray-700"
            >
              <Download className="size-4" />
              <span className="hidden sm:inline">Export</span>
            </button>

            {/* User menu */}
            {user ? (
              <Popover>
                <PopoverTrigger asChild>
                  <button className="hidden sm:flex size-8 rounded-full bg-purple-600 items-center justify-center text-white text-sm font-medium hover:ring-2 hover:ring-purple-300 transition-all">
                    {user.email?.[0].toUpperCase() || 'U'}
                  </button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-56 p-2">
                  <div className="px-2 py-1.5 mb-1">
                    <p className="text-sm font-medium truncate">{user.email}</p>
                  </div>
                  <hr className="my-1" />
                  <button
                    onClick={() => signOut()}
                    className="w-full flex items-center gap-2 px-2 py-1.5 text-sm text-red-600 hover:bg-red-50 rounded transition-colors"
                  >
                    <LogOut className="size-4" />
                    Sign out
                  </button>
                </PopoverContent>
              </Popover>
            ) : (
              <a 
                href="/auth/login"
                className="hidden sm:flex items-center gap-1 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-100 rounded-full transition-colors"
              >
                Sign in
              </a>
            )}
          </div>
        </div>

        {/* Toolbar - scrollable on mobile */}
        <DocumentToolbar onPrint={handleDownload} />
      </header>

      {/* Main content */}
      <div className="flex flex-1 overflow-hidden min-h-0">
        {/* Document preview */}
        <div className="flex-1 overflow-auto min-w-0 bg-[#f8f9fa]">
          <div className="w-full min-w-0 p-2 sm:p-6">
            <ShadowDomViewer
              documentId={document.id}
              html={document.html_content}
              regions={regionsMap}
              onRegionChange={isShared ? undefined : handleRegionChange}
              onRegionFocus={handleRegionFocus}
              activeRegion={showRegionOutlines ? activeRegion : null}
              readOnly={isShared}
              regionsWithComments={regionsWithComments}
              commentHighlights={commentHighlights}
              onContextMenu={handleContextMenu}
              onCommentHighlightClick={(commentId) => {
                setActiveCommentId(commentId)
                setActivePanel('comments')
              }}
            />
          </div>
        </div>

        {/* Side panels - full screen on mobile */}
        {activePanel === 'comments' && (
          <aside className="w-full sm:w-96 absolute sm:relative inset-0 sm:inset-auto z-10 border-l bg-card overflow-hidden" style={{ borderColor: 'var(--border)' }}>
            <CommentPanel
              documentId={document.id}
              activeRegion={activeRegion}
              activeCommentId={activeCommentId}
              onClose={() => {
                setActivePanel('none')
                setActiveCommentId(null)
              }}
            />
          </aside>
        )}

        {activePanel === 'suggestions' && (
          <aside className="w-full sm:w-96 absolute sm:relative inset-0 sm:inset-auto z-10 border-l bg-card overflow-hidden" style={{ borderColor: 'var(--border)' }}>
            <SuggestionPanel
              documentId={document.id}
              activeRegion={activeRegion}
              onClose={() => setActivePanel('none')}
            />
          </aside>
        )}

        {activePanel === 'versions' && (
          <aside className="w-full sm:w-96 absolute sm:relative inset-0 sm:inset-auto z-10 border-l bg-card overflow-hidden" style={{ borderColor: 'var(--border)' }}>
            <VersionPanel
              documentId={document.id}
              onClose={() => setActivePanel('none')}
              onRestore={handleVersionRestore}
            />
          </aside>
        )}
      </div>
    </div>
  )
}

function MenuBarItem({ children }: { children: React.ReactNode }) {
  return (
    <button className="px-2 py-1 rounded hover:bg-gray-100 transition-colors text-sm">
      {children}
    </button>
  )
}

export function DocumentViewer({ document, isShared = false }: DocumentViewerProps) {
  // Create initial regions map for collaborative storage
  const initialRegions = document.regions.reduce((acc, region) => {
    acc[region.region_key] = region.content
    return acc
  }, {} as Record<string, string>)

  return (
    <Room roomId={`document-${document.id}`} initialRegions={initialRegions}>
      <DocumentViewerContent document={document} isShared={isShared} />
    </Room>
  )
}
