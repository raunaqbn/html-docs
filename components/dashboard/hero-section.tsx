'use client'

import { useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  FilePlus2,
  Upload,
  ChevronDown,
  Loader2,
  FileText,
  Link2,
  FileCode2,
  Sparkles,
} from 'lucide-react'
import { ImportDialog } from '@/components/import-dialog'
import { GenerateAiDialog } from '@/components/generate-ai-dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { createBlankDocument } from '@/lib/actions/documents'

/**
 * Top-of-dashboard hero. Two primary creation paths:
 *   • Import — Google Doc / web URL / .html file, all routed through
 *     ImportDialog with the appropriate mode pre-selected.
 *   • Create — blank Notion-style page or AI-generated draft.
 *
 * Each card opens a dropdown so the sub-options stay one click away
 * without cluttering the hero with five tiles.
 */
export function HeroSection() {
  const router = useRouter()
  const [creatingBlank, setCreatingBlank] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [importMode, setImportMode] = useState<'link' | 'upload' | 'paste'>('link')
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

  function openImport(mode: 'link' | 'upload' | 'paste') {
    setImportMode(mode)
    setImportOpen(true)
  }

  function handleImportComplete() {
    router.refresh()
  }

  return (
    <section className="border-b" style={{ borderColor: 'var(--border)' }}>
      <div className="mx-auto max-w-6xl px-8 py-10">
        <p className="eyebrow mb-2">Start something new</p>
        <h2 className="font-serif text-2xl md:text-3xl font-semibold tracking-tight leading-[1.1] mb-6">
          What do you want to make?
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <HeroCardMenu
            icon={<Upload className="size-5" />}
            title="Import"
            description="Bring in a Google Doc, web page, or HTML file."
            primary
            items={[
              {
                icon: <FileText className="size-4" />,
                label: 'From Google Doc',
                description: 'Paste a Google Doc or Slides link.',
                onSelect: () => openImport('link'),
              },
              {
                icon: <Link2 className="size-4" />,
                label: 'From web URL',
                description: 'Import any public web page.',
                onSelect: () => openImport('link'),
              },
              {
                icon: <FileCode2 className="size-4" />,
                label: 'Drop an .html file',
                description: 'Upload an existing HTML document.',
                onSelect: () => openImport('upload'),
              },
            ]}
          />
          <HeroCardMenu
            icon={<FilePlus2 className="size-5" />}
            title="Create"
            description="Start from a blank page or let AI draft one."
            loading={creatingBlank}
            items={[
              {
                icon: <FilePlus2 className="size-4" />,
                label: 'Start from empty page',
                description: 'A clean Notion-style blank doc.',
                onSelect: handleCreateBlank,
              },
              {
                icon: <Sparkles className="size-4" />,
                label: 'Generate using AI',
                description: 'Describe it and the AI drafts it.',
                onSelect: () => setGenerateOpen(true),
              },
            ]}
          />
        </div>

        <ImportDialog
          open={importOpen}
          onOpenChange={setImportOpen}
          onImport={handleImportComplete}
          hideTrigger
          openInNewTab
          initialMode={importMode}
        />
        <GenerateAiDialog
          open={generateOpen}
          onOpenChange={setGenerateOpen}
          onGenerated={handleImportComplete}
          openInNewTab
        />
      </div>
    </section>
  )
}

type HeroMenuItem = {
  icon: ReactNode
  label: string
  description: string
  onSelect: () => void
}

function HeroCardMenu({
  icon,
  title,
  description,
  items,
  primary,
  loading,
}: {
  icon: ReactNode
  title: string
  description: string
  items: HeroMenuItem[]
  primary?: boolean
  loading?: boolean
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          disabled={loading}
          className="group flex w-full items-center gap-4 rounded-xl border border-border bg-card p-5 text-left transition-colors hover:border-accent/50 hover:bg-accent/5 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <div
            className={
              primary
                ? 'size-9 rounded-lg bg-accent/15 text-accent flex items-center justify-center shrink-0'
                : 'size-9 rounded-lg bg-muted text-muted-foreground flex items-center justify-center transition-colors group-hover:bg-accent/10 group-hover:text-accent shrink-0'
            }
          >
            {loading ? <Loader2 className="size-5 animate-spin" /> : icon}
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-sm font-semibold">{title}</div>
            <div className="text-xs text-muted-foreground mt-0.5">{description}</div>
          </div>
          <ChevronDown className="size-4 text-muted-foreground shrink-0 transition-transform group-data-[state=open]:rotate-180" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72">
        {items.map((item) => (
          <DropdownMenuItem
            key={item.label}
            onSelect={item.onSelect}
            className="flex items-start gap-3 py-2.5"
          >
            <span className="mt-0.5 text-muted-foreground">{item.icon}</span>
            <span className="flex flex-col">
              <span className="text-sm font-medium">{item.label}</span>
              <span className="text-xs text-muted-foreground">{item.description}</span>
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
