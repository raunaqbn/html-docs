'use client'

import { useState, useEffect, useCallback, useMemo } from 'react'
import { X, Save, Loader2, Lightbulb } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { TipTapEditor } from '@/components/tiptap-editor'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { updateRegion } from '@/lib/actions/documents'
import { createSuggestion } from '@/lib/actions/suggestions'

interface RegionEditorProps {
  documentId: string
  regionKey: string
  initialContent: string
  onClose: () => void
  onSave: (content: string) => void
}

/**
 * Strips outer <p> tags added by TipTap if the original content didn't have them
 */
function normalizeContent(content: string, originalHadParagraph: boolean): string {
  if (originalHadParagraph) {
    return content
  }
  
  // TipTap wraps content in <p> tags - strip them if original didn't have them
  const match = content.match(/^<p>([\s\S]*?)<\/p>$/)
  if (match) {
    return match[1]
  }
  
  return content
}

export function RegionEditor({
  documentId,
  regionKey,
  initialContent,
  onClose,
  onSave,
}: RegionEditorProps) {
  // Check if original content was wrapped in a paragraph
  const originalHadParagraph = useMemo(() => {
    return /^<p[\s>]/i.test(initialContent.trim())
  }, [initialContent])
  
  const [content, setContent] = useState(initialContent)
  const [isSaving, setIsSaving] = useState(false)
  const [hasChanges, setHasChanges] = useState(false)
  const [suggestionMode, setSuggestionMode] = useState(false)

  useEffect(() => {
    setContent(initialContent)
    setHasChanges(false)
  }, [initialContent, regionKey])

  const handleContentChange = useCallback((html: string) => {
    // Normalize the content to match original format
    const normalized = normalizeContent(html, originalHadParagraph)
    setContent(normalized)
    setHasChanges(normalized !== initialContent)
  }, [initialContent, originalHadParagraph])

  const handleSave = async () => {
    setIsSaving(true)
    try {
      if (suggestionMode) {
        // Create a suggestion instead of directly saving
        await createSuggestion(documentId, regionKey, initialContent, content)
        // Reset to original content after suggesting
        setContent(initialContent)
        setHasChanges(false)
      } else {
        // Direct save
        await updateRegion(documentId, regionKey, content)
        onSave(content)
        setHasChanges(false)
      }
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
          <p className="text-xs text-muted-foreground truncate max-w-[200px]">{regionKey}</p>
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
      
      <div className="border-t px-4 py-3 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Switch
              id="suggestion-mode"
              checked={suggestionMode}
              onCheckedChange={setSuggestionMode}
            />
            <Label htmlFor="suggestion-mode" className="flex items-center gap-1.5 text-sm cursor-pointer">
              <Lightbulb className="size-4 text-amber-500" />
              Suggest Changes
            </Label>
          </div>
        </div>
        
        <div className="flex items-center justify-between">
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
              variant={suggestionMode ? 'secondary' : 'default'}
            >
              {isSaving ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  {suggestionMode ? 'Suggesting...' : 'Saving...'}
                </>
              ) : suggestionMode ? (
                <>
                  <Lightbulb className="size-4" />
                  Suggest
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
    </div>
  )
}
