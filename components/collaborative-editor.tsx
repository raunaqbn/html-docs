"use client"

import { useCallback, useEffect, useRef } from "react"
import { useEditor, EditorContent } from "@tiptap/react"
import StarterKit from "@tiptap/starter-kit"
import Placeholder from "@tiptap/extension-placeholder"
import Link from "@tiptap/extension-link"
import Underline from "@tiptap/extension-underline"
import TextAlign from "@tiptap/extension-text-align"
import Highlight from "@tiptap/extension-highlight"
import { 
  useStorage, 
  useMutation, 
  useUpdateMyPresence,
  useBroadcastEvent,
  useEventListener,
  useSelf,
  useOthers,
} from "@/liveblocks.config"
import { Button } from "@/components/ui/button"
import { 
  Bold, 
  Italic, 
  Underline as UnderlineIcon, 
  Strikethrough,
  Link as LinkIcon,
  List,
  ListOrdered,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Highlighter,
  Undo,
  Redo,
} from "lucide-react"
import { cn } from "@/lib/utils"

interface CollaborativeEditorProps {
  regionKey: string
  onSave?: (content: string) => void
  className?: string
}

export function CollaborativeEditor({ regionKey, onSave, className }: CollaborativeEditorProps) {
  const isUpdatingFromStorage = useRef(false)
  const updateMyPresence = useUpdateMyPresence()
  const broadcast = useBroadcastEvent()
  const self = useSelf()
  const others = useOthers()
  
  // Get content from Liveblocks storage
  const content = useStorage((root) => root.regions?.[regionKey] ?? "")
  
  // Update storage mutation
  const updateContent = useMutation(({ storage }, newContent: string) => {
    const regions = storage.get("regions") as unknown as Record<string, string>
    if (regions) {
      regions[regionKey] = newContent
    }
  }, [regionKey])
  
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        history: true,
      }),
      Placeholder.configure({
        placeholder: "Start typing...",
      }),
      Link.configure({
        openOnClick: false,
        HTMLAttributes: {
          class: "text-primary underline underline-offset-2",
        },
      }),
      Underline,
      TextAlign.configure({
        types: ["heading", "paragraph"],
      }),
      Highlight.configure({
        multicolor: false,
      }),
    ],
    content: content || "",
    editorProps: {
      attributes: {
        class: "prose prose-sm max-w-none focus:outline-none min-h-[200px] p-4",
      },
    },
    onUpdate: ({ editor }) => {
      if (isUpdatingFromStorage.current) return
      
      const html = editor.getHTML()
      updateContent(html)
      
      // Broadcast the update to other users
      broadcast({
        type: "REGION_UPDATED",
        regionKey,
        content: html,
        userId: self?.id || "",
      })
    },
    onSelectionUpdate: () => {
      updateMyPresence({ selectedRegion: regionKey })
    },
  })
  
  // Sync content from storage when it changes (from other users)
  useEffect(() => {
    if (!editor || !content) return
    
    const currentContent = editor.getHTML()
    if (currentContent !== content) {
      isUpdatingFromStorage.current = true
      const { from, to } = editor.state.selection
      editor.commands.setContent(content, false)
      // Try to restore cursor position
      try {
        editor.commands.setTextSelection({ from, to })
      } catch {
        // Position might be invalid after content change
      }
      isUpdatingFromStorage.current = false
    }
  }, [content, editor])
  
  // Listen for region updates from other users
  useEventListener(({ event }) => {
    if (event.type === "REGION_UPDATED" && event.regionKey === regionKey && event.userId !== self?.id) {
      // Content will be synced via storage
    }
  })
  
  // Handle save
  const handleSave = useCallback(() => {
    if (editor && onSave) {
      onSave(editor.getHTML())
    }
  }, [editor, onSave])
  
  // Get users editing this region
  const editingUsers = others.filter(
    (other) => other.presence.selectedRegion === regionKey
  )
  
  if (!editor) {
    return null
  }

  const addLink = () => {
    const url = window.prompt("Enter URL:")
    if (url) {
      editor.chain().focus().setLink({ href: url }).run()
    }
  }

  return (
    <div className={cn("border rounded-lg overflow-hidden bg-background", className)}>
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-1 p-2 border-b bg-muted/30">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => editor.chain().focus().toggleBold().run()}
          className={cn("h-8 w-8 p-0", editor.isActive("bold") && "bg-muted")}
        >
          <Bold className="h-4 w-4" />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => editor.chain().focus().toggleItalic().run()}
          className={cn("h-8 w-8 p-0", editor.isActive("italic") && "bg-muted")}
        >
          <Italic className="h-4 w-4" />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => editor.chain().focus().toggleUnderline().run()}
          className={cn("h-8 w-8 p-0", editor.isActive("underline") && "bg-muted")}
        >
          <UnderlineIcon className="h-4 w-4" />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => editor.chain().focus().toggleStrike().run()}
          className={cn("h-8 w-8 p-0", editor.isActive("strike") && "bg-muted")}
        >
          <Strikethrough className="h-4 w-4" />
        </Button>
        
        <div className="w-px h-6 bg-border mx-1" />
        
        <Button
          variant="ghost"
          size="sm"
          onClick={addLink}
          className={cn("h-8 w-8 p-0", editor.isActive("link") && "bg-muted")}
        >
          <LinkIcon className="h-4 w-4" />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => editor.chain().focus().toggleHighlight().run()}
          className={cn("h-8 w-8 p-0", editor.isActive("highlight") && "bg-muted")}
        >
          <Highlighter className="h-4 w-4" />
        </Button>
        
        <div className="w-px h-6 bg-border mx-1" />
        
        <Button
          variant="ghost"
          size="sm"
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          className={cn("h-8 w-8 p-0", editor.isActive("bulletList") && "bg-muted")}
        >
          <List className="h-4 w-4" />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          className={cn("h-8 w-8 p-0", editor.isActive("orderedList") && "bg-muted")}
        >
          <ListOrdered className="h-4 w-4" />
        </Button>
        
        <div className="w-px h-6 bg-border mx-1" />
        
        <Button
          variant="ghost"
          size="sm"
          onClick={() => editor.chain().focus().setTextAlign("left").run()}
          className={cn("h-8 w-8 p-0", editor.isActive({ textAlign: "left" }) && "bg-muted")}
        >
          <AlignLeft className="h-4 w-4" />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => editor.chain().focus().setTextAlign("center").run()}
          className={cn("h-8 w-8 p-0", editor.isActive({ textAlign: "center" }) && "bg-muted")}
        >
          <AlignCenter className="h-4 w-4" />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => editor.chain().focus().setTextAlign("right").run()}
          className={cn("h-8 w-8 p-0", editor.isActive({ textAlign: "right" }) && "bg-muted")}
        >
          <AlignRight className="h-4 w-4" />
        </Button>
        
        <div className="w-px h-6 bg-border mx-1" />
        
        <Button
          variant="ghost"
          size="sm"
          onClick={() => editor.chain().focus().undo().run()}
          disabled={!editor.can().undo()}
          className="h-8 w-8 p-0"
        >
          <Undo className="h-4 w-4" />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => editor.chain().focus().redo().run()}
          disabled={!editor.can().redo()}
          className="h-8 w-8 p-0"
        >
          <Redo className="h-4 w-4" />
        </Button>
        
        {/* Editing users indicator */}
        {editingUsers.length > 0 && (
          <div className="ml-auto flex items-center gap-1">
            <span className="text-xs text-muted-foreground">Also editing:</span>
            <div className="flex -space-x-1">
              {editingUsers.slice(0, 3).map((user) => (
                <div
                  key={user.connectionId}
                  className="w-6 h-6 rounded-full border-2 border-background flex items-center justify-center text-[10px] font-medium text-white"
                  style={{ backgroundColor: user.info?.color || "#6366f1" }}
                  title={user.info?.name}
                >
                  {user.info?.name?.charAt(0).toUpperCase() || "?"}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      
      {/* Editor */}
      <EditorContent editor={editor} className="min-h-[200px]" />
      
      {/* Save button */}
      {onSave && (
        <div className="flex justify-end p-2 border-t bg-muted/30">
          <Button size="sm" onClick={handleSave}>
            Save Changes
          </Button>
        </div>
      )}
    </div>
  )
}
