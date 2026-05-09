"use client"

import { useState, useCallback, useEffect } from "react"
import { ArrowLeft, Download, Eye, EyeOff, Users, MessageSquare, Plus } from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ShadowDomViewer } from "@/components/shadow-dom-viewer"
import { RegionEditor } from "@/components/region-editor"
import { RoomProvider } from "@/components/room-provider"
import { PresenceAvatars, PresenceCursors } from "@/components/presence-cursors"
import { CommentSidebar } from "@/components/comment-thread"
import { NewCommentForm } from "@/components/new-comment-form"
import { useUpdateMyPresence, useOthers, useStorage } from "@/liveblocks.config"
import { getRenderedHtml } from "@/lib/actions/documents"
import { getDocumentComments, type CommentThread } from "@/lib/actions/comments"
import type { DocumentWithRegions } from "@/lib/types"

interface DocumentViewerInnerProps {
  document: DocumentWithRegions
  initialComments: CommentThread[]
}

function DocumentViewerInner({ document: initialDocument, initialComments }: DocumentViewerInnerProps) {
  const [document, setDocument] = useState(initialDocument)
  const [activeRegion, setActiveRegion] = useState<string | null>(null)
  const [showRegionOutlines, setShowRegionOutlines] = useState(true)
  const [sidebarTab, setSidebarTab] = useState<"edit" | "comments">("edit")
  const [comments, setComments] = useState<CommentThread[]>(initialComments)
  const [isAddingComment, setIsAddingComment] = useState(false)
  const updateMyPresence = useUpdateMyPresence()
  const others = useOthers()
  
  // Get live regions from Liveblocks storage
  const liveRegions = useStorage((root) => root.regions)

  // Merge live regions with initial document regions
  const regionsMap = document.regions.reduce((acc, region) => {
    // Use live content if available, otherwise use initial
    acc[region.region_key] = liveRegions?.[region.region_key] ?? region.content
    return acc
  }, {} as Record<string, string>)

  // Track cursor position
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      updateMyPresence({
        cursor: { x: e.clientX, y: e.clientY },
      })
    }

    const handleMouseLeave = () => {
      updateMyPresence({ cursor: null })
    }

    window.addEventListener("mousemove", handleMouseMove)
    window.addEventListener("mouseleave", handleMouseLeave)

    return () => {
      window.removeEventListener("mousemove", handleMouseMove)
      window.removeEventListener("mouseleave", handleMouseLeave)
    }
  }, [updateMyPresence])

  const refreshComments = useCallback(async () => {
    const updatedComments = await getDocumentComments(document.id)
    setComments(updatedComments)
  }, [document.id])

  const handleRegionClick = useCallback((regionKey: string) => {
    setActiveRegion(regionKey)
    updateMyPresence({ selectedRegion: regionKey })
  }, [updateMyPresence])

  const handleRegionSave = useCallback((regionKey: string, newContent: string) => {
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

    const blob = new Blob([html], { type: "text/html" })
    const url = URL.createObjectURL(blob)
    const a = window.document.createElement("a")
    a.href = url
    a.download = `${document.title}.html`
    window.document.body.appendChild(a)
    a.click()
    window.document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  const activeRegionContent = activeRegion ? regionsMap[activeRegion] : null
  
  // Get users editing each region for visual indicators
  const regionEditors = others.reduce((acc, other) => {
    const region = other.presence.selectedRegion
    if (region) {
      if (!acc[region]) acc[region] = []
      acc[region].push({
        name: other.info?.name || "Unknown",
        color: other.info?.color || "#6366f1",
      })
    }
    return acc
  }, {} as Record<string, Array<{ name: string; color: string }>>)

  // Count comments per region for visual indicator
  const regionCommentCounts = comments.reduce((acc, thread) => {
    if (!thread.resolved) {
      acc[thread.region_key] = (acc[thread.region_key] || 0) + 1
    }
    return acc
  }, {} as Record<string, number>)

  const unresolvedCount = comments.filter(t => !t.resolved).length

  return (
    <div className="flex h-screen flex-col">
      {/* Presence cursors */}
      <PresenceCursors />
      
      {/* Header */}
      <header className="flex items-center justify-between border-b bg-background px-6 py-3">
        <div className="flex items-center gap-4">
          <Link href="/">
            <Button variant="ghost" size="sm">
              <ArrowLeft className="size-4" />
              <span className="sr-only">Back to documents</span>
            </Button>
          </Link>
          <div>
            <h1 className="text-lg font-semibold">{document.title}</h1>
            <p className="text-xs text-muted-foreground">
              {document.regions.length} editable regions
            </p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          {/* Presence avatars */}
          <div className="flex items-center gap-2">
            <Users className="size-4 text-muted-foreground" />
            <PresenceAvatars />
          </div>
          
          <div className="h-6 w-px bg-border" />
          
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowRegionOutlines(!showRegionOutlines)}
            >
              {showRegionOutlines ? (
                <>
                  <EyeOff className="size-4" />
                  Hide Regions
                </>
              ) : (
                <>
                  <Eye className="size-4" />
                  Show Regions
                </>
              )}
            </Button>
            <Button variant="outline" size="sm" onClick={handleDownload}>
              <Download className="size-4" />
              Export
            </Button>
          </div>
        </div>
      </header>

      {/* Main content */}
      <div className="flex flex-1 overflow-hidden">
        {/* Document preview */}
        <div className="flex-1 overflow-auto p-6">
          <ShadowDomViewer
            html={document.shell_html}
            regions={regionsMap}
            onRegionClick={handleRegionClick}
            activeRegion={showRegionOutlines ? activeRegion : null}
            regionEditors={regionEditors}
          />
        </div>

        {/* Side panel */}
        <div className="w-[450px] border-l bg-muted/30 flex flex-col">
          <Tabs value={sidebarTab} onValueChange={(v) => setSidebarTab(v as "edit" | "comments")} className="flex flex-col h-full">
            <TabsList className="w-full justify-start rounded-none border-b bg-transparent px-4 py-0 h-12">
              <TabsTrigger value="edit" className="data-[state=active]:bg-background rounded-b-none">
                Edit
              </TabsTrigger>
              <TabsTrigger value="comments" className="data-[state=active]:bg-background rounded-b-none relative">
                Comments
                {unresolvedCount > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-[10px] font-medium text-primary-foreground">
                    {unresolvedCount}
                  </span>
                )}
              </TabsTrigger>
            </TabsList>
            
            <TabsContent value="edit" className="flex-1 overflow-auto p-4 m-0">
              {activeRegion && activeRegionContent !== null ? (
                <RegionEditor
                  documentId={document.id}
                  regionKey={activeRegion}
                  initialContent={activeRegionContent}
                  onClose={() => {
                    setActiveRegion(null)
                    updateMyPresence({ selectedRegion: null })
                  }}
                  onSave={(content) => handleRegionSave(activeRegion, content)}
                  collaborative
                />
              ) : (
                <div className="flex flex-col items-center justify-center h-full text-center text-muted-foreground">
                  <MessageSquare className="h-8 w-8 mb-2" />
                  <p className="text-sm">Select a region to edit</p>
                  <p className="text-xs mt-1">Click on highlighted areas in the document</p>
                </div>
              )}
            </TabsContent>
            
            <TabsContent value="comments" className="flex-1 overflow-hidden m-0 flex flex-col">
              {/* Add comment button */}
              {activeRegion && !isAddingComment && (
                <div className="p-4 border-b">
                  <Button 
                    size="sm" 
                    onClick={() => setIsAddingComment(true)}
                    className="w-full"
                  >
                    <Plus className="h-4 w-4" />
                    Add Comment to {activeRegion}
                  </Button>
                </div>
              )}
              
              {/* New comment form */}
              {isAddingComment && activeRegion && (
                <div className="p-4 border-b">
                  <NewCommentForm
                    documentId={document.id}
                    regionKey={activeRegion}
                    onSubmit={() => {
                      setIsAddingComment(false)
                      refreshComments()
                    }}
                    onCancel={() => setIsAddingComment(false)}
                  />
                </div>
              )}
              
              {/* Comments list */}
              <div className="flex-1 overflow-auto">
                <CommentSidebar
                  threads={comments}
                  documentId={document.id}
                  onUpdate={refreshComments}
                  activeRegion={activeRegion}
                />
              </div>
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </div>
  )
}

interface DocumentViewerProps {
  document: DocumentWithRegions
  initialComments?: CommentThread[]
}

export function DocumentViewer({ document, initialComments = [] }: DocumentViewerProps) {
  // Create initial regions map for Liveblocks storage
  const initialRegions = document.regions.reduce((acc, region) => {
    acc[region.region_key] = region.content
    return acc
  }, {} as Record<string, string>)

  return (
    <RoomProvider roomId={`document-${document.id}`} initialRegions={initialRegions}>
      <DocumentViewerInner document={document} initialComments={initialComments} />
    </RoomProvider>
  )
}
