import {
  getPublishedDocumentsCount,
  getSharedWithMeDocuments,
} from '@/lib/actions/documents'
import {
  getRootDocumentsCount,
  getSharedWithMeFolders,
} from '@/lib/actions/folders'
import { createAdminClient } from '@/lib/supabase/admin'
import { DashboardSidebar } from '@/components/dashboard/sidebar'

/** Shared server wrapper so every personal-library route shows real badges. */
export async function DashboardSidebarWithCounts({ userId }: { userId: string }) {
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
