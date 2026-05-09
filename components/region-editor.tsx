'use client'

import { useState, useEffect, useCallback } from 'react'
import { X, Save, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { TipTapEditor } from '@/components/tiptap-editor'
import { updateRegion } from '@/lib/actions/documents'

interface RegionEditorProps {
  documentId: string
  regionKey: string
  initialContent: string
  onClose: () => void
  onSave: (content: string) => void
}

export function RegionEditor({
  documentId,
  regionKey,
  initialContent,
  onClose,
  onSave,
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

  const handleSave = async () => {
    setIsSaving(true)
    try {
      await updateRegion(documentId, regionKey, content)
      onSave(content)
      setHasChanges(false)
    } catch (error) {
      console.error('Failed to save region:', error)
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="flex h-full flex-col rounded-lg border bg-card">
      <div className="flex items-center justify-between border-b px-4 py-3">
        <div>
          <h3 className="text-sm font-medium">Edit Region</h3>
          <p className="text-xs text-muted-foreground">{regionKey}</p>
        </div>
        <Button variant="ghost" size="icon-sm" onClick={onClose}>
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
          {hasChanges ? 'Unsaved changes' : 'No changes'}
        </p>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button 
            size="sm" 
            onClick={handleSave}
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
