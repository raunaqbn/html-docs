'use client'

/**
 * Unified `+` attachment menu for Docsmith chat surfaces.
 *
 * Replaces the separate `@` (SourcePicker) and image-upload buttons
 * with a single `+` trigger that opens a popover listing all
 * attachment types: Image, File/PDF, Document, URL, and (optionally)
 * Section.
 *
 * When the user picks Document / URL / Section the popover body
 * transitions to the corresponding SourcePicker sub-view. For
 * Image and File it opens the browser file-picker directly.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ImagePlus,
  Paperclip,
  FileText,
  Link as LinkIcon,
  Hash,
  Plus,
} from 'lucide-react'
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from '@/components/ui/popover'
import { SourcePicker, type AttachedSource } from '@/components/chat/source-picker'

// ── Types ──────────────────────────────────────────────────────────

export interface AttachmentMenuProps {
  /** If provided, enables the Section option (in-document panel). */
  currentDocumentId?: string
  /** Called when the user selects image files via picker or paste. */
  onImageFiles: (files: FileList) => void
  /** Called when the user selects document/PDF files. */
  onFiles: (files: FileList) => void
  /** Called when the user picks a Document, URL, or Section source. */
  onSourceSelect: (source: AttachedSource) => void
  /** Optional: programmatically open to a specific mode (e.g. from @ keystroke). */
  openTo?: 'document' | null
  /** Called when the menu closes (so parent can clear openTo state). */
  onOpenChange?: (open: boolean) => void
}

type MenuMode = 'list' | 'source-picker'

// ── Component ──────────────────────────────────────────────────────

export function AttachmentMenu({
  currentDocumentId,
  onImageFiles,
  onFiles,
  onSourceSelect,
  openTo,
  onOpenChange,
}: AttachmentMenuProps) {
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<MenuMode>('list')
  const [sourcePickerInitialMode, setSourcePickerInitialMode] = useState<
    'document' | 'url' | 'section'
  >('document')

  const imageInputRef = useRef<HTMLInputElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Respond to external open-to-document trigger (@ keystroke)
  useEffect(() => {
    if (openTo === 'document') {
      setSourcePickerInitialMode('document')
      setMode('source-picker')
      setOpen(true)
    }
  }, [openTo])

  const handleOpenChange = useCallback(
    (next: boolean) => {
      setOpen(next)
      if (!next) {
        // Reset to list mode when closing
        setMode('list')
      }
      onOpenChange?.(next)
    },
    [onOpenChange],
  )

  const handleSourceSelect = useCallback(
    (source: AttachedSource) => {
      onSourceSelect(source)
      handleOpenChange(false)
    },
    [onSourceSelect, handleOpenChange],
  )

  const handleSourcePickerClose = useCallback(() => {
    handleOpenChange(false)
  }, [handleOpenChange])

  // Menu items
  const items = [
    {
      id: 'image',
      icon: ImagePlus,
      label: 'Image',
      desc: 'Attach a screenshot or photo',
    },
    {
      id: 'file',
      icon: Paperclip,
      label: 'File / PDF',
      desc: 'Attach a PDF or document file',
    },
    {
      id: 'document',
      icon: FileText,
      label: 'Document',
      desc: 'Attach another html-docs document',
    },
    {
      id: 'url',
      icon: LinkIcon,
      label: 'URL',
      desc: 'Fetch a web page as context',
    },
    ...(currentDocumentId
      ? [
          {
            id: 'section',
            icon: Hash,
            label: 'Section',
            desc: 'Attach a section from this document',
          },
        ]
      : []),
  ]

  const handleItemClick = useCallback(
    (id: string) => {
      if (id === 'image') {
        handleOpenChange(false)
        setTimeout(() => imageInputRef.current?.click(), 50)
      } else if (id === 'file') {
        handleOpenChange(false)
        setTimeout(() => fileInputRef.current?.click(), 50)
      } else if (id === 'document' || id === 'url' || id === 'section') {
        setSourcePickerInitialMode(id as 'document' | 'url' | 'section')
        setMode('source-picker')
      }
    },
    [handleOpenChange],
  )

  return (
    <>
      {/* Hidden file inputs */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onImageFiles(e.target.files)
          }
          e.target.value = ''
        }}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf,.doc,.docx,.txt,.csv,.md,.rtf"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onFiles(e.target.files)
          }
          e.target.value = ''
        }}
      />

      <Popover open={open} onOpenChange={handleOpenChange}>
        <PopoverTrigger asChild>
          <button
            className="size-7 rounded-full border border-border bg-background flex items-center justify-center text-muted-foreground hover:text-accent hover:border-accent/30 hover:bg-accent-soft/40 transition-colors cursor-pointer"
            title="Attach (images, files, documents, URLs)"
          >
            <Plus className="size-3.5" />
          </button>
        </PopoverTrigger>
        <PopoverContent
          side="top"
          align="start"
          sideOffset={8}
          className="w-64 p-0 overflow-hidden"
        >
          {mode === 'list' ? (
            <div className="py-1">
              <div className="px-3 py-1.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                Attach
              </div>
              {items.map((item) => (
                <button
                  key={item.id}
                  onClick={() => handleItemClick(item.id)}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-sm transition-colors cursor-pointer hover:bg-muted/60 text-foreground/80"
                >
                  <item.icon className="size-4 text-muted-foreground shrink-0" />
                  <div className="min-w-0">
                    <div className="font-medium text-xs">{item.label}</div>
                    <div className="text-[10px] text-muted-foreground">
                      {item.desc}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <SourcePickerInline
              currentDocumentId={currentDocumentId || ''}
              initialMode={sourcePickerInitialMode}
              onSelect={handleSourceSelect}
              onClose={handleSourcePickerClose}
              onBack={() => setMode('list')}
            />
          )}
        </PopoverContent>
      </Popover>
    </>
  )
}

// ── Inline SourcePicker (embedded in popover) ───────────────────────
// We render the existing SourcePicker but skip its outer container
// (positioning, outside-click handling) since the Popover already
// handles that. We achieve this by rendering it inside the popover
// content and intercepting onClose.

function SourcePickerInline({
  currentDocumentId,
  initialMode,
  onSelect,
  onClose,
  onBack,
}: {
  currentDocumentId: string
  initialMode: 'document' | 'url' | 'section'
  onSelect: (source: AttachedSource) => void
  onClose: () => void
  onBack: () => void
}) {
  // We render the SourcePicker directly. Its internal 'menu' mode
  // is skipped by starting in the right mode. But the SourcePicker
  // starts at 'menu' by default, so we need a thin adapter.
  // Instead of refactoring SourcePicker's internals, we render it
  // with a key tied to initialMode so it remounts fresh, and we
  // handle the 'back' from sub-views to go back to our list.
  //
  // Actually, the simplest approach: use a wrapper that has the same
  // shape as SourcePicker but starts in the desired mode.

  return (
    <SourcePicker
      key={initialMode}
      currentDocumentId={currentDocumentId}
      onSelect={onSelect}
      onClose={onClose}
      initialMode={initialMode}
      onBack={onBack}
    />
  )
}
