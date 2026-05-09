'use client'

import { useState, useCallback, useRef, useEffect } from 'react'
import { ArrowLeft, Download, Eye, EyeOff, History, Lightbulb, MessageSquare, Users } from 'lucide-react'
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
import { getRenderedHtml } from '@/lib/actions/documents'
import type { DocumentWithRegions } from '@/lib/types'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'

type PanelType = 'none' | 'comments' | 'suggestions' | 'versions'

interface DocumentViewerProps {
  document: DocumentWithRegions
}

function DocumentViewerContent({ document: initialDocument }: DocumentViewerProps) {
  const router = useRouter()
  const [document, setDocument] = useState(initialDocument)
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

  useCursorTracking(containerRef)

  const regionsMap = document.regions.reduce((acc, region) => {
    acc[region.region_key] = region.content
    return acc
  }, {} as Record<string, string>)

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
  }, [commentDialog, document.id])

  const handleRegionChange = useCallback((regionKey: string, newContent: string) => {
    setDocument((prev) => ({
      ...prev,
      regions: prev.regions.map((r) =>
        r.region_key === regionKey ? { ...r, content: newContent } : r
      ),
    }))
  }, [])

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
    setActivePanel((current) => (current === panel ? 'none' : panel))
  }

  const handleVersionRestore = () => {
    router.refresh()
  }

  return (
    <div ref={containerRef} className="flex h-screen flex-col bg-background">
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

      {/* Header */}
      <header className="flex items-center justify-between border-b px-6 py-4" style={{ borderColor: 'var(--border)' }}>
        <div className="flex items-center gap-4">
          <Link href="/">
            <button className="flex items-center justify-center size-9 rounded-lg hover:bg-muted transition-colors">
              <ArrowLeft className="size-4" />
              <span className="sr-only">Back to documents</span>
            </button>
          </Link>
          <div>
            <h1 className="font-serif text-xl font-semibold tracking-tight">{document.title}</h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              {document.regions.length} editable regions
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Collaborators */}
          <Popover>
            <PopoverTrigger asChild>
              <button className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-muted transition-colors">
                <Users className="size-4 text-muted-foreground" />
                <Avatars />
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-64">
              <CollaboratorsList />
            </PopoverContent>
          </Popover>

          <div className="h-6 w-px bg-border mx-1" />

          <button
            onClick={() => togglePanel('comments')}
            className={`flex items-center gap-2 px-3 py-2 rounded-lg transition-colors text-sm font-medium ${
              activePanel === 'comments' 
                ? 'bg-accent text-accent-foreground' 
                : 'hover:bg-muted text-muted-foreground hover:text-foreground'
            }`}
          >
            <MessageSquare className="size-4" />
            Comments
          </button>

          <button
            onClick={() => togglePanel('suggestions')}
            className={`flex items-center gap-2 px-3 py-2 rounded-lg transition-colors text-sm font-medium ${
              activePanel === 'suggestions' 
                ? 'bg-accent text-accent-foreground' 
                : 'hover:bg-muted text-muted-foreground hover:text-foreground'
            }`}
          >
            <Lightbulb className="size-4" />
            Suggestions
          </button>

          <button
            onClick={() => togglePanel('versions')}
            className={`flex items-center gap-2 px-3 py-2 rounded-lg transition-colors text-sm font-medium ${
              activePanel === 'versions' 
                ? 'bg-accent text-accent-foreground' 
                : 'hover:bg-muted text-muted-foreground hover:text-foreground'
            }`}
          >
            <History className="size-4" />
            Versions
          </button>

          <div className="h-6 w-px bg-border mx-1" />

          <button
            onClick={() => setShowRegionOutlines(!showRegionOutlines)}
            className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-muted transition-colors text-sm text-muted-foreground hover:text-foreground"
          >
            {showRegionOutlines ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            {showRegionOutlines ? 'Hide' : 'Show'} Regions
          </button>

          <button
            onClick={handleDownload}
            className="flex items-center gap-2 px-3 py-2 rounded-lg bg-foreground text-background hover:bg-foreground/90 transition-colors text-sm font-medium"
          >
            <Download className="size-4" />
            Export
          </button>
        </div>
      </header>

      {/* Main content */}
      <div className="flex flex-1 overflow-hidden">
        {/* Document preview */}
        <div className="flex-1 overflow-auto min-w-0">
          <div className="w-full max-w-5xl mx-auto p-8 overflow-hidden">
            <ShadowDomViewer
              documentId={document.id}
              html={document.shell_html}
              regions={regionsMap}
              onRegionChange={handleRegionChange}
              onRegionFocus={handleRegionFocus}
              activeRegion={showRegionOutlines ? activeRegion : null}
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

        {/* Side panels */}
        {activePanel === 'comments' && (
          <aside className="w-96 border-l bg-card overflow-hidden" style={{ borderColor: 'var(--border)' }}>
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
          <aside className="w-96 border-l bg-card overflow-hidden" style={{ borderColor: 'var(--border)' }}>
            <SuggestionPanel
              documentId={document.id}
              activeRegion={activeRegion}
              onClose={() => setActivePanel('none')}
            />
          </aside>
        )}

        {activePanel === 'versions' && (
          <aside className="w-96 border-l bg-card overflow-hidden" style={{ borderColor: 'var(--border)' }}>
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

export function DocumentViewer({ document }: DocumentViewerProps) {
  return (
    <Room roomId={`document-${document.id}`}>
      <DocumentViewerContent document={document} />
    </Room>
  )
}
