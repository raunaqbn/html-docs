import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { AppNav } from '@/components/app-nav'
import { DashboardSidebar } from '@/components/dashboard/sidebar'
import { DashboardSidebarWithCounts } from '@/components/dashboard/sidebar-with-counts'
import { KnowledgeChat } from '@/components/knowledge-chat'
import {
  getPersonalKnowledgeThread,
  listPersonalKnowledgeThreads,
} from '@/lib/actions/knowledge-chat'
import { getPersonalSearchStatus } from '@/lib/actions/workspaces'
import { getCachedUser } from '@/lib/supabase/current-user'

export const metadata = {
  title: 'Ask HTML Docs',
  description: 'Ask questions across your personal HTML Docs library',
}
const emptyCounts = { all: 0, shared: 0, published: 0, courses: 0, videos: 0 }

export default async function AskPage({
  searchParams,
}: {
  searchParams: Promise<{ thread?: string }>
}) {
  const [user, params] = await Promise.all([getCachedUser(), searchParams])
  if (!user) redirect('/')

  const requestedThreadId = params.thread?.trim() || null
  const [threads, status, selected] = await Promise.all([
    listPersonalKnowledgeThreads(),
    getPersonalSearchStatus(),
    requestedThreadId ? getPersonalKnowledgeThread(requestedThreadId) : null,
  ])

  return (
    <main className="flex h-screen min-h-0 flex-col overflow-hidden bg-background">
      <AppNav active="documents" />
      <div className="flex min-h-0 flex-1">
        <Suspense fallback={<DashboardSidebar counts={emptyCounts} />}>
          <DashboardSidebarWithCounts userId={user.id} />
        </Suspense>
        <KnowledgeChat
          key={selected?.thread.id ?? 'new'}
          initialThreads={threads}
          initialThreadId={selected?.thread.id ?? null}
          initialMessages={selected?.messages ?? []}
          status={status}
        />
      </div>
    </main>
  )
}
