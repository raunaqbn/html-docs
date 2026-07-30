import { Suspense } from 'react'
import { DocsmithChatPage } from '@/components/chat/docsmith-chat-page'

export const metadata = {
  title: 'Chat with Docsmith — HTML Docs',
  description:
    'Describe the document you want and let Docsmith create it for you through conversation.',
  robots: { index: false, follow: false, noarchive: true },
}

export default function ChatPage() {
  return (
    <Suspense>
      <DocsmithChatPage />
    </Suspense>
  )
}
