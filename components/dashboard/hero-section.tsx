'use client'

import { useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  Loader2,
  PackageOpen,
  Plus,
} from 'lucide-react'
import { ArtifactImportDialog } from '@/components/artifact-import-dialog'
import { CanvasStylePicker } from '@/components/dashboard/canvas-style-picker'
import { createBlankDocument } from '@/lib/actions/documents'
import { openDocumentAfterAsync } from '@/lib/open-document'
import { setLastCanvasStyle, type CanvasStyle } from '@/lib/canvas-style'

export function HeroSection({ folderId, workspaceId }: { folderId?: string | null; workspaceId?: string | null }) {
  const router = useRouter()
  const [creatingBlank, setCreatingBlank] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [artifactOpen, setArtifactOpen] = useState(false)

  async function handleCreateBlank(style: CanvasStyle) {
    if (creatingBlank) return
    setCreatingBlank(true)
    setLastCanvasStyle(style)
    try {
      const doc = await createBlankDocument(undefined, style, folderId, workspaceId)
      setPickerOpen(false)
      const opened = openDocumentAfterAsync(router, `/documents/${doc.id}`, true)
      if (opened === 'new-tab') router.refresh()
    } catch (error) {
      console.error('[v0] Create blank doc error:', error)
      toast.error('Could not create page. Please try again.')
    } finally {
      setCreatingBlank(false)
    }
  }

  return (
    <section className="border-b" style={{ borderColor: 'var(--border)' }}>
      <div className="mx-auto max-w-6xl px-8 py-10">
        <p className="eyebrow mb-6">Start something new</p>

        <div className="grid max-w-2xl grid-cols-1 gap-3 sm:grid-cols-2">
          <HeroCard
            icon={<PackageOpen className="size-4" />}
            title="Import artifact"
            caption="HTML · Markdown · PDF · MP3 · MP4"
            onClick={() => setArtifactOpen(true)}
          />
          <CanvasStylePicker
            open={pickerOpen}
            onOpenChange={setPickerOpen}
            onSelect={handleCreateBlank}
            disabled={creatingBlank}
          >
            <HeroCard
              icon={<Plus className="size-4" />}
              title="Blank document"
              caption="start with an empty canvas"
              onClick={() => setPickerOpen(true)}
              loading={creatingBlank}
            />
          </CanvasStylePicker>
        </div>

        <ArtifactImportDialog
          open={artifactOpen}
          onOpenChange={setArtifactOpen}
          onImport={() => router.refresh()}
          openInNewTab
          folderId={folderId}
          workspaceId={workspaceId}
        />
      </div>
    </section>
  )
}

function HeroCard({
  icon,
  title,
  caption,
  onClick,
  loading,
}: {
  icon: ReactNode
  title: string
  caption: string
  onClick?: () => void
  loading?: boolean
}) {
  return (
    <button
      onClick={onClick}
      disabled={loading}
      className="group flex flex-col items-start gap-2 rounded-xl border border-border bg-card p-4 text-left transition-colors hover:border-accent/40 disabled:cursor-not-allowed disabled:opacity-60"
    >
      <div className="text-foreground">
        {loading ? <Loader2 className="size-4 animate-spin" /> : icon}
      </div>
      <div className="text-sm font-semibold">{title}</div>
      <div className="font-mono text-xs text-muted-foreground">{caption}</div>
    </button>
  )
}
