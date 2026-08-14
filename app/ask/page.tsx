import { redirect } from 'next/navigation'

export const metadata = {
  title: 'Docsmith — Ask or Create | HTML Docs',
  description: 'Ask across your HTML Docs library or create a new document.',
}

/**
 * Keep old Ask links and bookmarks working after Ask and Create were merged.
 * Migrated knowledge-thread UUIDs are reused as Docsmith session UUIDs, so an
 * old deep link opens the same conversation in the unified experience.
 */
export default async function AskRedirectPage({
  searchParams,
}: {
  searchParams: Promise<{ thread?: string }>
}) {
  const { thread } = await searchParams
  const session = thread?.trim()
  redirect(session ? `/chat?session=${encodeURIComponent(session)}` : '/chat')
}
