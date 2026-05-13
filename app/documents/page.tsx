import { redirect } from 'next/navigation'
import Link from 'next/link'
import { ArrowRight, FileText } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { getDocuments } from '@/lib/actions/documents'
import { DocumentsList } from '@/components/documents-list'
import { HeroSection } from '@/components/dashboard/hero-section'
import { RecentPages } from '@/components/dashboard/recent-pages'
import { UserMenu } from '@/components/user-menu'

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
      <header className="border-b" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto max-w-6xl px-8 py-4 flex items-center justify-between">
          <Link href="/documents" className="flex items-center gap-2">
            <FileText className="size-5 text-accent" />
            <span className="font-semibold">HTML Docs</span>
          </Link>
          <nav className="flex items-center gap-4">
            <Link
              href="/learn"
              className="rounded-md px-2.5 py-1.5 text-sm font-medium text-accent transition-colors hover:bg-accent/10 hover:text-accent-deep"
            >
              Learn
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
            Tips & shortcuts <ArrowRight className="size-3.5" />
          </Link>
        </div>
      </section>

      <HeroSection />

      {showRecent && <RecentPages documents={documents} />}

      <section className="mx-auto max-w-6xl px-8 py-10 border-t" style={{ borderColor: 'var(--border)' }}>
        <DocumentsList initialDocuments={documents} />
      </section>
    </main>
  )
}
