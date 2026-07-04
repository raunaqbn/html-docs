'use client'

import { useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  FilePlus2,
  Loader2,
  Download,
  Sparkles,
  Code2,
} from 'lucide-react'
import { ImportDialog } from '@/components/import-dialog'
import { ArtifactImportDialog } from '@/components/artifact-import-dialog'
import { GenerateAiDialog } from '@/components/generate-ai-dialog'
import { createBlankDocument } from '@/lib/actions/documents'

export function HeroSection() {
  const router = useRouter()
  const [creatingBlank, setCreatingBlank] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [artifactOpen, setArtifactOpen] = useState(false)
  const [generateOpen, setGenerateOpen] = useState(false)

  async function handleCreateBlank() {
    if (creatingBlank) return
    setCreatingBlank(true)
    try {
      const doc = await createBlankDocument()
      window.open(`/documents/${doc.id}`, '_blank', 'noopener')
      router.refresh()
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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* Top row: primary actions */}
          <HeroCard
            icon={<Sparkles className="size-5" />}
            title="Generate using AI"
            description="Describe what you want and Docsmith drafts the artifact."
            onClick={() => setGenerateOpen(true)}
          />
          <HeroCard
            icon={<Code2 className="size-5" />}
            title="Import an artifact"
            description="Paste or upload HTML from Claude, ChatGPT, or any AI tool."
            onClick={() => setArtifactOpen(true)}
          />
          {/* Bottom row: secondary actions */}
          <HeroCard
            icon={<Download className="size-5" />}
            title="Import an existing doc"
            description="Bring in a Google Doc, web page, or any HTML artifact."
            onClick={() => setImportOpen(true)}
          />
          <HeroCard
            icon={<FilePlus2 className="size-5" />}
            title="Start from an empty page"
            description="Begin with a blank document and shape it yourself."
            onClick={handleCreateBlank}
            loading={creatingBlank}
          />
        </div>

        <ImportDialog
          open={importOpen}
          onOpenChange={setImportOpen}
          onImport={() => router.refresh()}
          hideTrigger
          openInNewTab
          initialMode="link"
        />
        <ArtifactImportDialog
          open={artifactOpen}
          onOpenChange={setArtifactOpen}
          onImport={() => router.refresh()}
          openInNewTab
        />
        <GenerateAiDialog
          open={generateOpen}
          onOpenChange={setGenerateOpen}
          onGenerated={() => router.refresh()}
          openInNewTab
        />
      </div>
    </section>
  )
}

function HeroCard({
  icon,
  title,
  description,
  onClick,
  loading,
}: {
  icon: ReactNode
  title: string
  description: string
  onClick?: () => void
  loading?: boolean
}) {
  return (
    <button
      onClick={onClick}
      disabled={loading}
      className="group flex w-full items-start gap-4 rounded-xl border border-border bg-card px-5 py-5 text-left transition-all hover:border-accent/50 hover:bg-accent/5 hover:shadow-md disabled:cursor-not-allowed disabled:opacity-60"
    >
      <div className="size-10 rounded-lg bg-muted text-muted-foreground flex items-center justify-center transition-colors group-hover:bg-accent/10 group-hover:text-accent shrink-0">
        {loading ? <Loader2 className="size-5 animate-spin" /> : icon}
      </div>
      <div className="flex-1 min-w-0">
        <div className="text-sm font-semibold">{title}</div>
        <div className="text-[13px] text-muted-foreground mt-0.5 leading-snug">{description}</div>
      </div>
    </button>
  )
}
