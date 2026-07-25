import { ShowcaseContent } from '@/components/showcase/showcase-content'

export const metadata = {
  title: 'Showcase — HTML Docs explanations and courses',
  description:
    'Watch source-grounded HTML documents, narrated explanatory videos, and complete learning courses made by Codex and Claude with the HTML Docs skill.',
  alternates: { canonical: '/showcase' },
}

export const revalidate = 3600

export default function ShowcasePage() {
  return <ShowcaseContent />
}
