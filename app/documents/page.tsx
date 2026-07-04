import { Suspense } from 'react'
import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import { Folder as FolderIcon } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { getSharedWithMeDocuments, getPublishedDocuments } from '@/lib/actions/documents'
import {
  getRootItems,
  getFolderContents,
  getBreadcrumb,
  getSharedWithMeFolders,
} from '@/lib/actions/folders'
import { DocumentsList } from '@/components/documents-list'
import { PublishedSitesList } from '@/components/dashboard/published-sites'
import { SharedDocumentsList } from '@/components/shared-documents-list'
import { HeroSection } from '@/components/dashboard/hero-section'
import { DashboardSidebar } from '@/components/dashboard/sidebar'
import { FolderBrowser } from '@/components/folders/folder-browser'
import { AppNav } from '@/components/app-nav'

export const metadata = {
  title: 'My Documents',
  description: 'Organize and manage your HTML documents',
}

interface PageProps {
  searchParams: Promise<{ tab?: string; folder?: string }>
}

/**
 * Drive-style dashboard.
 *   - `?folder=<id>` → that folder: breadcrumb + subfolders + its documents.
 *   - `?tab=shared` → folders + files shared with the user.
 *   - `?tab=published` → the user's published sites.
 *   - no param (root) → hero + root folders + root documents.
 */
export default async function DocumentsPage({ searchParams }: PageProps) {
  const supabase = await createClient()
  const [{ data: { user } }, params] = await Promise.all([
    supabase.auth.getUser(),
    searchParams,
  ])

  if (!user) {
    redirect('/')
  }

  const folderId = params.folder || null

  // ── In a folder ────────────────────────────────────────────────
  if (folderId) {
    const [contents, breadcrumb] = await Promise.all([
      getFolderContents(folderId),
      getBreadcrumb(folderId),
    ])
    if (!contents) {
      notFound()
    }
    return (
      <main className="min-h-screen bg-background flex flex-col">
        <AppNav active="documents" />
        <div className="flex flex-1 min-h-0">
          <Suspense fallback={null}>
            <DashboardSidebar counts={{ all: 0, shared: 0, published: 0 }} />
          </Suspense>
          <div className="flex-1 overflow-y-auto">
            <section className="mx-auto max-w-6xl px-6 sm:px-8 py-8 space-y-8">
              <FolderBrowser
                breadcrumb={breadcrumb}
                currentFolderId={folderId}
                currentFolderTitle={contents.folder.title}
                subfolders={contents.subfolders}
              />
              <DocumentsList initialDocuments={contents.documents} enableMove />
            </section>
          </div>
        </div>
      </main>
    )
  }

  // ── Root ───────────────────────────────────────────────────────
  const tab = params.tab === 'shared' || params.tab === 'published' ? params.tab : 'all'
  const [root, sharedDocuments, sharedFolders, publishedDocuments] = await Promise.all([
    getRootItems(),
    getSharedWithMeDocuments(),
    getSharedWithMeFolders(),
    getPublishedDocuments(),
  ])
  const counts = {
    all: root.documents.length,
    shared: sharedFolders.length + sharedDocuments.length,
    published: publishedDocuments.length,
  }

  return (
    <main className="min-h-screen bg-background flex flex-col">
      <AppNav active="documents" />

      <div className="flex flex-1 min-h-0">
        <Suspense fallback={null}>
          <DashboardSidebar counts={counts} />
        </Suspense>

        <div className="flex-1 overflow-y-auto">
          {tab === 'shared' ? (
            /* ── Shared with me: folders + files shared by others ── */
            <section className="mx-auto max-w-6xl px-6 sm:px-8 py-8 space-y-6">
              {sharedFolders.length > 0 && (
                <div className="space-y-3">
                  <h2 className="text-lg font-semibold">Folders shared with me</h2>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                    {sharedFolders.map((folder) => (
                      <Link
                        key={folder.id}
                        href={`/documents?folder=${folder.id}`}
                        className="flex items-center gap-3 rounded-xl border border-border bg-card px-3 py-3 transition-colors hover:bg-muted/40"
                      >
                        <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent/10">
                          <FolderIcon className="size-5 text-accent" />
                        </div>
                        <span className="min-w-0 flex-1 truncate text-sm font-medium">
                          {folder.title}
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
              {sharedDocuments.length > 0 && (
                <SharedDocumentsList initialDocuments={sharedDocuments} />
              )}
              {sharedFolders.length === 0 && sharedDocuments.length === 0 && (
                <div className="rounded-xl border border-border bg-card px-6 py-16 text-center">
                  <h2 className="text-lg font-semibold">Nothing shared with you yet</h2>
                  <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
                    Files and folders that teammates share with you will show up here.
                  </p>
                </div>
              )}
            </section>
          ) : tab === 'published' ? (
            /* ── Published sites: everything live at /site/<slug> ── */
            <section className="mx-auto max-w-6xl px-6 sm:px-8 py-8">
              <PublishedSitesList sites={publishedDocuments} />
            </section>
          ) : (
            <>
              <HeroSection />

              <section className="mx-auto max-w-6xl px-6 sm:px-8 py-8 border-t space-y-8" style={{ borderColor: 'var(--border)' }}>
                <FolderBrowser
                  breadcrumb={[]}
                  currentFolderId={null}
                  subfolders={root.folders}
                />
                <DocumentsList initialDocuments={root.documents} enableMove />
              </section>
            </>
          )}
        </div>
      </div>
    </main>
  )
}
