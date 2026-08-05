import { CreateContent } from '@/components/create/create-content'
import { createPageMetadata } from '@/lib/seo'

export const revalidate = 3600

export const metadata = createPageMetadata({
  title: 'Create — HTML Docs',
  description:
    'Create docs your way — generate with AI, import from anywhere, start blank, or let your agent prepare a private review document. Works with Claude Code, Codex, Cursor, and more.',
  path: '/create',
  keywords: ['create HTML document', 'AI HTML document creator'],
})

export default function CreatePage() {
  return <CreateContent />
}
