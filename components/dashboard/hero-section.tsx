'use client'

import { useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  FilePlus2,
  Loader2,
  Download,
  PencilLine,
  FileText,
  Globe,
  FileCode2,
  Sparkles,
  ChevronDown,
} from 'lucide-react'
import { ImportDialog } from '@/components/import-dialog'
import { GenerateAiDialog } from '@/components/generate-ai-dialog'
import { createBlankDocument } from '@/lib/actions/documents'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

/**
 * Top-of-dashboard hero. Two primary creation paths: Import and Create.
 * Each card opens a dropdown that fans out to its sub-options:
 *   • Import → Google Doc, web URL, or .html file
 *   • Create → blank page or generate with AI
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
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <HeroCard
                icon={<Download className="size-5" />}
                title="Import"
                description="Bring in a Google Doc, web page, or .html file."
                primary
                chevron
              />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-72">
              <DropdownMenuItem onSelect={() => openImport('link')} className="items-start gap-3 py-2.5">
                <FileText className="size-4 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium">From Google Doc</div>
                  <div className="text-xs text-muted-foreground leading-snug">Paste a Google Doc or Slides link.</div>
                </div>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => openImport('link')} className="items-start gap-3 py-2.5">
                <Globe className="size-4 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium">From a web URL</div>
                  <div className="text-xs text-muted-foreground leading-snug">Import any public web page.</div>
                </div>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => openImport('upload')} className="items-start gap-3 py-2.5">
                <FileCode2 className="size-4 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium">Drop an .html file</div>
                  <div className="text-xs text-muted-foreground leading-snug">Upload an existing HTML document.</div>
                </div>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <HeroCard
                icon={<PencilLine className="size-5" />}
                title="Create"
                description="Start a blank page or let AI draft one for you."
                chevron
                loading={creatingBlank}
              />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-72">
              <DropdownMenuItem onSelect={handleCreateBlank} className="items-start gap-3 py-2.5">
                <FilePlus2 className="size-4 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium">Start from empty page</div>
                  <div className="text-xs text-muted-foreground leading-snug">Open a fresh, blank document.</div>
                </div>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setGenerateOpen(true)} className="items-start gap-3 py-2.5">
                <Sparkles className="size-4 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium">Generate using AI</div>
                  <div className="text-xs text-muted-foreground leading-snug">Describe what you want and let AI write the first draft.</div>
                </div>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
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

const HeroCard = ({
  ref,
  icon,
  title,
  description,
  onClick,
  primary,
  loading,
  chevron,
  ...rest
}: {
  ref?: React.Ref<HTMLButtonElement>
  icon: ReactNode
  title: string
  description: string
  onClick?: () => void
  primary?: boolean
  loading?: boolean
  chevron?: boolean
} & React.ButtonHTMLAttributes<HTMLButtonElement>) => {
  return (
    <button
      ref={ref}
      onClick={onClick}
      disabled={loading}
      className="group flex w-full items-start gap-4 rounded-xl border border-border bg-card p-5 text-left transition-colors hover:border-accent/50 hover:bg-accent/5 disabled:cursor-not-allowed disabled:opacity-60"
      {...rest}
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
        <div className="flex items-center justify-between gap-2">
          <div className="text-sm font-semibold">{title}</div>
          {chevron ? (
            <ChevronDown className="size-4 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" />
          ) : null}
        </div>
        <div className="text-xs text-muted-foreground mt-0.5">{description}</div>
      </div>
    </button>
  )
}
