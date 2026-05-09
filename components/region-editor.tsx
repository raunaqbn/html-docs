"use client"

import { useState, useEffect, useCallback } from "react"
import { X, Save, Loader2, Users } from "lucide-react"
import { Button } from "@/components/ui/button"
import { TipTapEditor } from "@/components/tiptap-editor"
import { CollaborativeEditor } from "@/components/collaborative-editor"
import { updateRegion } from "@/lib/actions/documents"
import { useOthers } from "@/liveblocks.config"

interface RegionEditorProps {
  documentId: string
  regionKey: string
  initialContent: string
  onClose: () => void
  onSave: (content: string) => void
  collaborative?: boolean
}

export function RegionEditor({
  documentId,
  regionKey,
  initialContent,
  onClose,
  onSave,
  collaborative = false,
}: RegionEditorProps) {
  const [content, setContent] = useState(initialContent)
  const [isSaving, setIsSaving] = useState(false)
  const [hasChanges, setHasChanges] = useState(false)

  useEffect(() => {
    setContent(initialContent)
    setHasChanges(false)
  }, [initialContent, regionKey])

  const handleContentChange = useCallback((html: string) => {
    setContent(html)
    setHasChanges(html !== initialContent)
  }, [initialContent])

  const handleSave = async (newContent?: string) => {
    const contentToSave = newContent || content
    setIsSaving(true)
    try {
      await updateRegion(documentId, regionKey, contentToSave)
      onSave(contentToSave)
      setHasChanges(false)
    } catch (error) {
      console.error("Failed to save region:", error)
    } finally {
      setIsSaving(false)
    }
  }

  // Collaborative mode uses CollaborativeEditor with Liveblocks
  if (collaborative) {
    return (
      <div className="flex h-full flex-col rounded-lg border bg-card">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <div>
            <h3 className="text-sm font-medium">Edit Region</h3>
            <p className="text-xs text-muted-foreground">{regionKey}</p>
          </div>
          <div className="flex items-center gap-2">
            <CollaborativeIndicator regionKey={regionKey} />
            <Button variant="ghost" size="sm" onClick={onClose}>
              <X className="size-4" />
              <span className="sr-only">Close editor</span>
            </Button>
          </div>
        </div>
        
        <div className="flex-1 overflow-auto p-4">
          <CollaborativeEditor
            regionKey={regionKey}
            onSave={(newContent) => handleSave(newContent)}
          />
        </div>
      </div>
    )
  }

  // Non-collaborative mode (fallback)
  return (
    <div className="flex h-full flex-col rounded-lg border bg-card">
      <div className="flex items-center justify-between border-b px-4 py-3">
        <div>
          <h3 className="text-sm font-medium">Edit Region</h3>
          <p className="text-xs text-muted-foreground">{regionKey}</p>
        </div>
        <Button variant="ghost" size="sm" onClick={onClose}>
          <X className="size-4" />
          <span className="sr-only">Close editor</span>
        </Button>
      </div>
      
      <div className="flex-1 overflow-auto p-4">
        <TipTapEditor
          content={content}
          onChange={handleContentChange}
          placeholder="Enter content..."
          className="min-h-[200px]"
        />
      </div>
      
      <div className="flex items-center justify-between border-t px-4 py-3">
        <p className="text-xs text-muted-foreground">
          {hasChanges ? "Unsaved changes" : "No changes"}
        </p>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button 
            size="sm" 
            onClick={() => handleSave()}
            disabled={!hasChanges || isSaving}
          >
            {isSaving ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Saving...
              </>
            ) : (
              <>
                <Save className="size-4" />
                Save
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  )
}

function CollaborativeIndicator({ regionKey }: { regionKey: string }) {
  const others = useOthers()
  const editingOthers = others.filter(
    (other) => other.presence.selectedRegion === regionKey
  )
  
  if (editingOthers.length === 0) return null
  
  return (
    <div className="flex items-center gap-1 text-xs text-muted-foreground">
      <Users className="size-3" />
      <span>{editingOthers.length} editing</span>
    </div>
  )
}
