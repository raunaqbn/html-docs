import { Suspense } from 'react'
import { DocsmithChatPage } from '@/components/chat/docsmith-chat-page'
import { getCachedUser } from '@/lib/supabase/current-user'
import { getPersonalSearchStatus } from '@/lib/actions/workspaces'

export const metadata = {
  title: 'Docsmith — Ask or Create | HTML Docs',
  description:
    'Ask across your HTML Docs library or create a polished document in one conversation.',
  robots: { index: false, follow: false, noarchive: true },
}

export default async function ChatPage() {
  const user = await getCachedUser()
  const knowledgeStatus = user ? await getPersonalSearchStatus() : null

  return (
    <Suspense>
      <DocsmithChatPage
        knowledgeStatus={knowledgeStatus}
        isAuthenticated={Boolean(user)}
      />
    </Suspense>
  )
}
