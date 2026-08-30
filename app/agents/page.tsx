import { AgentsContent } from '@/components/agents/agents-content'
import { createPageMetadata } from '@/lib/seo'

export const metadata = createPageMetadata({
  title: 'HTML Docs agent skill for documents, videos, and courses',
  description:
    'Give Codex or Claude Code a complete production system for turning code, websites, PDFs, documents, and research into source-grounded documents, narrated videos, and courses.',
  path: '/agents',
  keywords: ['Codex HTML skill', 'Claude Code HTML skill', 'agent document skill'],
})

// /agents is pure marketing — no per-user state, no DB reads. Render
// once an hour; the auth-aware nav inside AgentsContent uses useAuth
// (client), so the static shell is identical for everyone. Same posture
// as /learn.
export const revalidate = 3600

/**
 * Public "For agents" page. Not auth-gated — anyone can browse it.
 * Tells people who run coding agents that the agent can drive HTML
 * Docs through the v1 API, and hands them a one-step skill install.
 */
export default function AgentsPage() {
  return <AgentsContent />
}
