import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { FileText } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { getDocuments, getSharedWithMeDocuments } from '@/lib/actions/documents'
import { DocumentsList } from '@/components/documents-list'
import { SharedDocumentsList } from '@/components/shared-documents-list'
import { HeroSection } from '@/components/dashboard/hero-section'
import { DashboardSidebar } from '@/components/dashboard/sidebar'
import { PublishedSitesList } from '@/components/dashboard/published-sites'
import { UserMenu } from '@/components/user-menu'
import { MobileNav } from '@/components/mobile-nav'
import { NotificationBell } from '@/components/notification-bell'

export const metadata = {
  title: 'My Pages',
  description: 'Manage your HTML pages',
}

interface PageProps {
  searchParams: Promise<{ tab?: string }>
}

/**
 * Dashboard / home page. Now uses a sidebar layout:
 *   - Left sidebar: nav tabs (All Pages, Published Sites)
 *   - Right content: selected view
 *
 * The ?tab= search param drives which view is shown. Defaults to "all".
 */
export default async function DocumentsPage({ searchParams }: PageProps) {
  // Run auth check and data fetches in parallel instead of sequentially.
  // Middleware already refreshed the session, so getUser() here is just
  // reading the cookie — but it still makes a Supabase API call. Running
  // it in parallel with the document queries saves ~200ms of waterfall.
  const supabase = await createClient()
  const [{ data: { user } }, documents, sharedDocuments, params] = await Promise.all([
    supabase.auth.getUser(),
    getDocuments(),
    getSharedWithMeDocuments(),
    searchParams,
  ])

  if (!user) {
    redirect('/')
  }

  const activeTab = params.tab || 'all'

  const publishedDocuments = documents.filter(
    (doc) => doc.published_slug && doc.published_at
  )

  return (
    <main className="min-h-screen bg-background flex flex-col">
      <header className="sticky top-0 z-40 border-b bg-background/95 shadow-sm backdrop-blur supports-[backdrop-filter]:bg-background/85" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto max-w-full px-4 sm:px-8 py-3 sm:py-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <MobileNav />
            <Link href="/documents" className="flex items-center gap-2 min-w-0">
              <FileText className="size-5 text-accent shrink-0" />
              <span className="font-semibold truncate">HTML Docs</span>
            </Link>
          </div>
          <nav className="flex items-center gap-1 sm:gap-4 shrink-0">
            <Link
              href="/create"
              className="hidden sm:inline-flex rounded-md px-2.5 py-1.5 text-sm font-medium text-accent transition-colors hover:bg-accent/10 hover:text-accent-deep"
            >
              Create
            </Link>
            <Link
              href="/convert"
              className="hidden sm:inline-flex rounded-md px-2.5 py-1.5 text-sm font-medium text-accent transition-colors hover:bg-accent/10 hover:text-accent-deep"
            >
              Convert
            </Link>
            <Link
              href="/artifacts"
              className="hidden sm:inline-flex rounded-md px-2.5 py-1.5 text-sm font-medium text-accent transition-colors hover:bg-accent/10 hover:text-accent-deep"
            >
              Artifacts
            </Link>
            <Link
              href="/developers"
              className="hidden sm:inline-flex rounded-md px-2.5 py-1.5 text-sm font-medium text-accent transition-colors hover:bg-accent/10 hover:text-accent-deep"
            >
              Developers
            </Link>
            <NotificationBell />
            <UserMenu />
          </nav>
        </div>
      </header>

      <div className="flex flex-1 min-h-0">
        {/* Sidebar — wrapping in Suspense because it reads useSearchParams */}
        <Suspense fallback={null}>
          <DashboardSidebar
            counts={{
              all: documents.length,
              published: publishedDocuments.length,
            }}
          />
        </Suspense>

        {/* Main content area — scrolls independently */}
        <div className="flex-1 overflow-y-auto">
          {activeTab === 'published' ? (
            <section className="mx-auto max-w-6xl px-6 sm:px-8 py-8">
              <PublishedSitesList sites={publishedDocuments} />
            </section>
          ) : (
            <>
              <HeroSection />

              <section className="mx-auto max-w-6xl px-6 sm:px-8 py-10 border-t" style={{ borderColor: 'var(--border)' }}>
                <DocumentsList initialDocuments={documents} />
              </section>

              {sharedDocuments.length > 0 && (
                <section className="mx-auto max-w-6xl px-6 sm:px-8 py-10 border-t" style={{ borderColor: 'var(--border)' }}>
                  <SharedDocumentsList initialDocuments={sharedDocuments} />
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </main>
  )
}
