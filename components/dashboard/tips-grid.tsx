'use client'

import { useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  ArrowRight,
  Globe,
  Link2,
  Loader2,
  Slash,
  Users,
} from 'lucide-react'
import { ImportDialog } from '@/components/import-dialog'
import { createBlankDocument } from '@/lib/actions/documents'
import type { Document } from '@/lib/types'

interface TipsGridProps {
  /**
   * The user's docs (newest-first). Used so the "Publish your page"
   * tip can deep-link into a doc the user already has, instead of
   * forcing them to create one first.
   */
  documents: Document[]
}

/**
 * Feature-discovery cards. Pure inline content (no DB, no markdown
 * loader) — each card highlights one thing the product does well and
 * either offers a one-click CTA or just informs.
 *
 * Picked tips:
 *   1. Slash commands — the editor's superpower; many users miss it.
 *   2. Publish — the new hosting story.
 *   3. Real-time collab — the "with others" angle.
 *   4. Link-to-page — the AI-conversion path users don't realize exists.
 */
export function TipsGrid({ documents }: TipsGridProps) {
  const router = useRouter()
  const [creating, setCreating] = useState(false)
  const [importOpen, setImportOpen] = useState(false)

  // Most-recent doc the user has — used for both publish and collab
  // CTAs as the deep-link target. Falls back to creating a new doc
  // if the user has none.
  const targetDoc = documents[0] ?? null

  async function createAndOpen(query?: string) {
    if (creating) return
    setCreating(true)
    try {
      const doc = await createBlankDocument()
      router.push(`/documents/${doc.id}${query ?? ''}`)
    } catch (error) {
      console.error('[v0] Tip create error:', error)
      toast.error('Could not create page. Please try again.')
      setCreating(false)
    }
  }

  function handleSlashTip() {
    if (creating) return
    createAndOpen()
  }

  function handlePublishTip() {
    if (targetDoc) {
      router.push(`/documents/${targetDoc.id}?publish=1`)
    } else {
      createAndOpen('?publish=1')
    }
  }

  function handleCollabTip() {
    if (targetDoc) {
      router.push(`/documents/${targetDoc.id}?share=1`)
    } else {
      createAndOpen('?share=1')
    }
  }

  function handleConvertTip() {
    setImportOpen(true)
  }

  return (
    <section className="mx-auto max-w-6xl px-8 py-10">
      <p className="eyebrow mb-2">Make the most of it</p>
      <h2 className="font-serif text-2xl md:text-3xl font-semibold tracking-tight leading-[1.1] mb-6">
        Tips & tricks
      </h2>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <TipCard
          icon={<Slash className="size-5" />}
          title="Slash commands"
          body="Type / inside any block to insert headings, lists, images, and more — like Notion."
          ctaLabel={creating ? 'Creating…' : 'Create a blank page'}
          ctaIcon={creating ? <Loader2 className="size-3.5 animate-spin" /> : <ArrowRight className="size-3.5" />}
          onClick={handleSlashTip}
          disabled={creating}
        />
        <TipCard
          icon={<Globe className="size-5" />}
          title="Publish your page"
          body="Pick a memorable URL like /site/your-name and ship your page like a static site."
          ctaLabel={targetDoc ? 'Open the publish flow' : 'Create & publish'}
          ctaIcon={<ArrowRight className="size-3.5" />}
          onClick={handlePublishTip}
        />
        <TipCard
          icon={<Users className="size-5" />}
          title="Collaborate live"
          body="Share with anyone for real-time edits, cursors, and inline comments — no account required to view."
          ctaLabel={targetDoc ? 'Open share dialog' : 'Create & share'}
          ctaIcon={<ArrowRight className="size-3.5" />}
          onClick={handleCollabTip}
        />
        <TipCard
          icon={<Link2 className="size-5" />}
          title="Convert from a link"
          body="Paste any Google Doc, Slides deck, or web page and AI cleans it into an editable page."
          ctaLabel="Paste a link"
          ctaIcon={<ArrowRight className="size-3.5" />}
          onClick={handleConvertTip}
        />
      </div>

      <ImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        onImport={() => router.refresh()}
        hideTrigger
      />
    </section>
  )
}

function TipCard({
  icon,
  title,
  body,
  ctaLabel,
  ctaIcon,
  onClick,
  disabled,
}: {
  icon: ReactNode
  title: string
  body: string
  ctaLabel: string
  ctaIcon: ReactNode
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="group flex flex-col items-start gap-3 p-5 rounded-xl border border-border bg-card hover:bg-muted/40 hover:border-border/80 transition-colors text-left disabled:opacity-60 disabled:cursor-not-allowed"
    >
      <div className="size-9 rounded-lg bg-accent/10 text-accent flex items-center justify-center">
        {icon}
      </div>
      <div className="flex-1 min-h-[80px]">
        <div className="text-sm font-semibold mb-1">{title}</div>
        <div className="text-xs text-muted-foreground leading-relaxed">{body}</div>
      </div>
      <div className="flex items-center gap-1.5 text-xs text-accent font-medium pt-1 group-hover:gap-2 transition-all">
        {ctaLabel}
        {ctaIcon}
      </div>
    </button>
  )
}
