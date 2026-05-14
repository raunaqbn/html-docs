'use client'

import { useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { FilePlus2, Upload, Link2, Loader2 } from 'lucide-react'
import { ImportDialog } from '@/components/import-dialog'
import { createBlankDocument } from '@/lib/actions/documents'

/**
 * Top-of-dashboard hero. Three primary creation paths front and center:
 *   • Convert from link — same dialog, just opened in link mode for the
 *     "I have a Google Doc / Slides / web URL" flow.
 *   • Import document — file / paste via the existing ImportDialog.
 *   • Create blank — Notion-style empty page, instant nav.
 *
 * Pulls these CTAs out of the cramped toolbar in DocumentsList so they
 * read as the primary action on the page rather than a secondary
 * affordance hanging off the search input.
 */
export function HeroSection() {
  const router = useRouter()
  const [creatingBlank, setCreatingBlank] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [importMode, setImportMode] = useState<'link' | 'upload' | 'paste'>('link')

  async function handleCreateBlank() {
    if (creatingBlank) return
    setCreatingBlank(true)
    try {
      const doc = await createBlankDocument()
      // Open the editor in a new tab so the dashboard stays put.
      // Drive-style: create from the index, edit elsewhere.
      window.open(`/documents/${doc.id}`, '_blank', 'noopener')
      // Refresh the dashboard so the new doc appears in the list
      // when the user comes back to this tab.
      router.refresh()
    } catch (error) {
      console.error('[v0] Create blank doc error:', error)
      toast.error('Could not create page. Please try again.')
    } finally {
      setCreatingBlank(false)
    }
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

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <HeroCard
            icon={<Link2 className="size-5" />}
            title="Import Google Doc"
            description="Paste a Google Doc, Slides, or web URL."
            primary
            onClick={() => {
              setImportMode('link')
              setImportOpen(true)
            }}
          />
          <HeroCard
            icon={<Upload className="size-5" />}
            title="Import document"
            description="Drop .html or paste text, images, or markup."
            onClick={() => {
              setImportMode('paste')
              setImportOpen(true)
            }}
          />
          <HeroCard
            icon={<FilePlus2 className="size-5" />}
            title="Create blank"
            description="Start from an empty Notion-style page."
            onClick={handleCreateBlank}
            loading={creatingBlank}
          />
        </div>

        {/* Single ImportDialog instance — both Import document and Convert
            from link share it. The dialog already handles all three
            modes; the user picks once they're inside. */}
        <ImportDialog
          open={importOpen}
          onOpenChange={setImportOpen}
          onImport={handleImportComplete}
          hideTrigger
          openInNewTab
          initialMode={importMode}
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
  primary,
  loading,
}: {
  icon: ReactNode
  title: string
  description: string
  onClick: () => void
  primary?: boolean
  loading?: boolean
}) {
  return (
    <button
      onClick={onClick}
      disabled={loading}
      className="group flex flex-col items-start gap-2 rounded-xl border border-border bg-card p-5 text-left transition-colors hover:border-accent/50 hover:bg-accent/5 disabled:cursor-not-allowed disabled:opacity-60"
    >
      <div
        className={
          primary
            ? 'size-9 rounded-lg bg-accent/15 text-accent flex items-center justify-center'
            : 'size-9 rounded-lg bg-muted text-muted-foreground flex items-center justify-center transition-colors group-hover:bg-accent/10 group-hover:text-accent'
        }
      >
        {loading ? <Loader2 className="size-5 animate-spin" /> : icon}
      </div>
      <div>
        <div className="text-sm font-semibold">{title}</div>
        <div className="text-xs text-muted-foreground mt-0.5">{description}</div>
      </div>
    </button>
  )
}
