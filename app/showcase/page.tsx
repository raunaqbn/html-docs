import { ShowcaseContent } from '@/components/showcase/showcase-content'
import { createPageMetadata } from '@/lib/seo'

export const metadata = createPageMetadata({
  title: 'Showcase — HTML Docs explanations and courses',
  description:
    'Watch source-grounded HTML documents, narrated explanatory videos, and complete learning courses made by Codex and Claude with the HTML Docs skill.',
  path: '/showcase',
  keywords: ['AI HTML examples', 'Codex HTML showcase', 'Claude HTML examples'],
})

export const revalidate = 3600

export default function ShowcasePage() {
  return <ShowcaseContent />
}
