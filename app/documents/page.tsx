import { redirect } from 'next/navigation'
import Link from 'next/link'
import { FileText } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { getDocuments, getSharedWithMeDocuments } from '@/lib/actions/documents'
import { DocumentsList } from '@/components/documents-list'
import { SharedDocumentsList } from '@/components/shared-documents-list'
import { HeroSection } from '@/components/dashboard/hero-section'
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
 *   4. Recent — last 3 pages (hidden when total < 4 to avoid
 *      duplicating the All Pages list right below)
 *   5. All pages — the full list with search + filter
 *
 * One getDocuments() call powers Recent + All; sections are pure UI.
 */
export default async function DocumentsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    redirect('/')
  }

  const [documents, sharedDocuments] = await Promise.all([
    getDocuments(),
    getSharedWithMeDocuments(),
  ])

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
              For humans
            </Link>
            <Link
              href="/agents"
              className="rounded-md px-2 sm:px-2.5 py-1.5 text-sm font-medium text-accent transition-colors hover:bg-accent/10 hover:text-accent-deep"
            >
              For agents
            </Link>
            <Link
              href="/developers"
              className="rounded-md px-2 sm:px-2.5 py-1.5 text-sm font-medium text-accent transition-colors hover:bg-accent/10 hover:text-accent-deep"
            >
              Developers
            </Link>
            <UserMenu />
          </nav>
        </div>
      </header>

      <HeroSection />

      <section className="mx-auto max-w-6xl px-8 py-10 border-t" style={{ borderColor: 'var(--border)' }}>
        <DocumentsList initialDocuments={documents} />
      </section>

      {sharedDocuments.length > 0 && (
        <section className="mx-auto max-w-6xl px-8 py-10 border-t" style={{ borderColor: 'var(--border)' }}>
          <SharedDocumentsList initialDocuments={sharedDocuments} />
        </section>
      )}
    </main>
  )
}
