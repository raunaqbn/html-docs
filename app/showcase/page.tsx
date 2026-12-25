import { ShowcaseContent } from '@/components/showcase/showcase-content'
import { createPageMetadata } from '@/lib/seo'

export const metadata = createPageMetadata({
  title: 'Review templates and examples — webdocs',
  description:
    'Copy six prompts for specs, research reports, code reviews, proposals, explainers, and courses. Explore real videos and courses made with webdocs.',
  path: '/showcase',
  keywords: ['AI HTML examples', 'Codex HTML showcase', 'Claude HTML examples'],
})

export const revalidate = 3600

export default function ShowcasePage() {
  return <ShowcaseContent />
}
