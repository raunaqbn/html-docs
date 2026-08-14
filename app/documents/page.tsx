import { Suspense } from 'react'
import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import { Folder as FolderIcon } from 'lucide-react'
import { getCachedUser } from '@/lib/supabase/current-user'
import {
  getSharedWithMeDocuments,
  getPublishedDocuments,
  getPublishedDocumentsCount,
} from '@/lib/actions/documents'
import {
  getRootItems,
  getFolderContents,
  getBreadcrumb,
  getSharedWithMeFolders,
  getRootDocumentsCount,
} from '@/lib/actions/folders'
import { DocumentsList } from '@/components/documents-list'
import { PublishedSitesList } from '@/components/dashboard/published-sites'
import { HeroSection } from '@/components/dashboard/hero-section'
import { DashboardSidebar } from '@/components/dashboard/sidebar'
import { FolderBrowser } from '@/components/folders/folder-browser'
import { AppNav } from '@/components/app-nav'
import { createAdminClient } from '@/lib/supabase/admin'
import { CoursesList, VideosList } from '@/components/dashboard/creation-lists'
import { PersonalKnowledgeSearch } from '@/components/workspace-search'
import {
  getPersonalSearchStatus,
  listPersonalAskHistory,
} from '@/lib/actions/workspaces'

export const metadata = {
  title: 'My Documents',
  description: 'Organize and manage your HTML documents',
}

interface PageProps {
  searchParams: Promise<{ tab?: string; folder?: string }>
}

type Tab = 'all' | 'shared' | 'published' | 'courses' | 'videos'

const emptyCounts = { all: 0, shared: 0, published: 0, courses: 0, videos: 0 }

/**
 * Drive-style dashboard.
 *   - `?folder=<id>` → that folder: breadcrumb + subfolders + its documents.
 *   - `?tab=shared` → folders + files shared with the user.
 *   - `?tab=published` → the user's published sites.
 *   - no param (root) → hero + root folders + root documents.
 *
 * Tab content and the sidebar's counts are two independent async
 * components in separate <Suspense> boundaries: switching tabs only
 * fetches the data that tab shows (previously every tab switch fetched
 * root items, shared docs/folders, and published docs together, so
 * "Published Sites" paid for the other two tabs' queries every time),
 * and a slow badge count never blocks the content the user asked for.
 */
export default async function DocumentsPage({ searchParams }: PageProps) {
  const [user, params] = await Promise.all([getCachedUser(), searchParams])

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
            <DashboardSidebar counts={emptyCounts} />
          </Suspense>
          <div className="flex-1 overflow-y-auto">
            <HeroSection folderId={folderId} />
            <section className="mx-auto max-w-6xl px-6 sm:px-8 py-8 border-t space-y-8" style={{ borderColor: 'var(--border)' }}>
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
  const tab: Tab = ['shared', 'published', 'courses', 'videos'].includes(params.tab ?? '')
    ? params.tab as Tab
    : 'all'

  return (
    <main className="min-h-screen bg-background flex flex-col">
      <AppNav active="documents" />

      <div className="flex flex-1 min-h-0">
        <Suspense fallback={<DashboardSidebar counts={emptyCounts} />}>
          <SidebarWithCounts userId={user.id} />
        </Suspense>

        <div className="flex-1 overflow-y-auto">
          <Suspense key={tab} fallback={null}>
            <TabBody tab={tab} />
          </Suspense>
        </div>
      </div>
    </main>
  )
}

/** Sidebar badge counts — cheap head-only queries, own Suspense boundary
 *  so a slow count never blocks the tab content next to it. */
async function SidebarWithCounts({ userId }: { userId: string }) {
  const admin = createAdminClient()
  const [all, sharedDocuments, sharedFolders, published, courses, videos] = await Promise.all([
    getRootDocumentsCount(),
    getSharedWithMeDocuments(),
    getSharedWithMeFolders(),
    getPublishedDocumentsCount(),
    admin.from('courses').select('id', { count: 'exact', head: true }).eq('owner_id', userId).neq('status', 'archived'),
    admin.from('video_compositions').select('id', { count: 'exact', head: true }).eq('owner_id', userId).neq('status', 'archived'),
  ])
  return (
    <DashboardSidebar
      counts={{
        all,
        shared: sharedDocuments.length + sharedFolders.length,
        published,
        courses: courses.count ?? 0,
        videos: videos.count ?? 0,
      }}
    />
  )
}

/** Active tab's content — fetches only the data that tab displays. */
async function TabBody({ tab }: { tab: Tab }) {
  const user = await getCachedUser()
  if (!user) redirect('/')

  if (tab === 'shared') {
    const [sharedDocuments, sharedFolders] = await Promise.all([
      getSharedWithMeDocuments(),
      getSharedWithMeFolders(),
    ])
    return (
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
          <DocumentsList initialDocuments={sharedDocuments} sharedMode eyebrow="Shared with me" />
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
    )
  }

  if (tab === 'published') {
    const publishedDocuments = await getPublishedDocuments()
    return (
      <section className="mx-auto max-w-6xl px-6 sm:px-8 py-8">
        <PublishedSitesList sites={publishedDocuments} />
      </section>
    )
  }

  if (tab === 'courses') {
    const { data } = await createAdminClient()
      .from('courses')
      .select('id, title, description, status, visibility, updated_at')
      .eq('owner_id', user.id)
      .neq('status', 'archived')
      .order('updated_at', { ascending: false })
    return <section className="mx-auto max-w-6xl px-6 py-8 sm:px-8"><CoursesList courses={data ?? []} /></section>
  }

  if (tab === 'videos') {
    const { data } = await createAdminClient()
      .from('video_compositions')
      .select('id, share_code, title, status, duration_ms, width, height, updated_at')
      .eq('owner_id', user.id)
      .neq('status', 'archived')
      .order('updated_at', { ascending: false })
    return <section className="mx-auto max-w-6xl px-6 py-8 sm:px-8"><VideosList videos={data ?? []} /></section>
  }

  const [root, searchStatus, askHistory] = await Promise.all([
    getRootItems(),
    getPersonalSearchStatus(),
    listPersonalAskHistory(),
  ])
  return (
    <>
      <HeroSection />
      <section className="mx-auto max-w-6xl px-6 sm:px-8 py-8 border-t space-y-8" style={{ borderColor: 'var(--border)' }}>
        <PersonalKnowledgeSearch
          initialStatus={searchStatus}
          initialHistory={askHistory}
        />
        <FolderBrowser breadcrumb={[]} currentFolderId={null} subfolders={root.folders} />
        <DocumentsList initialDocuments={root.documents} enableMove />
      </section>
    </>
  )
}
