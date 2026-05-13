import { LearnContent } from '@/components/learn/learn-content'

export const metadata = {
  title: 'Learn — HTML Docs',
  description:
    'See HTML Docs in action. Slash commands, inline comments, real-time collaboration, and one-click publishing — all in a curated demo doc you can poke at without signing up.',
  alternates: { canonical: '/learn' },
}

/**
 * Public learn / feature-discovery page. Not auth-gated — anonymous
 * visitors can browse it, which matters for SEO and pre-signup
 * conversion (people see what the product does before being asked
 * to create an account).
 */
export default function LearnPage() {
  return <LearnContent />
}
