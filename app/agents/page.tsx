import { AgentsContent } from '@/components/agents/agents-content'
import { createPageMetadata } from '@/lib/seo'

export const metadata = createPageMetadata({
  title: 'HTML Docs skill for Codex and Claude Code',
  description:
    'Install the HTML Docs skill in Codex or Claude Code to create responsive documents, narrated HTML explainer videos, and source-grounded learning sites.',
  path: '/agents',
  keywords: ['Codex HTML skill', 'Claude Code HTML skill', 'agent publishing skill'],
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
