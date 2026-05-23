import { CreateContent } from '@/components/create/create-content'

export const revalidate = 3600

export const metadata = {
  title: 'Create — HTML Docs',
  description:
    'Create docs your way — generate with AI, import from anywhere, start blank, or give your agent the power to publish. Works with Claude Code, Codex, Cursor, and more.',
}

export default function CreatePage() {
  return <CreateContent />
}
