import { MuseCollaboration } from '@/components/muse/muse-collaboration'
import { createPageMetadata } from '@/lib/seo'

export const metadata = createPageMetadata({
  title: 'Muse + HTML Docs — Draft together. Decide together.',
  description: 'Turn Muse output into a shared campaign brief, launch decision, or trip plan. Explore collaboration examples and copy prompts for creating and revising the same artifact.',
  path: '/muse',
  keywords: ['Muse collaboration', 'Muse artifacts', 'HTML Docs Muse connector', 'AI document review'],
})

export default function MusePage() {
  return <MuseCollaboration />
}
