import { SlidesPage } from '@/components/slides/slides-page'
import { createPageMetadata } from '@/lib/seo'

export const metadata = createPageMetadata({
  title: 'Make slides — HTML Docs',
  description:
    'Turn a presentation — Google Slides, PDF, PowerPoint, or pasted content — into a prettier slide deck or document.',
  path: '/slides',
  keywords: ['convert slides to HTML', 'AI presentation to HTML'],
})

export default function Page() {
  return <SlidesPage />
}
