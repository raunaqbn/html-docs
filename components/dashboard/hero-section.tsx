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
import { GenerateAiDialog } from '@/components/generate-ai-dialog'
import { createBlankDocument } from '@/lib/actions/documents'

export function HeroSection() {
  const router = useRouter()
  const [creatingBlank, setCreatingBlank] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [artifactImportOpen, setArtifactImportOpen] = useState(false)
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

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <HeroCard
            icon={<Sparkles className="size-6" />}
            title="Generate using AI"
            description="Describe what you want and let AI write the first draft."
            onClick={() => setGenerateOpen(true)}
          />
          <HeroCard
            icon={<Code2 className="size-6" />}
            title="Import an artifact"
            description="Paste HTML from Claude, ChatGPT, or any AI tool."
            onClick={() => setArtifactImportOpen(true)}
          />
          <HeroCard
            icon={<Download className="size-6" />}
            title="Import an existing doc"
            description="Bring your existing Google doc, web page, or .html file."
            onClick={() => setImportOpen(true)}
          />
          <HeroCard
            icon={<FilePlus2 className="size-6" />}
            title="Start from an empty page"
            description="Start with a blank document and shape it into a polished page."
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
        <ImportDialog
          open={artifactImportOpen}
          onOpenChange={setArtifactImportOpen}
          onImport={() => router.refresh()}
          hideTrigger
          openInNewTab
          initialMode="paste"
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
      className="group flex w-full items-start gap-5 rounded-2xl border border-border bg-card p-6 sm:p-8 text-left transition-all hover:border-accent/50 hover:bg-accent/5 hover:shadow-md disabled:cursor-not-allowed disabled:opacity-60"
    >
      <div className="size-12 rounded-xl bg-muted text-muted-foreground flex items-center justify-center transition-colors group-hover:bg-accent/10 group-hover:text-accent shrink-0">
        {loading ? <Loader2 className="size-6 animate-spin" /> : icon}
      </div>
      <div className="flex-1 min-w-0">
        <div className="text-base font-semibold">{title}</div>
        <div className="text-sm text-muted-foreground mt-1">{description}</div>
      </div>
    </button>
  )
}
