'use client'

import { useState, useCallback, useRef, useEffect, useMemo } from 'react'
import { toast } from 'sonner'
import { Download, History, MessageSquare, Star, FolderOpen, Clock, FileText, Menu, ArrowLeft, Share2, LogOut, User, Presentation, Eye, FileDown } from 'lucide-react'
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
import { getRenderedHtml, redetectRegions, duplicateRegion, insertEmptyRegion, deleteRegion } from '@/lib/actions/documents'
import { Sparkles } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ShareDialog } from '@/components/share-dialog'
import { useAuth } from '@/lib/auth-context'
import { useCollaborativeRegions } from '@/hooks/use-collaborative-regions'
import { useBroadcastEvent, useEventListener } from '@/liveblocks.config'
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

  // NOTE: an earlier attempt added `useEffect(() => setDocument(initialDocument), [initialDocument])`
  // here so that router.refresh() after a structural mutation would reflect
  // in the UI. That was a mistake — local `document` state holds optimistic
  // edits (typing, Liveblocks region updates), and any time the server prop
  // reference changed (from any cause) we'd silently reset all of it,
  // wiping in-flight work and triggering full ShadowDomViewer rebuilds.
  // Symptoms were: typing felt laggy, comments looked broken, deletes
  // visually flickered and reverted. Keep local state mounted-once;
  // structural mutations refresh the route and the user reloads if they
  // want to see the new structure (until we have a proper diff-and-apply).
  const [showShareDialog, setShowShareDialog] = useState(false)
  const [showSignInPrompt, setShowSignInPrompt] = useState(false)
  const [showUnsavedWarning, setShowUnsavedWarning] = useState(false)
  const [isRedetecting, setIsRedetecting] = useState(false)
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

  // Real-time comment sync. Other sessions broadcast COMMENTS_CHANGED
  // whenever they create/edit/delete/resolve a comment; we re-fetch so the
  // highlights and the panel stay in sync without a refresh. Liveblocks does
  // not echo a session's own broadcasts back to it, so this only fires for
  // remote changes.
  const broadcast = useBroadcastEvent()
  useEventListener(({ event }) => {
    if (event.type === 'COMMENTS_CHANGED') {
      fetchCommentData()
    }
  })

  // Used as the panel's `onCommentsChange`: refresh local highlights AND
  // notify everyone else. Wrapping it like this means every mutation site
  // (create from context menu, panel-level add/reply/delete/resolve/edit)
  // gets cross-session sync for free.
  const refreshCommentsEverywhere = useCallback(async () => {
    await fetchCommentData()
    broadcast({ type: 'COMMENTS_CHANGED' })
  }, [fetchCommentData, broadcast])

  // Region structure changes (duplicate / insert / delete) modify the shell
  // HTML stored in the DB, so we have to refresh the page to pick up the new
  // structure. Other sessions get notified via REGIONS_CHANGED so they
  // refresh too instead of seeing stale layout.
  useEventListener(({ event }) => {
    if (event.type === 'REGIONS_CHANGED') {
      // A peer mutated the structure. We don't have the new HTML in the
      // event payload, so the only honest way to converge is a hard reload
      // for OTHER sessions. The local session that made the change updates
      // its own state directly from the server-action result (no reload).
      if (typeof window !== 'undefined') window.location.reload()
    }
  })

  // Region key the viewer should focus after the next render. Set by Enter,
  // Cmd+D, or the right-click duplicate/insert actions; cleared (implicitly)
  // when the next focus action sets a different key. Read by ShadowDomViewer.
  const [pendingFocusKey, setPendingFocusKey] = useState<string | null>(null)

  // Structural mutations apply the new state to local React state directly
  // from the server-action result. No router.refresh, no window reload —
  // both of those caused state divergence / reload loops. This is the
  // doc-editor pattern (Google Docs / Notion): the action returns the
  // new shape, the client mutates its own state, the broadcast tells
  // peers to reconcile.
  const handleDuplicateRegion = useCallback(async (regionKey: string) => {
    if (isShared) return
    const result = await duplicateRegion(document.id, regionKey)
    if (!result.ok) {
      toast.error(`Couldn't duplicate: ${result.error}`, { duration: 8000 })
      return
    }
    setDocument((prev) => ({
      ...prev,
      html_content: result.newHtml,
      regions: result.newRegionKey
        ? [
            ...prev.regions,
            {
              id: result.newRegionKey, // placeholder; the next full fetch carries the real id
              document_id: prev.id,
              region_key: result.newRegionKey,
              content: result.newRegionContent ?? '',
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            } as DocumentWithRegions['regions'][number],
          ]
        : prev.regions,
    }))
    broadcast({ type: 'REGIONS_CHANGED' })
  }, [document.id, isShared, broadcast])

  const handleInsertBelow = useCallback(async (regionKey: string) => {
    if (isShared) return
    const result = await insertEmptyRegion(document.id, regionKey)
    if (!result.ok) {
      toast.error(`Couldn't insert: ${result.error}`, { duration: 8000 })
      return
    }
    setDocument((prev) => ({
      ...prev,
      html_content: result.newHtml,
      regions: result.newRegionKey
        ? [
            ...prev.regions,
            {
              id: result.newRegionKey,
              document_id: prev.id,
              region_key: result.newRegionKey,
              content: result.newRegionContent ?? '',
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            } as DocumentWithRegions['regions'][number],
          ]
        : prev.regions,
    }))
    broadcast({ type: 'REGIONS_CHANGED' })
  }, [document.id, isShared, broadcast])

  const handleDeleteRegion = useCallback(async (regionKey: string) => {
    if (isShared) return
    const result = await deleteRegion(document.id, regionKey)
    if (!result.ok) {
      toast.error(`Couldn't delete: ${result.error}`, { duration: 8000 })
      return
    }
    setDocument((prev) => ({
      ...prev,
      html_content: result.newHtml,
      regions: prev.regions.filter((r) => r.region_key !== regionKey),
    }))
    broadcast({ type: 'REGIONS_CHANGED' })
  }, [document.id, isShared, broadcast])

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

  // Anonymous docs are saved with `owner_id = null`. When the user signs in
  // from one of the prompts below, we send them back to this URL so the doc
  // page can call `claimDocument` and transfer ownership before they navigate
  // away. Without `?claim=true` the doc stays orphaned and disappears from
  // their dashboard.
  const claimRedirectPath = `/documents/${document.id}?claim=true`

  // Memoize the regionsMap so its identity is stable across re-renders
  // when document.regions hasn't changed. Without this we recreate the
  // object on every render, which means ShadowDomViewer's `regions` prop
  // is a new reference every time → the comment-highlights effect (deps:
  // [commentHighlights, regions, html]) re-runs on every parent render,
  // walking the entire region tree and rebuilding <mark> wrappers. That
  // accumulates into the multi-second unresponsiveness on large docs.
  const regionsMap = useMemo(
    () =>
      document.regions.reduce((acc, region) => {
        acc[region.region_key] = region.content
        return acc
      }, {} as Record<string, string>),
    [document.regions],
  )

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

    const result = await createComment(
      document.id,
      commentDialog.regionKey,
      content,
      undefined,
      commentDialog.selectedText
    )

    if (!result.ok) {
      toast.error(`Couldn't add comment: ${result.error}`)
      return
    }

    setCommentDialog(null)
    setActivePanel('comments')

    // Refresh local highlights AND broadcast so other sessions update too.
    await refreshCommentsEverywhere()
  }, [commentDialog, document.id, refreshCommentsEverywhere])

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

  const handlePresent = useCallback(() => {
    // Preserve the share token (if we got here via /d/[id]?token=…) so unlisted
    // docs stay viewable in the new tab. For owners on /documents/[id] there's
    // no token in the URL — the route will accept the request based on the
    // auth cookie instead.
    let presentUrl = `/p/${document.id}`
    if (typeof window !== 'undefined') {
      const token = new URLSearchParams(window.location.search).get('token')
      if (token) presentUrl += `?token=${encodeURIComponent(token)}`
    }
    window.open(presentUrl, '_blank', 'noopener,noreferrer')
  }, [document.id])

  const handleSaveAsPdf = useCallback(() => {
    // Browsers don't expose a direct "save as PDF" API — the print dialog
    // is the only path. Open the present route with ?print=1 (which injects
    // print-color-adjust:exact CSS so backgrounds + gradients render and
    // auto-fires window.print()), and the user picks "Save as PDF" in the
    // dialog. That destination is the default on Mac/Chrome.
    const params = new URLSearchParams({ print: '1' })
    if (typeof window !== 'undefined') {
      const token = new URLSearchParams(window.location.search).get('token')
      if (token) params.set('token', token)
    }
    window.open(`/p/${document.id}?${params.toString()}`, '_blank', 'noopener,noreferrer')
  }, [document.id])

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

  const handleRedetectRegions = async () => {
    if (isRedetecting || isShared) return
    
    try {
      setIsRedetecting(true)
      const result = await redetectRegions(document.id)
      console.log("[v0] Re-detected regions:", result)
      // Hard reload — the doc structure (regions / shell HTML) has changed
      // and the local React state can't reconcile it cleanly.
      window.location.reload()
    } catch (error) {
      console.error("[v0] Re-detect regions failed:", error)
      setIsRedetecting(false)
    }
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
    // Same reasoning as the structural mutations — restoring a version
    // changes both regions and shell, so hard reload is the only path
    // that won't leave the editor in a divergent state.
    if (typeof window !== 'undefined') window.location.reload()
  }

  return (
    <div ref={containerRef} className="flex h-screen flex-col bg-background overflow-hidden">
      <Cursors />

      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          hasSelection={contextMenu.selectedText.length > 0}
          hasRegion={!isShared && contextMenu.regionKey.length > 0}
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
          onDuplicateRegion={() => handleDuplicateRegion(contextMenu.regionKey)}
          onInsertBelow={() => handleInsertBelow(contextMenu.regionKey)}
          onDeleteRegion={() => handleDeleteRegion(contextMenu.regionKey)}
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
                router.push('/auth/sign-up?redirect=' + encodeURIComponent(claimRedirectPath))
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
                router.push('/auth/login?redirect=' + encodeURIComponent(claimRedirectPath))
              }}
            >
              Sign in
            </AlertDialogAction>
            <AlertDialogAction
              onClick={() => {
                setShowSignInPrompt(false)
                router.push('/auth/sign-up?redirect=' + encodeURIComponent(claimRedirectPath))
              }}
            >
              Create account
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Mobile-friendly Header */}
      <header className="bg-background shrink-0 border-b border-border">
        {/* Top bar with title and actions */}
        <div className="flex items-center justify-between px-2 sm:px-4 py-2 gap-2">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            {/* Back to library. Plain <a href> rather than a button +
                router.push — the browser handles navigation natively, so
                this still works when JS is wedged (which we've seen happen
                under heavy load). Bypasses the unsaved-changes warning for
                anonymous users; that prompt was only on the prior button
                path. If we need to re-add it for anon users we can wrap a
                handler with `e.preventDefault()` later. */}
            <a
              href="/documents"
              className="flex items-center justify-center shrink-0 size-9 sm:size-10 rounded-full hover:bg-secondary transition-colors text-muted-foreground hover:text-foreground"
              title="Back to your documents"
              aria-label="Back to your documents"
            >
              <ArrowLeft className="size-5" />
            </a>
            
            {/* Title and menu bar */}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1 sm:gap-2">
                <h1 className="text-base sm:text-lg font-medium text-foreground truncate">{document.title}</h1>
                <button className="p-1 hover:bg-secondary rounded transition-colors shrink-0 hidden sm:block" title="Star">
                  <Star className="size-4 text-muted-foreground" />
                </button>
                <button className="p-1 hover:bg-secondary rounded transition-colors shrink-0 hidden sm:block" title="Move">
                  <FolderOpen className="size-4 text-muted-foreground" />
                </button>
              </div>
              {/* Menu bar — Tools is the only entry that does anything;
                  the dummy File / Edit / View / Insert / Format / Help
                  items have been removed until they actually have actions. */}
              <div className="hidden md:flex items-center gap-1 text-sm text-muted-foreground -ml-1 mt-0.5">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button className="px-2 py-1 rounded hover:bg-secondary transition-colors text-sm">
                      Tools
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-64">
                    <DropdownMenuItem
                      onClick={handleRedetectRegions}
                      disabled={isRedetecting || isShared}
                      className="gap-2"
                    >
                      <Sparkles className="size-4" />
                      <div className="flex flex-col">
                        <span>{isRedetecting ? 'Re-detecting…' : 'Re-detect editable regions'}</span>
                        <span className="text-xs text-muted-foreground">
                          Find new editable areas in the document
                        </span>
                      </div>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>
          </div>

          {/* Right side actions */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            {/* History - hidden on small mobile */}
            <button
              onClick={() => togglePanel('versions')}
              className={`p-2 rounded-full transition-colors hidden sm:block ${
                activePanel === 'versions' ? 'bg-accent-soft text-accent' : 'hover:bg-secondary text-muted-foreground'
              }`}
              title="Version history"
            >
              <Clock className="size-5" />
            </button>

            {/* Comments */}
            <button
              onClick={() => togglePanel('comments')}
              className={`p-2 rounded-full transition-colors ${
                activePanel === 'comments' ? 'bg-accent-soft text-accent' : 'hover:bg-secondary text-muted-foreground'
              }`}
              title="Open comment history"
            >
              <MessageSquare className="size-5" />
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
              className="flex items-center gap-1 sm:gap-2 px-3 sm:px-5 py-2 rounded-full bg-accent text-accent-foreground hover:bg-accent-deep transition-colors text-sm font-medium"
            >
              <Share2 className="size-4" />
              <span className="hidden sm:inline">Share</span>
            </button>

            {/* Present button — opens the rendered doc in a new tab as plain
                HTML (no editor chrome, no shadow DOM). Useful for showing the
                doc the way it'll actually look. */}
            <button
              onClick={handlePresent}
              className="flex items-center gap-1 sm:gap-2 px-3 sm:px-4 py-2 rounded-full border border-border hover:bg-secondary transition-colors text-sm font-medium text-foreground"
              title="Open in presentation view"
            >
              <Presentation className="size-4" />
              <span className="hidden sm:inline">Present</span>
            </button>

            {/* Save as PDF — opens /p/[id]?print=1 which auto-triggers the
                browser's print dialog. Default destination is "Save as PDF"
                on Mac/Chrome, preserves all backgrounds/gradients/fonts. */}
            <button
              onClick={handleSaveAsPdf}
              className="flex items-center gap-1 sm:gap-2 px-3 sm:px-4 py-2 rounded-full border border-border hover:bg-secondary transition-colors text-sm font-medium text-foreground"
              title="Save the document as a PDF"
            >
              <FileDown className="size-4" />
              <span className="hidden sm:inline">Save as PDF</span>
            </button>

            {/* Export — downloads the raw .html source */}
            <button
              onClick={handleDownload}
              className="flex items-center gap-1 sm:gap-2 px-3 sm:px-4 py-2 rounded-full border border-border hover:bg-secondary transition-colors text-sm font-medium text-foreground"
              title="Download the document as an .html file"
            >
              <Download className="size-4" />
              <span className="hidden sm:inline">Export</span>
            </button>

            {/* User menu */}
            {user ? (
              <Popover>
                <PopoverTrigger asChild>
                  <button className="hidden sm:flex size-8 rounded-full bg-accent items-center justify-center text-accent-foreground text-sm font-medium hover:ring-2 hover:ring-accent/30 transition-all">
                    {user.email?.[0].toUpperCase() || 'U'}
                  </button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-56 p-2">
                  <div className="px-2 py-1.5 mb-1">
                    <p className="text-sm font-medium truncate">{user.email}</p>
                  </div>
                  <hr className="my-1 border-border" />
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
              <a
                href={`/auth/login?redirect=${encodeURIComponent(claimRedirectPath)}`}
                className="hidden sm:flex items-center gap-1 px-3 py-1.5 text-sm text-foreground hover:bg-secondary rounded-full transition-colors"
              >
                Sign in
              </a>
            )}
          </div>
        </div>

        {/* Toolbar - scrollable on mobile */}
        <DocumentToolbar onPrint={handleSaveAsPdf} />
      </header>

      {/* Guest banner — shown only on shared docs viewed without an account.
          Comments are open to anyone (anon inserts allowed); editing requires
          signing in (and being a collaborator). */}
      {isShared && !user && (
        <div
          className="border-b bg-accent-soft px-3 sm:px-6 py-2.5 shrink-0"
          style={{ borderColor: 'var(--border)' }}
        >
          <div className="mx-auto max-w-6xl flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm text-foreground min-w-0">
              <Eye className="size-4 text-accent shrink-0" />
              <span className="truncate">
                You&apos;re viewing as a guest. Leave comments anytime — sign in to edit.
              </span>
            </div>
            <a
              href={`/auth/login?redirect=${encodeURIComponent(
                typeof window !== 'undefined'
                  ? window.location.pathname + window.location.search
                  : `/d/${document.id}`,
              )}`}
              className="px-3 py-1.5 rounded-full bg-accent text-accent-foreground text-sm font-medium hover:bg-accent-deep transition-colors shrink-0"
            >
              Sign in
            </a>
          </div>
        </div>
      )}

      {/* Main content */}
      <div className="flex flex-1 overflow-hidden min-h-0">
        {/* Document preview */}
        <div className="flex-1 overflow-auto min-w-0 bg-muted">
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
              onRegionEnter={isShared ? undefined : handleInsertBelow}
              onRegionDuplicate={isShared ? undefined : handleDuplicateRegion}
              focusRegion={pendingFocusKey}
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
              onCommentsChange={refreshCommentsEverywhere}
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
