import { redirect } from 'next/navigation'
import Link from 'next/link'
import type React from 'react'
import { ArrowRight, FileText, Globe2, MessageSquare, Sparkles, Users } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { getDocuments } from '@/lib/actions/documents'
import { DocumentsList } from '@/components/documents-list'
import { HeroSection } from '@/components/dashboard/hero-section'
import { RecentPages } from '@/components/dashboard/recent-pages'
import { UserMenu } from '@/components/user-menu'
import { getDemoDocUrl, type DemoTip } from '@/lib/share-url'

export const metadata = {
  title: 'My Pages',
  description: 'Manage your HTML pages',
}

/**
 * Dashboard / home page. Sectioned layout, top to bottom:
 *   1. Site header (brand + user menu)
 *   2. Page heading ("My Pages" + count)
 *   3. Hero — three primary creation CTAs
 *   4. Tips & tricks — feature-discovery grid
 *   5. Recent — last 3 pages (hidden when total < 4 to avoid
 *      duplicating the All Pages list right below)
 *   6. All pages — the full list with search + filter
 *
 * One getDocuments() call powers Recent + All; sections are pure UI.
 */
export default async function DocumentsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    redirect('/')
  }

  const documents = await getDocuments()
  const showRecent = documents.length >= 4

  return (
    <main className="min-h-screen bg-background">
      <header className="sticky top-0 z-40 border-b bg-background/95 shadow-sm backdrop-blur supports-[backdrop-filter]:bg-background/85" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto max-w-6xl px-4 sm:px-8 py-3 sm:py-4 flex items-center justify-between gap-2">
          <Link href="/documents" className="flex items-center gap-2 min-w-0">
            <FileText className="size-5 text-accent shrink-0" />
            <span className="font-semibold truncate">HTML Docs</span>
          </Link>
          <nav className="flex items-center gap-1 sm:gap-4 shrink-0">
            <Link
              href="/learn"
              className="rounded-md px-2 sm:px-2.5 py-1.5 text-sm font-medium text-accent transition-colors hover:bg-accent/10 hover:text-accent-deep"
            >
              Guide
            </Link>
            <UserMenu />
          </nav>
        </div>
      </header>

      <section className="border-b" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto max-w-6xl px-8 py-10 flex items-end justify-between gap-4 flex-wrap">
          <div>
            <h1 className="font-serif text-3xl md:text-4xl font-semibold tracking-tight leading-[1.1]">
              Library
            </h1>
            <p className="text-sm text-muted-foreground mt-2">
              {documents.length} page{documents.length !== 1 ? 's' : ''}
            </p>
          </div>
          <Link
            href="/learn"
            className="text-sm font-medium text-accent hover:text-accent-deep transition-colors inline-flex items-center gap-1"
          >
            Feature guide <ArrowRight className="size-3.5" />
          </Link>
        </div>
      </section>

      <HeroSection />

      <section className="border-t" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto max-w-6xl px-8 py-8">
          <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
            <p className="text-sm text-muted-foreground">
              <span className="font-medium text-foreground">Tour the features.</span>{' '}
              Open the demo doc with the right panel already highlighted.
            </p>
            <Link
              href="/learn"
              className="text-xs font-medium text-accent hover:text-accent-deep inline-flex items-center gap-1"
            >
              Open guide <ArrowRight className="size-3" />
            </Link>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <FeatureTourCard tip="slash" title="Slash commands" icon={<Sparkles className="size-4" />} />
            <FeatureTourCard tip="comments" title="Inline comments" icon={<MessageSquare className="size-4" />} />
            <FeatureTourCard tip="collab" title="Live collaboration" icon={<Users className="size-4" />} />
            <FeatureTourCard tip="publish" title="Publish a page" icon={<Globe2 className="size-4" />} />
          </div>
        </div>
      </section>

      {showRecent && <RecentPages documents={documents} />}

      <section className="mx-auto max-w-6xl px-8 py-10 border-t" style={{ borderColor: 'var(--border)' }}>
        <DocumentsList initialDocuments={documents} />
      </section>
    </main>
  )
}

function FeatureTourCard({
  tip,
  title,
  icon,
}: {
  tip: DemoTip
  title: string
  icon: React.ReactNode
}) {
  return (
    <a
      href={getDemoDocUrl(tip)}
      target="_blank"
      rel="noopener noreferrer"
      className="group flex items-center gap-2 px-3 py-2.5 rounded-lg border border-border bg-card hover:bg-muted/40 hover:border-border/80 transition-colors"
    >
      <span className="size-7 rounded-md bg-accent/10 text-accent flex items-center justify-center flex-shrink-0">
        {icon}
      </span>
      <span className="text-sm font-medium truncate flex-1">{title}</span>
      <ArrowRight className="size-3 text-muted-foreground group-hover:text-accent group-hover:translate-x-0.5 transition-all" />
    </a>
  )
}
