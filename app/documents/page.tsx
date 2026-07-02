import { Suspense } from 'react'
import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import { Folder as FolderIcon } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { getSharedWithMeDocuments } from '@/lib/actions/documents'
import {
  getRootItems,
  getFolderContents,
  getBreadcrumb,
  getSharedWithMeFolders,
} from '@/lib/actions/folders'
import { DocumentsList } from '@/components/documents-list'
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
 *   - no param (root) → root folders + root documents + "Shared with me".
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
            <DashboardSidebar counts={{ all: 0, published: 0 }} />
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
  const [root, sharedDocuments, sharedFolders] = await Promise.all([
    getRootItems(),
    getSharedWithMeDocuments(),
    getSharedWithMeFolders(),
  ])

  return (
    <main className="min-h-screen bg-background flex flex-col">
      <AppNav active="documents" />

      <div className="flex flex-1 min-h-0">
        <Suspense fallback={null}>
          <DashboardSidebar
            counts={{ all: root.documents.length, published: 0 }}
          />
        </Suspense>

        <div className="flex-1 overflow-y-auto">
          <HeroSection />

          <section className="mx-auto max-w-6xl px-6 sm:px-8 py-8 border-t space-y-8" style={{ borderColor: 'var(--border)' }}>
            <FolderBrowser
              breadcrumb={[]}
              currentFolderId={null}
              subfolders={root.folders}
            />
            <DocumentsList initialDocuments={root.documents} enableMove />
          </section>

          {(sharedFolders.length > 0 || sharedDocuments.length > 0) && (
            <section className="mx-auto max-w-6xl px-6 sm:px-8 py-10 border-t space-y-6" style={{ borderColor: 'var(--border)' }}>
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
            </section>
          )}
        </div>
      </div>
    </main>
  )
}
