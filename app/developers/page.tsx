import { DevelopersContent } from '@/components/developers/developers-content'

export const metadata = {
  title: 'API reference — HTML Docs',
  description:
    'The HTML Docs v1 API for collaborative documents, standalone videos, ' +
    'source-grounded courses, versioned Studio projects, and agent workflows.',
  alternates: { canonical: '/developers' },
}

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
