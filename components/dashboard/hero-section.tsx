'use client'

import { useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  Loader2,
  Download,
  Sparkles,
  Code2,
  Plus,
} from 'lucide-react'
import { ImportDialog } from '@/components/import-dialog'
import { ArtifactImportDialog } from '@/components/artifact-import-dialog'
import { GenerateAiDialog } from '@/components/generate-ai-dialog'
import { CanvasStylePicker } from '@/components/dashboard/canvas-style-picker'
import { createBlankDocument } from '@/lib/actions/documents'
import { openDocumentAfterAsync } from '@/lib/open-document'
import { setLastCanvasStyle, type CanvasStyle } from '@/lib/canvas-style'

export function HeroSection({ folderId, workspaceId }: { folderId?: string | null; workspaceId?: string | null }) {
  const router = useRouter()
  const [creatingBlank, setCreatingBlank] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [artifactOpen, setArtifactOpen] = useState(false)
  const [generateOpen, setGenerateOpen] = useState(false)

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

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <CanvasStylePicker
            open={pickerOpen}
            onOpenChange={setPickerOpen}
            onSelect={handleCreateBlank}
            disabled={creatingBlank}
          >
            <HeroCard
              icon={<Plus className="size-4" />}
              title="Empty page"
              caption="start from scratch"
              onClick={() => setPickerOpen(true)}
              loading={creatingBlank}
            />
          </CanvasStylePicker>
          <HeroCard
            icon={<Sparkles className="size-4" />}
            title="Generate with AI"
            caption="docsmith drafts it"
            onClick={() => setGenerateOpen(true)}
          />
          <HeroCard
            icon={<Download className="size-4" />}
            title="Import a doc"
            caption="gdocs · html · md"
            onClick={() => setImportOpen(true)}
          />
          <HeroCard
            icon={<Code2 className="size-4" />}
            title="Import an artifact"
            caption="from claude / chatgpt"
            onClick={() => setArtifactOpen(true)}
          />
        </div>

        <ImportDialog
          open={importOpen}
          onOpenChange={setImportOpen}
          onImport={() => router.refresh()}
          hideTrigger
          openInNewTab
          initialMode="link"
          folderId={folderId}
          workspaceId={workspaceId}
        />
        <ArtifactImportDialog
          open={artifactOpen}
          onOpenChange={setArtifactOpen}
          onImport={() => router.refresh()}
          openInNewTab
          folderId={folderId}
          workspaceId={workspaceId}
        />
        <GenerateAiDialog
          open={generateOpen}
          onOpenChange={setGenerateOpen}
          onGenerated={() => router.refresh()}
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
      <div className="font-mono text-[11px] text-muted-foreground">{caption}</div>
    </button>
  )
}
