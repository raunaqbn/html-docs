import { DevelopersContent } from '@/components/developers/developers-content'
import { createPageMetadata } from '@/lib/seo'

export const metadata = createPageMetadata({
  title: 'API reference — HTML Docs',
  description:
    'The HTML Docs v1 API for collaborative documents, standalone videos, ' +
    'source-grounded courses, meeting-note imports, a hosted MCP connector, and agent workflows.',
  path: '/developers',
  keywords: ['HTML publishing API', 'HTML collaboration API', 'HTML Docs CLI', 'HTML MCP server'],
})

// /developers is a static reference page — no per-user state, no DB reads.
// Render once an hour; the auth-aware nav inside DevelopersContent uses
// useAuth (client). Same posture as /learn and /agents.
export const revalidate = 3600

/**
 * Public "Developers" page — a Stripe-style reference for the v1
 * collaboration API. Not auth-gated; anyone can browse it.
 */
export default function DevelopersPage() {
  return <DevelopersContent />
}
