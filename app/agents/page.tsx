import { AgentsContent } from '@/components/agents/agents-content'

export const metadata = {
  title: 'For agents — HTML Docs',
  description:
    'Add one skill to your coding agent — Claude Code, Codex, anything — and it can build, edit, and review HTML Docs pages for you, in a comment-driven loop.',
  alternates: { canonical: '/agents' },
}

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
